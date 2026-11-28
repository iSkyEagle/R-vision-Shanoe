/**
 * Interface commune aux fournisseurs de modèles. La génération et le serveur ne
 * connaissent que cette interface : changer de fournisseur est un réglage, pas du code.
 */

export interface RequeteModele {
  systeme: string;
  consigne: string;
  temperature: number;
  maxJetons: number;
  /** Interrompt l'appel (délai dépassé, requête abandonnée). */
  signal?: AbortSignal;
}

export interface ReponseModele {
  /** Texte brut du modèle, contrôlé ensuite par le garde-fou. */
  texte: string;
  modele: string;
  /** Raison de fin de la réponse donnée par le fournisseur (STOP, MAX_TOKENS, length…). */
  fin?: string;
  /** La réponse a été coupée par la limite de jetons. */
  tronquee?: boolean;
  jetonsSortie?: number;
  /** Jetons de « réflexion » du modèle, décomptés de la limite de sortie (Gemini). */
  jetonsReflexion?: number;
}

export interface Fournisseur {
  /** Identifiant du fournisseur : « mistral », « gemini », « simule »… */
  nom: string;
  modele: string;
  generer(requete: RequeteModele): Promise<ReponseModele>;
}

/**
 * - limite : trop de requêtes ou quota épuisé (429) ; un nouvel essai peut réussir plus tard ;
 * - refus : clé absente ou invalide, offre suspendue, requête refusée (400, 401, 403, 404) ;
 * - indisponible : panne du fournisseur ou du réseau (5xx, connexion impossible) ;
 * - delai : pas de réponse dans le temps imparti ;
 * - reponse_invalide : réponse reçue mais sans texte exploitable (contenu bloqué, format inattendu).
 */
export type TypeErreur = 'limite' | 'refus' | 'indisponible' | 'delai' | 'reponse_invalide';

export class ErreurFournisseur extends Error {
  readonly type: TypeErreur;
  readonly fournisseur: string;
  readonly statut?: number;
  /** Attente conseillée par le fournisseur avant un nouvel essai, en millisecondes. */
  readonly reessayerApresMs?: number;

  constructor(type: TypeErreur, fournisseur: string, message: string, options: { statut?: number; reessayerApresMs?: number } = {}) {
    super(message);
    this.name = 'ErreurFournisseur';
    this.type = type;
    this.fournisseur = fournisseur;
    this.statut = options.statut;
    this.reessayerApresMs = options.reessayerApresMs;
  }
}

export type Fetch = typeof fetch;

/** Délai maximal d'un appel à un fournisseur. Le temps total d'une demande est borné à part (generation.ts). */
export const DELAI_APPEL_MS = 40_000;

/**
 * Classe une réponse HTTP en échec selon son code. detail : explication renvoyée par le
 * fournisseur (« Unauthorized », « Invalid model »…), gardée pour le journal du serveur.
 */
export function erreurDepuisStatut(fournisseur: string, statut: number, reessayerApresMs?: number, detail?: string): ErreurFournisseur {
  const suite = detail ? ` : ${detail}` : '';
  if (statut === 429) return new ErreurFournisseur('limite', fournisseur, `${fournisseur} : trop de requêtes (429)${suite}`, { statut, reessayerApresMs });
  if (statut >= 500) return new ErreurFournisseur('indisponible', fournisseur, `${fournisseur} : erreur du service (${statut})${suite}`, { statut });
  return new ErreurFournisseur('refus', fournisseur, `${fournisseur} : requête refusée (${statut})${suite}`, { statut });
}

/** Explication contenue dans le corps d'une réponse d'erreur, sous les formes usuelles des API. */
export function messageDErreur(corps: unknown, secrets: string[] = []): string | undefined {
  const c = corps as { error?: { message?: unknown }; message?: unknown; detail?: unknown } | null;
  const brut = c?.error?.message ?? c?.message ?? c?.detail;
  if (brut === undefined || brut === null) return undefined;
  let texte = (typeof brut === 'string' ? brut : JSON.stringify(brut)).replace(/\s+/g, ' ').trim();
  for (const secret of secrets) if (secret) texte = texte.split(secret).join('[clé masquée]');
  return texte ? texte.slice(0, 300) : undefined;
}

/** Lit l'en-tête Retry-After, en secondes ou sous forme de date. */
export function lireRetryAfter(valeur: string | null, maintenant = Date.now()): number | undefined {
  if (!valeur) return undefined;
  const secondes = Number(valeur);
  if (Number.isFinite(secondes) && secondes >= 0) return Math.round(secondes * 1000);
  const date = Date.parse(valeur);
  return Number.isNaN(date) ? undefined : Math.max(0, date - maintenant);
}

/** Appel HTTP commun : délai maximal, erreurs réseau et codes d'erreur traduits en ErreurFournisseur. */
export async function appelerJson(
  fournisseur: string,
  f: Fetch,
  url: string,
  init: RequestInit,
  options: {
    delaiMs: number;
    signal?: AbortSignal;
    /** Attente conseillée lue dans le corps d'une réponse d'erreur, quand l'en-tête Retry-After manque. */
    attenteDansErreur?: (corps: unknown) => number | undefined;
    /** Valeurs à masquer si le fournisseur les répète dans un message d'erreur (la clé). */
    secrets?: string[];
  },
): Promise<{ corps: unknown; reponse: Response }> {
  const controleur = new AbortController();
  const minuteur = setTimeout(() => controleur.abort(new Error('délai')), options.delaiMs);
  const relayer = () => controleur.abort(options.signal?.reason);
  options.signal?.addEventListener('abort', relayer, { once: true });
  try {
    let reponse: Response;
    try {
      reponse = await f(url, { ...init, signal: controleur.signal });
    } catch {
      if (controleur.signal.aborted) {
        throw new ErreurFournisseur('delai', fournisseur, `${fournisseur} : pas de réponse en ${Math.round(options.delaiMs / 1000)} s`);
      }
      throw new ErreurFournisseur('indisponible', fournisseur, `${fournisseur} : connexion impossible`);
    }
    if (!reponse.ok) {
      const corpsErreur: unknown = await reponse.json().catch(() => null);
      let attente = lireRetryAfter(reponse.headers.get('retry-after'));
      if (attente === undefined && options.attenteDansErreur) attente = options.attenteDansErreur(corpsErreur);
      throw erreurDepuisStatut(fournisseur, reponse.status, attente, messageDErreur(corpsErreur, options.secrets));
    }
    let corps: unknown;
    try {
      corps = await reponse.json();
    } catch {
      if (controleur.signal.aborted) throw new ErreurFournisseur('delai', fournisseur, `${fournisseur} : réponse interrompue`);
      throw new ErreurFournisseur('reponse_invalide', fournisseur, `${fournisseur} : réponse qui n'est pas du JSON`);
    }
    return { corps, reponse };
  } finally {
    clearTimeout(minuteur);
    options.signal?.removeEventListener('abort', relayer);
  }
}

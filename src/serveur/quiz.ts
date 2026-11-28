/**
 * Serveur du Quiz IA : il garde les clés d'API et applique le garde-fou.
 *
 * Écrit au format standard du Web (une Request en entrée, une Response en sortie) :
 * le même code tourne dans une fonction Vercel (api/quiz.ts), dans le serveur de
 * développement local (vite.config.ts) et dans les tests, sans réseau.
 *
 * Le navigateur n'envoie pas de texte : seulement un numéro de cours et de bloc.
 * Le serveur retrouve lui-même le passage. Il ne peut donc pas servir à interroger
 * le modèle sur autre chose que les cours, et la citation est toujours vérifiée
 * contre le vrai texte du cours.
 */
import { COURS } from '../data/index.js';
import type { Cours } from '../types.js';
import { creerClaude } from '../ia/claude.js';
import { creerGemini } from '../ia/gemini.js';
import { creerMistral } from '../ia/mistral.js';
import type { Fetch, Fournisseur } from '../ia/fournisseur.js';
import { genererQuiz, MESSAGES_ECHEC, type CodeEchec, type ResultatQuiz } from '../ia/generation.js';
import { texteDuBloc } from '../ia/texte.js';

export type Environnement = Record<string, string | undefined>;

export const NOMBRE_PAR_DEFAUT = 3;
export const NOMBRE_MAX = 5;
const TAILLE_MAX_REQUETE = 16_000;
const MAX_DEJA_POSEES = 30;
const LONGUEUR_MAX_ENONCE = 500;

/**
 * Fournisseurs dans l'ordre d'essai, d'après les réglages :
 * - FOURNISSEUR (défaut claude) puis FOURNISSEUR_SECOURS (défaut gemini, « aucun » pour s'en passer) ;
 *   chacun peut être une liste séparée par des virgules, et chaque élément « nom » ou « nom:modèle »
 *   (par exemple FOURNISSEUR_SECOURS=gemini:gemini-3.5-flash, pour basculer sur un autre modèle
 *   quand le premier est saturé) ;
 * - ANTHROPIC_API_KEY, ANTHROPIC_MODELE (Claude), GEMINI_API_KEY, GEMINI_MODELE,
 *   MISTRAL_API_KEY, MISTRAL_MODELE : clés et modèles par défaut.
 * Un fournisseur sans clé, ou inconnu, est ignoré.
 */
export function fournisseursDepuisEnv(env: Environnement, f?: Fetch): Fournisseur[] {
  const claude = (modele?: string) =>
    env.ANTHROPIC_API_KEY ? creerClaude({ cle: env.ANTHROPIC_API_KEY, modele: modele || env.ANTHROPIC_MODELE, fetch: f }) : null;
  const fabriques: Record<string, (modele?: string) => Fournisseur | null> = {
    claude,
    anthropic: claude,
    mistral: (modele) => (env.MISTRAL_API_KEY ? creerMistral({ cle: env.MISTRAL_API_KEY, modele: modele || env.MISTRAL_MODELE, fetch: f }) : null),
    gemini: (modele) => (env.GEMINI_API_KEY ? creerGemini({ cle: env.GEMINI_API_KEY, modele: modele || env.GEMINI_MODELE, fetch: f }) : null),
  };
  const elements = [env.FOURNISSEUR || 'claude', env.FOURNISSEUR_SECOURS || 'gemini']
    .flatMap((liste) => liste.split(','))
    .map((e) => e.trim())
    .filter(Boolean);
  const resultat: Fournisseur[] = [];
  for (const element of elements) {
    const [nom, modele] = element.split(':').map((m) => m.trim());
    const fournisseur = fabriques[nom.toLowerCase()]?.(modele);
    if (fournisseur && !resultat.some((r) => r.nom === fournisseur.nom && r.modele === fournisseur.modele)) resultat.push(fournisseur);
  }
  return resultat;
}

type Champs = { coursId: number; bloc: number; nombre: number; dejaPosees: string[] };

/** Vérifie le corps de la requête. Renvoie les champs ou un message d'erreur. */
export function lireDemande(corps: unknown): Champs | string {
  if (typeof corps !== 'object' || corps === null || Array.isArray(corps)) return 'Le corps doit être un objet JSON.';
  const { coursId, bloc, nombre = NOMBRE_PAR_DEFAUT, dejaPosees = [] } = corps as Record<string, unknown>;
  if (!Number.isInteger(coursId)) return 'coursId doit être un entier.';
  if (!Number.isInteger(bloc) || (bloc as number) < 0) return 'bloc doit être un entier positif ou nul.';
  if (!Number.isInteger(nombre) || (nombre as number) < 1 || (nombre as number) > NOMBRE_MAX) return `nombre doit être un entier de 1 à ${NOMBRE_MAX}.`;
  if (!Array.isArray(dejaPosees) || dejaPosees.length > MAX_DEJA_POSEES) return `dejaPosees doit être une liste d'au plus ${MAX_DEJA_POSEES} énoncés.`;
  if (!dejaPosees.every((q) => typeof q === 'string' && q.length <= LONGUEUR_MAX_ENONCE)) {
    return `Chaque énoncé de dejaPosees doit être un texte d'au plus ${LONGUEUR_MAX_ENONCE} caractères.`;
  }
  return { coursId: coursId as number, bloc: bloc as number, nombre: nombre as number, dejaPosees: dejaPosees as string[] };
}

export interface OptionsGestionnaire {
  env: Environnement;
  /** Pour les tests : fetch simulé passé aux fournisseurs. */
  fetch?: Fetch;
  /** Pour les tests : remplace les fournisseurs lus dans les réglages. */
  fournisseurs?: Fournisseur[];
  cours?: Cours[];
  attendre?: (ms: number) => Promise<void>;
  maintenant?: () => number;
  /** Où écrire le journal (console par défaut). N'y passent ni texte de cours, ni question, ni adresse. */
  journal?: (entree: Record<string, unknown>) => void;
  /** Demandes acceptées par adresse et par minute (défaut 12). */
  limiteParMinute?: number;
}

const STATUT_ECHEC: Record<CodeEchec, number> = { limite: 429, refus: 503, indisponible: 503, reponse_illisible: 502 };

export function creerGestionnaire(options: OptionsGestionnaire): (requete: Request) => Promise<Response> {
  const fournisseurs = options.fournisseurs ?? fournisseursDepuisEnv(options.env, options.fetch);
  const cours = options.cours ?? COURS;
  const maintenant = options.maintenant ?? Date.now;
  const journal = options.journal ?? ((e) => console.info(JSON.stringify(e)));
  const limite = options.limiteParMinute ?? 12;
  const origines = (options.env.ORIGINES_AUTORISEES ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
  // Compteur par adresse, propre à chaque instance du serveur : une protection d'appoint
  // contre l'épuisement du quota gratuit, pas une limite stricte.
  const demandes = new Map<string, number[]>();

  const enTetesCors = (origine: string | null): Record<string, string> =>
    origine && origines.includes(origine) ? { 'Access-Control-Allow-Origin': origine, Vary: 'Origin' } : {};

  const json = (statut: number, corps: unknown, origine: string | null, enTetes: Record<string, string> = {}) =>
    new Response(JSON.stringify(corps), {
      status: statut,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...enTetesCors(origine), ...enTetes },
    });

  const echec = (statut: number, erreur: string, message: string, origine: string | null, enTetes: Record<string, string> = {}) =>
    json(statut, { erreur, message }, origine, enTetes);

  return async function gerer(requete: Request): Promise<Response> {
    const origine = requete.headers.get('origin');
    const memeOrigine = origine !== null && origine === new URL(requete.url).origin;

    if (requete.method === 'OPTIONS') {
      if (!origine || !origines.includes(origine)) return new Response(null, { status: 403 });
      return new Response(null, {
        status: 204,
        headers: {
          ...enTetesCors(origine),
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
        },
      });
    }
    // Un autre site ne peut pas déclencher de génération depuis le navigateur de ses visiteurs.
    if (origine && !memeOrigine && !origines.includes(origine)) return echec(403, 'origine_refusee', 'Origine non autorisée.', null);

    if (requete.method === 'GET') {
      // État du service, pour vérifier les réglages d'un déploiement. Aucun secret.
      return json(200, { pret: fournisseurs.length > 0, fournisseurs: fournisseurs.map((f) => ({ nom: f.nom, modele: f.modele })) }, origine);
    }
    if (requete.method !== 'POST') return echec(405, 'methode_refusee', 'Utilisez POST.', origine, { Allow: 'GET, POST, OPTIONS' });

    if (!(requete.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) {
      return echec(415, 'type_refuse', 'Le corps doit être envoyé en application/json.', origine);
    }
    const texte = await requete.text();
    if (texte.length > TAILLE_MAX_REQUETE) return echec(413, 'requete_trop_grande', 'Requête trop volumineuse.', origine);
    let corps: unknown;
    try {
      corps = JSON.parse(texte);
    } catch {
      return echec(400, 'requete_invalide', 'Le corps n’est pas du JSON valide.', origine);
    }
    const demande = lireDemande(corps);
    if (typeof demande === 'string') return echec(400, 'requete_invalide', demande, origine);

    const leCours = cours.find((c) => c.id === demande.coursId);
    const bloc = leCours?.blocs[demande.bloc];
    if (!leCours || !bloc) return echec(404, 'passage_introuvable', 'Ce passage de cours n’existe pas.', origine);
    const passage = texteDuBloc(bloc.html);

    // Limite par adresse, sur une minute glissante.
    const adresse = (requete.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || requete.headers.get('x-real-ip') || 'inconnue';
    const t = maintenant();
    const recentes = (demandes.get(adresse) ?? []).filter((d) => t - d < 60_000);
    if (recentes.length >= limite) {
      const attente = Math.max(1, Math.ceil((60_000 - (t - recentes[0])) / 1000));
      demandes.set(adresse, recentes);
      return json(429, { erreur: 'trop_de_demandes', message: 'Trop de demandes en peu de temps. Patientez un instant.', reessayerDansS: attente }, origine, { 'Retry-After': String(attente) });
    }
    recentes.push(t);
    demandes.set(adresse, recentes);
    if (demandes.size > 5_000) demandes.clear();

    if (fournisseurs.length === 0) {
      journal({ evenement: 'quiz', issue: 'non_configure' });
      return echec(503, 'non_configure', MESSAGES_ECHEC.refus, origine);
    }

    const resultat: ResultatQuiz = await genererQuiz(
      { passage, nombre: demande.nombre, dejaPosees: demande.dejaPosees },
      { fournisseurs, attendre: options.attendre, maintenant: options.maintenant },
    );
    journal({
      evenement: 'quiz',
      coursId: demande.coursId,
      bloc: demande.bloc,
      nombre: demande.nombre,
      issue: resultat.ok ? 'reussite' : resultat.erreur,
      fournisseur: resultat.ok ? resultat.fournisseur : undefined,
      acceptees: resultat.ok ? resultat.acceptees.length : undefined,
      rejetees: resultat.ok ? resultat.rejetees.length : undefined,
      // detail : code HTTP et explication du fournisseur en cas d'échec (jamais la clé, masquée).
      tentatives: resultat.tentatives.map(({ fournisseur, modele, issue, dureeMs, detail, jetonsSortie, jetonsReflexion }) => ({
        fournisseur,
        modele,
        issue,
        dureeMs,
        detail,
        jetonsSortie,
        jetonsReflexion,
      })),
      dureeMs: maintenant() - t,
    });

    if (!resultat.ok) {
      const secondes = resultat.reessayerDansMs === undefined ? undefined : Math.max(1, Math.ceil(resultat.reessayerDansMs / 1000));
      return json(
        STATUT_ECHEC[resultat.erreur],
        { erreur: resultat.erreur, message: MESSAGES_ECHEC[resultat.erreur], reessayerDansS: secondes },
        origine,
        secondes === undefined || resultat.erreur !== 'limite' ? {} : { 'Retry-After': String(secondes) },
      );
    }
    return json(
      200,
      {
        passage: { coursId: leCours.id, bloc: demande.bloc, titre: bloc.titre },
        fournisseur: resultat.fournisseur,
        modele: resultat.modele,
        questions: resultat.acceptees,
        rejetees: resultat.rejetees,
      },
      origine,
    );
  };
}

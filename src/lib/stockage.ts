import type { ProgresCarte, Sauvegarde, Statut } from '../types';

/** Même clé que la première version : la progression déjà enregistrée est reprise. */
export const CLE_STOCKAGE = 'shanoe';

export function sauvegardeVide(): Sauvegarde {
  return { statuses: {}, fcProgress: {}, qcmAnswers: {} };
}

const STATUTS: readonly string[] = ['upcoming', 'inprogress', 'completed'];

function estObjet(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function estProgres(v: unknown): v is ProgresCarte {
  return estObjet(v) && ['reps', 'ef', 'interval', 'next'].every((k) => typeof v[k] === 'number');
}

/** Garde les entrées valides d'un objet indexé par numéro, et ignore le reste. */
function filtrer<T>(source: unknown, valide: (v: unknown) => v is T): Record<number, T> {
  const resultat: Record<number, T> = {};
  if (!estObjet(source)) return resultat;
  for (const [cle, valeur] of Object.entries(source)) {
    if (/^\d+$/.test(cle) && valide(valeur)) resultat[Number(cle)] = valeur;
  }
  return resultat;
}

/**
 * Lit la sauvegarde. Une donnée illisible ou d'un format inattendu est ignorée,
 * jamais bloquante : on repart alors d'une progression vide pour cette partie.
 */
export function lireSauvegarde(texte: string | null): Sauvegarde {
  if (!texte) return sauvegardeVide();
  let brut: unknown;
  try {
    brut = JSON.parse(texte);
  } catch {
    return sauvegardeVide();
  }
  if (!estObjet(brut)) return sauvegardeVide();
  return {
    statuses: filtrer(brut.statuses, (v): v is Statut => typeof v === 'string' && STATUTS.includes(v)),
    fcProgress: filtrer(brut.fcProgress, estProgres),
    qcmAnswers: filtrer(brut.qcmAnswers, (v): v is number => typeof v === 'number' && Number.isInteger(v)),
  };
}

/**
 * Seule la progression est écrite. La première version gardait aussi une clé d'API
 * et l'historique du Quiz IA : ils disparaissent à la première écriture.
 */
export function ecrireSauvegarde(s: Sauvegarde): string {
  return JSON.stringify({ statuses: s.statuses, fcProgress: s.fcProgress, qcmAnswers: s.qcmAnswers });
}

export function chargerDepuisNavigateur(): Sauvegarde {
  try {
    return lireSauvegarde(localStorage.getItem(CLE_STOCKAGE));
  } catch {
    return sauvegardeVide(); // stockage désactivé (navigation privée stricte, par exemple)
  }
}

export function enregistrerDansNavigateur(s: Sauvegarde): boolean {
  try {
    localStorage.setItem(CLE_STOCKAGE, ecrireSauvegarde(s));
    return true;
  } catch {
    return false;
  }
}

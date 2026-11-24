import type { Flashcard, ProgresCarte, Qcm, Sauvegarde, Statut } from '../types';

const UN_JOUR_MS = 864e5;

/**
 * Algorithme SM-2 (celui d'Anki à l'origine), repris de la première version.
 * qualite : 1 = à revoir, 3 = difficile, 4 = bien, 5 = facile.
 */
export function sm2(qualite: number, precedent: Partial<ProgresCarte> = {}, maintenant = Date.now()): ProgresCarte {
  let reps = precedent.reps ?? 0;
  let ef = precedent.ef ?? 2.5;
  let interval = precedent.interval ?? 0;
  if (qualite >= 3) {
    if (reps === 0) interval = 1;
    else if (reps === 1) interval = 6;
    else interval = Math.round(interval * ef);
    reps++;
  } else {
    reps = 0;
    interval = 1;
  }
  ef = Math.max(1.3, ef + 0.1 - (5 - qualite) * (0.08 + (5 - qualite) * 0.02));
  return { reps, ef, interval, next: maintenant + interval * UN_JOUR_MS };
}

/** Une carte est maîtrisée quand sa dernière note n'était pas « À revoir ». */
export function estMaitrisee(p: ProgresCarte | undefined): boolean {
  return !!p && p.reps > 0;
}

/** Cartes à présenter : d'abord celles dont la date de révision est passée, puis les nouvelles. */
export function fileDeRevision(cartes: Flashcard[], progres: Sauvegarde['fcProgress'], maintenant = Date.now()): Flashcard[] {
  const dues: Flashcard[] = [];
  const nouvelles: Flashcard[] = [];
  for (const carte of cartes) {
    const p = progres[carte.id];
    if (!p) nouvelles.push(carte);
    else if (p.next <= maintenant) dues.push(carte);
  }
  return [...dues, ...nouvelles];
}

export function compteurs(cartes: Flashcard[], progres: Sauvegarde['fcProgress'], maintenant = Date.now()) {
  return {
    aRevoir: cartes.filter((c) => progres[c.id] && progres[c.id].next <= maintenant).length,
    nouvelles: cartes.filter((c) => !progres[c.id]).length,
    maitrisees: cartes.filter((c) => estMaitrisee(progres[c.id])).length,
  };
}

/** Avancement d'un cours en pourcentage : flashcards maîtrisées et QCM déjà répondus. */
export function avancement(cartes: Flashcard[], qcms: Qcm[], sauvegarde: Sauvegarde): number {
  const total = cartes.length + qcms.length;
  if (total === 0) return 0;
  const faites =
    cartes.filter((c) => estMaitrisee(sauvegarde.fcProgress[c.id])).length +
    qcms.filter((q) => sauvegarde.qcmAnswers[q.id] !== undefined).length;
  return Math.round((faites / total) * 100);
}

const ORDRE_STATUTS: Statut[] = ['upcoming', 'inprogress', 'completed'];

export const LIBELLES_STATUT: Record<Statut, string> = {
  upcoming: 'À venir',
  inprogress: 'En cours',
  completed: 'Terminé',
};

export function statutSuivant(actuel: Statut | undefined): Statut {
  return ORDRE_STATUTS[(ORDRE_STATUTS.indexOf(actuel ?? 'upcoming') + 1) % ORDRE_STATUTS.length];
}

/** Mélange de Fisher-Yates, sans modifier le tableau reçu. */
export function melanger<T>(tableau: readonly T[], aleatoire: () => number = Math.random): T[] {
  const copie = [...tableau];
  for (let i = copie.length - 1; i > 0; i--) {
    const j = Math.floor(aleatoire() * (i + 1));
    [copie[i], copie[j]] = [copie[j], copie[i]];
  }
  return copie;
}

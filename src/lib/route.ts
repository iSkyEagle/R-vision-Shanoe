export const ONGLETS = ['cours', 'flashcards', 'qcm', 'quiz'] as const;
export type Onglet = (typeof ONGLETS)[number];

export type Route = { page: 'bibliotheque' } | { page: 'cours'; coursId: number; onglet: Onglet };

/**
 * L'adresse suit la page affichée (#/cours/6/flashcards) : le bouton Retour du téléphone
 * ramène à l'écran précédent au lieu de quitter l'application.
 */
export function lireRoute(hash: string): Route {
  const m = /^#\/cours\/(\d+)(?:\/([a-z]+))?\/?$/.exec(hash);
  if (!m) return { page: 'bibliotheque' };
  const onglet = (ONGLETS as readonly string[]).includes(m[2] ?? '') ? (m[2] as Onglet) : 'cours';
  return { page: 'cours', coursId: Number(m[1]), onglet };
}

export function ecrireRoute(r: Route): string {
  if (r.page === 'bibliotheque') return '#/';
  return r.onglet === 'cours' ? `#/cours/${r.coursId}` : `#/cours/${r.coursId}/${r.onglet}`;
}

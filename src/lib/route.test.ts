import { ecrireRoute, lireRoute } from './route';

describe('routes', () => {
  it('affiche la bibliothèque par défaut ou pour une adresse inconnue', () => {
    expect(lireRoute('')).toEqual({ page: 'bibliotheque' });
    expect(lireRoute('#/')).toEqual({ page: 'bibliotheque' });
    expect(lireRoute('#/inconnu')).toEqual({ page: 'bibliotheque' });
  });

  it('lit le cours et l’onglet, avec l’onglet Cours par défaut', () => {
    expect(lireRoute('#/cours/6')).toEqual({ page: 'cours', coursId: 6, onglet: 'cours' });
    expect(lireRoute('#/cours/6/qcm')).toEqual({ page: 'cours', coursId: 6, onglet: 'qcm' });
    expect(lireRoute('#/cours/6/inconnu')).toEqual({ page: 'cours', coursId: 6, onglet: 'cours' });
  });

  it('écrit des adresses qui se relisent à l’identique', () => {
    for (const hash of ['#/', '#/cours/7', '#/cours/7/flashcards', '#/cours/7/quiz']) {
      expect(ecrireRoute(lireRoute(hash))).toBe(hash);
    }
  });
});

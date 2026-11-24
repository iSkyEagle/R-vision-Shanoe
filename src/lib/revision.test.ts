import type { Flashcard, Qcm } from '../types';
import { avancement, compteurs, fileDeRevision, melanger, sm2, statutSuivant } from './revision';

const JOUR = 864e5;
const T0 = 1_700_000_000_000;

describe('sm2', () => {
  it('programme une nouvelle carte notée « Bien » pour le lendemain', () => {
    expect(sm2(4, {}, T0)).toEqual({ reps: 1, ef: 2.5, interval: 1, next: T0 + JOUR });
  });

  it('passe à 6 jours à la deuxième réussite, puis multiplie par le facteur de facilité', () => {
    const deux = sm2(4, sm2(4, {}, T0), T0);
    expect(deux.interval).toBe(6);
    const trois = sm2(5, deux, T0);
    expect(trois.interval).toBe(Math.round(6 * 2.5));
    expect(trois.ef).toBeCloseTo(2.6);
  });

  it('remet la carte à zéro quand elle est notée « À revoir »', () => {
    const p = sm2(1, { reps: 3, ef: 2.5, interval: 15 }, T0);
    expect(p).toMatchObject({ reps: 0, interval: 1, next: T0 + JOUR });
    expect(p.ef).toBeCloseTo(1.96);
  });

  it('ne descend jamais le facteur de facilité sous 1,3', () => {
    expect(sm2(1, { reps: 0, ef: 1.3, interval: 1 }, T0).ef).toBe(1.3);
  });
});

const carte = (id: number): Flashcard => ({ id, coursId: 1, recto: `q${id}`, verso: `r${id}` });
const cartes = [carte(1), carte(2), carte(3), carte(4)];
const passee = { reps: 1, ef: 2.5, interval: 1, next: T0 - 1 };
const future = { reps: 2, ef: 2.5, interval: 6, next: T0 + JOUR };
const ratee = { reps: 0, ef: 2.2, interval: 1, next: T0 + JOUR };

describe('fileDeRevision', () => {
  it('présente les cartes dues avant les nouvelles et écarte celles à revoir plus tard', () => {
    const file = fileDeRevision(cartes, { 1: future, 3: passee }, T0);
    expect(file.map((c) => c.id)).toEqual([3, 2, 4]);
  });
});

describe('compteurs', () => {
  it('compte les cartes à revoir, nouvelles et maîtrisées', () => {
    expect(compteurs(cartes, { 1: future, 2: ratee, 3: passee }, T0)).toEqual({ aRevoir: 1, nouvelles: 1, maitrisees: 2 });
  });
});

describe('avancement', () => {
  const qcm = (id: number): Qcm => ({ id, coursId: 1, question: '', options: [], reponse: 0, explication: '' });
  it('compte les cartes maîtrisées et les QCM répondus, en pourcentage arrondi', () => {
    const s = { statuses: {}, fcProgress: { 1: future, 2: ratee }, qcmAnswers: { 10: 2 } };
    expect(avancement(cartes, [qcm(10), qcm(11)], s)).toBe(33); // 2 sur 6
  });
  it('vaut 0 pour un cours vide', () => {
    expect(avancement([], [], { statuses: {}, fcProgress: {}, qcmAnswers: {} })).toBe(0);
  });
});

describe('statutSuivant', () => {
  it('fait le tour À venir → En cours → Terminé → À venir', () => {
    expect(statutSuivant(undefined)).toBe('inprogress');
    expect(statutSuivant('inprogress')).toBe('completed');
    expect(statutSuivant('completed')).toBe('upcoming');
  });
});

describe('melanger', () => {
  it('garde les mêmes éléments sans modifier le tableau d’origine', () => {
    const origine = [1, 2, 3, 4, 5];
    const resultat = melanger(origine, () => 0);
    expect(origine).toEqual([1, 2, 3, 4, 5]);
    expect([...resultat].sort()).toEqual(origine);
    expect(resultat).not.toEqual(origine);
  });
});

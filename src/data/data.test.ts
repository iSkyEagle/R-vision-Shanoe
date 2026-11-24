import { COURS, FLASHCARDS, QCMS } from '.';

// La progression enregistrée dans le navigateur est rangée par numéro de cours, de flashcard
// et de QCM : ces tests vérifient que les données gardent les numéros de la première version.
describe('données des cours', () => {
  it('contient les sept cours de la première version, dans le même ordre', () => {
    expect(COURS.map((c) => c.id)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(COURS.find((c) => c.id === 6)?.blocs).toHaveLength(45);
    expect(COURS.find((c) => c.id === 7)?.blocs).toHaveLength(10);
  });

  it('garde 145 flashcards et 105 QCM aux numéros uniques', () => {
    expect(FLASHCARDS).toHaveLength(145);
    expect(QCMS).toHaveLength(105);
    expect(new Set(FLASHCARDS.map((f) => f.id)).size).toBe(145);
    expect(new Set(QCMS.map((q) => q.id)).size).toBe(105);
  });

  it('garde les plages de numéros des modules 14 et 15', () => {
    const ids = (coursId: number, liste: { id: number; coursId: number }[]) => liste.filter((x) => x.coursId === coursId).map((x) => x.id);
    expect(Math.min(...ids(6, FLASHCARDS))).toBe(61);
    expect(Math.min(...ids(6, QCMS))).toBe(46);
    expect(Math.min(...ids(7, FLASHCARDS))).toBe(201);
    expect(Math.min(...ids(7, QCMS))).toBe(201);
  });

  it('rattache chaque flashcard et chaque QCM à un cours existant', () => {
    const cours = new Set(COURS.map((c) => c.id));
    expect(FLASHCARDS.every((f) => cours.has(f.coursId))).toBe(true);
    expect(QCMS.every((q) => cours.has(q.coursId))).toBe(true);
  });

  it('donne à chaque QCM une bonne réponse qui existe parmi ses propositions', () => {
    const fautifs = QCMS.filter((q) => !Number.isInteger(q.reponse) || q.reponse < 0 || q.reponse >= q.options.length);
    expect(fautifs.map((q) => q.id)).toEqual([]);
  });

  it('ne laisse aucun bloc de cours vide', () => {
    const vides = COURS.flatMap((c) => c.blocs.filter((b) => !b.titre.trim() || !b.html.trim()).map((b) => `${c.id} · ${b.titre}`));
    expect(vides).toEqual([]);
  });
});

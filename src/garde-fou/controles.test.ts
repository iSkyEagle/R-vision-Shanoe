// Mêmes cas que banc/test_evaluer.py (dépôt portfolio), contrôle par contrôle.
// Les tests du banc sur la notation humaine et le découpage du cours n'ont pas
// d'équivalent ici : ils portent sur le banc, pas sur le garde-fou.
import {
  citationFidele,
  controlerReponse,
  extraireQuestions,
  formatValide,
  questionsAcceptees,
  raisonsDuRejet,
  reponseAppuyee,
  ressemblance,
  sansIndiceLongueur,
  type QuestionBrute,
  type QuestionModele,
} from './controles';

const PASSAGE =
  'La grille compte huit critères principaux, dont certains se divisent en sous-critères, ' +
  'pour un total de dix-huit critères élémentaires. Elle est surtout utilisée en inspection ergonomique.';

function question(remplacements: QuestionBrute = {}): QuestionModele {
  return {
    question: 'Combien de critères principaux compte la grille ?',
    choix: ['Six critères', 'Huit critères', 'Dix critères', 'Douze critères'],
    bonne_reponse: 1,
    citation: 'La grille compte huit critères principaux',
    ...remplacements,
  } as QuestionModele;
}

const reponse = (questions: unknown[]) => JSON.stringify({ questions });

describe('extraireQuestions', () => {
  it('lit un objet JSON', () => {
    const { questions, raison } = extraireQuestions(reponse([question()]));
    expect(raison).toBeNull();
    expect(questions).toHaveLength(1);
  });

  it('lit un JSON entouré de texte ou de balises', () => {
    const brut = 'Voici les questions :\n```json\n' + reponse([question()]) + '\n```';
    expect(extraireQuestions(brut).questions).toHaveLength(1);
  });

  it('signale un JSON tronqué', () => {
    expect(extraireQuestions('{"questions": [{"question": "coup').raison).toBe('JSON illisible');
  });

  it('signale une réponse vide ou sans liste', () => {
    expect(extraireQuestions('  ').raison).toBe('réponse vide');
    expect(extraireQuestions('{"reponse": 3}').raison).toBe('pas de liste de questions');
  });
});

describe('contrôles', () => {
  it('format valide', () => {
    expect(formatValide(question())).toBe(true);
  });

  it('format refusé avec trois propositions', () => {
    expect(formatValide(question({ choix: ['a', 'b', 'c'] }))).toBe(false);
  });

  it('format refusé avec deux propositions identiques', () => {
    expect(formatValide(question({ choix: ['Huit', 'huit ', 'Dix', 'Douze'] }))).toBe(false);
  });

  it('format refusé avec une position hors bornes ou mal typée', () => {
    expect(formatValide(question({ bonne_reponse: 4 }))).toBe(false);
    expect(formatValide(question({ bonne_reponse: '1' }))).toBe(false);
    expect(formatValide(question({ bonne_reponse: true }))).toBe(false);
  });

  it('citation fidèle malgré la casse, les apostrophes et les espaces', () => {
    const passage = 'L’incitation indique à l’utilisateur ce qu’il peut faire et où il se trouve.';
    const q = question({ citation: "l'incitation indique à  l'utilisateur ce qu'il peut faire" });
    expect(citationFidele(q, passage)).toBe(true);
  });

  it('citation inventée ou reformulée', () => {
    expect(citationFidele(question({ citation: 'La grille contient huit grands critères principaux' }), PASSAGE)).toBe(false);
  });

  it('citation trop courte', () => {
    expect(citationFidele(question({ citation: 'huit critères' }), PASSAGE)).toBe(false);
  });

  it('réponse appuyée par la citation', () => {
    expect(reponseAppuyee(question())).toBe(true);
  });

  it('réponse en chiffres et citation en lettres', () => {
    // Cas rencontré sur une vraie sortie : réponse « 18 », cours « dix-huit ».
    const q = question({ choix: ['8', '16', '18', '20'], bonne_reponse: 2, citation: 'pour un total de dix-huit critères élémentaires' });
    expect(reponseAppuyee(q)).toBe(true);
    expect(reponseAppuyee({ ...q, bonne_reponse: 0 })).toBe(false);
  });

  it('réponse absente de la citation', () => {
    expect(reponseAppuyee(question({ citation: 'Elle est surtout utilisée en inspection ergonomique' }))).toBe(false);
  });

  it('indice de longueur', () => {
    const q = question({ choix: ['Six', 'Huit critères principaux répartis en plusieurs familles distinctes', 'Dix', 'Douze'] });
    expect(sansIndiceLongueur(q)).toBe(false);
    expect(sansIndiceLongueur(question())).toBe(true);
  });

  it('ressemblance', () => {
    const a = 'Combien de critères principaux compte la grille ?';
    expect(ressemblance(a, 'Combien de critères principaux la grille compte-t-elle ?')).toBeGreaterThanOrEqual(0.7);
    expect(ressemblance(a, "À quoi sert l'inspection ergonomique ?")).toBeLessThan(0.3);
  });
});

// Équivalent de la classe EvaluerModele du banc, pour un appel au modèle.
describe('controlerReponse', () => {
  it('compte les contrôles réussis et ne garde que les questions qui passent tout', () => {
    const bonne = question();
    const inventee = question({ question: 'À quoi sert la grille ?', citation: 'Elle sert à noter les utilisateurs sur dix', bonne_reponse: 3 });
    const r = controlerReponse(reponse([bonne, inventee]), PASSAGE);
    expect(r.echec).toBeNull();
    expect(r.questions).toHaveLength(2);
    expect(r.questions.filter((q) => q.mesures.citation_fidele)).toHaveLength(1);
    expect(r.questions[0].tousControles).toBe(true);
    expect(r.questions.map((q) => q.bonneReponse)).toEqual([1, 3]);
    expect(questionsAcceptees(r).map((q) => q.question)).toEqual(['Combien de critères principaux compte la grille ?']);
  });

  it('repère un doublon', () => {
    const r = controlerReponse(reponse([question(), question()]), PASSAGE);
    expect(r.questions[0].mesures.sans_doublon).toBe(true);
    expect(r.questions[1].mesures.sans_doublon).toBe(false);
  });

  it('repère un doublon avec une question déjà proposée avant cette série', () => {
    const r = controlerReponse(reponse([question()]), PASSAGE, { precedentes: ['Combien de critères principaux la grille compte-t-elle ?'] });
    expect(r.questions[0].mesures.sans_doublon).toBe(false);
  });

  it('compte une réponse illisible comme un échec', () => {
    expect(controlerReponse('{coupé', PASSAGE)).toEqual({ questions: [], echec: 'JSON illisible' });
  });

  it('ne juge que le nombre de questions demandé', () => {
    const trois = [question(), question({ question: 'Autre énoncé sans rapport ?' }), question({ question: 'Troisième énoncé différent ?' })];
    expect(controlerReponse(reponse(trois), PASSAGE, { attendues: 2 }).questions).toHaveLength(2);
  });

  it('ne plante pas sur des champs absents ou mal typés', () => {
    const r = controlerReponse(reponse([{ question: 3, choix: 'a', citation: ['x'] }, 'pas un objet']), PASSAGE);
    expect(r.questions).toHaveLength(1);
    expect(r.questions[0]).toMatchObject({ question: '', choix: [], bonneReponse: null, citation: '', tousControles: false });
  });
});

describe('raisonsDuRejet', () => {
  it('explique chaque contrôle échoué, et rien pour une question acceptée', () => {
    const r = controlerReponse(reponse([question(), question({ question: 'Que contient la grille ?', citation: 'La grille contient huit grands critères principaux' })]), PASSAGE);
    expect(raisonsDuRejet(r.questions[0])).toEqual([]);
    expect(raisonsDuRejet(r.questions[1])).toEqual(['La citation ne figure pas mot pour mot dans le passage, ou elle est trop courte']);
  });
});

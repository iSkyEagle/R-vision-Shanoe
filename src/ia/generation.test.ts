// @vitest-environment node
import { ErreurFournisseur } from './fournisseur';
import { genererQuiz, MESSAGES_ECHEC, type OptionsGeneration } from './generation';
import { creerFournisseurSimule } from './simule';

const PASSAGE =
  'La grille compte huit critères principaux, dont certains se divisent en sous-critères, ' +
  'pour un total de dix-huit critères élémentaires. Elle est surtout utilisée en inspection ergonomique.';

const BONNE = {
  question: 'Combien de critères principaux compte la grille ?',
  choix: ['Six critères', 'Huit critères', 'Dix critères', 'Douze critères'],
  bonne_reponse: 1,
  citation: 'La grille compte huit critères principaux',
};
const INVENTEE = { ...BONNE, question: 'À quoi sert la grille ?', citation: 'Elle sert à noter les utilisateurs sur dix' };
const reponse = (...questions: unknown[]) => JSON.stringify({ questions });

const limite = (ms?: number) => new ErreurFournisseur('limite', 'mistral', 'trop de requêtes', { statut: 429, reessayerApresMs: ms });
const refus = () => new ErreurFournisseur('refus', 'mistral', 'clé refusée', { statut: 401 });
const panne = () => new ErreurFournisseur('indisponible', 'mistral', 'erreur 503', { statut: 503 });

/** Horloge simulée : les attentes avancent le temps sans attendre réellement. */
function horloge() {
  let t = 0;
  const attentes: number[] = [];
  const options: Pick<OptionsGeneration, 'attendre' | 'maintenant'> = {
    maintenant: () => t,
    attendre: async (ms) => {
      attentes.push(ms);
      t += ms;
    },
  };
  return { options, attentes };
}

describe('genererQuiz', () => {
  it('ne garde que les questions qui passent le garde-fou et explique les rejets', async () => {
    const mistral = creerFournisseurSimule([reponse(BONNE, INVENTEE)], { nom: 'mistral' });
    const r = await genererQuiz({ passage: PASSAGE, nombre: 2 }, { fournisseurs: [mistral] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.fournisseur).toBe('mistral');
    expect(r.acceptees).toEqual([{ question: BONNE.question, choix: BONNE.choix, bonneReponse: 1, citation: BONNE.citation }]);
    expect(r.rejetees).toEqual([
      { question: INVENTEE.question, choix: INVENTEE.choix, citation: INVENTEE.citation, raisons: ['La citation ne figure pas mot pour mot dans le passage, ou elle est trop courte', 'La bonne réponse ne se retrouve pas dans la citation'] },
    ]);
    expect(r.tentatives.map((t) => t.issue)).toEqual(['reussite']);
  });

  it('envoie la consigne du banc avec le passage et le nombre demandé', async () => {
    const mistral = creerFournisseurSimule([reponse(BONNE)]);
    await genererQuiz({ passage: PASSAGE, nombre: 3, dejaPosees: ['Ancienne question ?'] }, { fournisseurs: [mistral] });
    expect(mistral.appels[0].consigne).toContain(`<passage>\n${PASSAGE}\n</passage>`);
    expect(mistral.appels[0].consigne).toContain('Rédige exactement 3 questions');
    expect(mistral.appels[0].consigne).toContain('- Ancienne question ?');
    expect(mistral.appels[0].systeme).toContain('uniquement sur le passage fourni');
  });

  it('rejette une question déjà posée', async () => {
    const mistral = creerFournisseurSimule([reponse(BONNE)]);
    const r = await genererQuiz({ passage: PASSAGE, nombre: 1, dejaPosees: ['Combien de critères principaux la grille compte-t-elle ?'] }, { fournisseurs: [mistral] });
    expect(r.ok && r.acceptees).toEqual([]);
    expect(r.ok && r.rejetees[0].raisons).toEqual(['La question est trop proche d’une question précédente']);
  });

  it('ne juge que le nombre de questions demandé', async () => {
    const mistral = creerFournisseurSimule([reponse(BONNE, { ...BONNE, question: 'Autre énoncé sans rapport ?' })]);
    const r = await genererQuiz({ passage: PASSAGE, nombre: 1 }, { fournisseurs: [mistral] });
    expect(r.ok && r.acceptees.length + r.rejetees.length).toBe(1);
  });

  it('réessaie après une courte attente quand la limite de requêtes est atteinte', async () => {
    const { options, attentes } = horloge();
    const mistral = creerFournisseurSimule([limite(1200), reponse(BONNE)], { nom: 'mistral' });
    const gemini = creerFournisseurSimule([reponse(BONNE)], { nom: 'gemini' });
    const r = await genererQuiz({ passage: PASSAGE, nombre: 1 }, { fournisseurs: [mistral, gemini], ...options });
    expect(r.ok && r.fournisseur).toBe('mistral');
    expect(attentes).toEqual([1200]);
    expect(gemini.appels).toHaveLength(0);
  });

  it('bascule vers le secours quand l’attente conseillée est trop longue', async () => {
    const { options, attentes } = horloge();
    const mistral = creerFournisseurSimule([limite(60_000)], { nom: 'mistral' });
    const gemini = creerFournisseurSimule([reponse(BONNE)], { nom: 'gemini' });
    const r = await genererQuiz({ passage: PASSAGE, nombre: 1 }, { fournisseurs: [mistral, gemini], ...options });
    expect(r.ok && r.fournisseur).toBe('gemini');
    expect(attentes).toEqual([]);
    expect(r.tentatives.map((t) => `${t.fournisseur}:${t.issue}`)).toEqual(['mistral:limite', 'gemini:reussite']);
  });

  it('bascule sans réessayer quand la clé est refusée', async () => {
    const { options } = horloge();
    const mistral = creerFournisseurSimule([refus()], { nom: 'mistral' });
    const gemini = creerFournisseurSimule([reponse(BONNE)], { nom: 'gemini' });
    const r = await genererQuiz({ passage: PASSAGE, nombre: 1 }, { fournisseurs: [mistral, gemini], ...options });
    expect(mistral.appels).toHaveLength(1);
    expect(r.ok && r.fournisseur).toBe('gemini');
  });

  it('bascule tout de suite vers le secours quand le modèle est saturé', async () => {
    const { options, attentes } = horloge();
    const sature = new ErreurFournisseur('indisponible', 'gemini', 'gemini : erreur du service (503) : high demand', { statut: 503 });
    const principal = creerFournisseurSimule([sature], { nom: 'gemini', modele: 'gemini-3.1-flash-lite' });
    const secours = creerFournisseurSimule([reponse(BONNE)], { nom: 'gemini', modele: 'gemini-3.5-flash' });
    const r = await genererQuiz({ passage: PASSAGE, nombre: 1 }, { fournisseurs: [principal, secours], ...options });
    expect(principal.appels).toHaveLength(1);
    expect(attentes).toEqual([]);
    expect(r.ok && r.tentatives.map((t) => `${t.modele}:${t.issue}`)).toEqual(['gemini-3.1-flash-lite:indisponible', 'gemini-3.5-flash:reussite']);
  });

  it('réessaie une fois le dernier fournisseur après une panne', async () => {
    const { options, attentes } = horloge();
    const seul = creerFournisseurSimule([panne(), reponse(BONNE)], { nom: 'gemini' });
    const r = await genererQuiz({ passage: PASSAGE, nombre: 1 }, { fournisseurs: [seul], ...options });
    expect(seul.appels).toHaveLength(2);
    expect(attentes).toEqual([1000]);
    expect(r.ok).toBe(true);
  });

  it('passe au suivant sans réessayer quand la réponse est coupée par la limite de jetons', async () => {
    const { options, attentes } = horloge();
    const coupee = { texte: '{"questions": [{"question": "Coup', fin: 'MAX_TOKENS', tronquee: true, jetonsReflexion: 1400 };
    const principal = creerFournisseurSimule([coupee], { nom: 'gemini', modele: 'gemini-3.5-flash' });
    const secours = creerFournisseurSimule([reponse(BONNE)], { nom: 'gemini', modele: 'gemini-3.1-flash-lite' });
    const r = await genererQuiz({ passage: PASSAGE, nombre: 1 }, { fournisseurs: [principal, secours], ...options });
    expect(principal.appels).toHaveLength(1);
    expect(attentes).toEqual([]);
    expect(r.ok && r.tentatives[0]).toMatchObject({ issue: 'reponse_illisible', detail: 'JSON illisible (33 caractères, fin : MAX_TOKENS)', jetonsReflexion: 1400 });
  });

  it('demande une limite de jetons assez haute pour la réflexion du modèle', async () => {
    const simule = creerFournisseurSimule([reponse(BONNE)]);
    await genererQuiz({ passage: PASSAGE, nombre: 3 }, { fournisseurs: [simule] });
    expect(simule.appels[0].maxJetons).toBeGreaterThanOrEqual(8192);
  });

  it('réessaie quand le modèle rend un JSON illisible', async () => {
    const { options } = horloge();
    const mistral = creerFournisseurSimule(['{"questions": [{"question": "coup', reponse(BONNE)], { nom: 'mistral' });
    const r = await genererQuiz({ passage: PASSAGE, nombre: 1 }, { fournisseurs: [mistral], ...options });
    expect(r.ok && r.tentatives.map((t) => t.issue)).toEqual(['reponse_illisible', 'reussite']);
  });

  it.each([
    ['limite', [limite(60_000)], [limite(90_000)], 60_000],
    ['refus', [refus()], [refus()], undefined],
    ['indisponible', [panne()], [refus()], undefined],
    ['reponse_illisible', ['pas du json'], ['toujours pas'], undefined],
  ] as const)('renvoie « %s » quand tout échoue, sans jamais rester muet', async (code, etapesA, etapesB, attente) => {
    const { options } = horloge();
    const r = await genererQuiz(
      { passage: PASSAGE, nombre: 1 },
      { fournisseurs: [creerFournisseurSimule([...etapesA], { nom: 'mistral' }), creerFournisseurSimule([...etapesB], { nom: 'gemini' })], ...options },
    );
    expect(r).toMatchObject({ ok: false, erreur: code, reessayerDansMs: attente });
    expect(MESSAGES_ECHEC[code]).toBeTruthy();
  });

  it('s’arrête quand le temps accordé est écoulé', async () => {
    const { options } = horloge();
    const lent = creerFournisseurSimule([panne()], { nom: 'gemini' });
    const r = await genererQuiz({ passage: PASSAGE, nombre: 1 }, { fournisseurs: [lent], budgetMs: 500, ...options });
    expect(r).toMatchObject({ ok: false, erreur: 'indisponible' }); // l'attente d'une seconde dépasserait le budget
    expect(lent.appels).toHaveLength(1);
  });

  it('interrompt un appel qui dépasse le temps total accordé, sans rester bloqué', async () => {
    const lent = creerFournisseurSimule([
      (requete) =>
        new Promise<string>((_resolve, reject) =>
          requete.signal?.addEventListener('abort', () => reject(new ErreurFournisseur('delai', 'gemini', 'gemini : interrompu'))),
        ),
    ], { nom: 'gemini' });
    const debut = Date.now();
    const r = await genererQuiz({ passage: PASSAGE, nombre: 1 }, { fournisseurs: [lent], budgetMs: 80 });
    expect(r).toMatchObject({ ok: false, erreur: 'indisponible' });
    expect(lent.appels[0].signal).toBeInstanceOf(AbortSignal);
    expect(Date.now() - debut).toBeLessThan(2_000);
  });

  it('transforme une erreur imprévue en panne du fournisseur', async () => {
    const { options } = horloge();
    const bogue = creerFournisseurSimule([() => Promise.reject(new TypeError('bogue'))], { nom: 'mistral' });
    const r = await genererQuiz({ passage: PASSAGE, nombre: 1 }, { fournisseurs: [bogue], ...options });
    expect(r).toMatchObject({ ok: false, erreur: 'indisponible' });
  });
});

// @vitest-environment node
import { ErreurFournisseur, type Fetch } from '../ia/fournisseur';
import { creerFournisseurSimule } from '../ia/simule';
import { texteDuBloc } from '../ia/texte';
import type { Cours } from '../types';
import { creerGestionnaire, fournisseursDepuisEnv, lireDemande, type OptionsGestionnaire } from './quiz';

const COURS_TEST: Cours[] = [
  {
    id: 1,
    titre: 'Ergonomie',
    sousTitre: '',
    icone: '',
    blocs: [
      {
        titre: 'La grille',
        html:
          '<p>La grille compte huit critères principaux, dont certains se divisent en sous-critères, ' +
          'pour un total de dix-huit critères élémentaires.</p><p>Elle est surtout utilisée en inspection ergonomique.</p>',
      },
    ],
  },
];
const BONNE = {
  question: 'Combien de critères principaux compte la grille ?',
  choix: ['Six critères', 'Huit critères', 'Dix critères', 'Douze critères'],
  bonne_reponse: 1,
  citation: 'La grille compte huit critères principaux',
};
const INVENTEE = { ...BONNE, question: 'À quoi sert la grille ?', citation: 'Elle sert à noter les utilisateurs sur dix' };
const reponseModele = (...questions: unknown[]) => JSON.stringify({ questions });

const URL_API = 'https://revision.exemple/api/quiz';
function post(corps: unknown, enTetes: Record<string, string> = {}) {
  return new Request(URL_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...enTetes },
    body: typeof corps === 'string' ? corps : JSON.stringify(corps),
  });
}

function gestionnaire(options: Partial<OptionsGestionnaire> = {}) {
  const journal: Record<string, unknown>[] = [];
  const gerer = creerGestionnaire({
    env: {},
    cours: COURS_TEST,
    fournisseurs: [creerFournisseurSimule([reponseModele(BONNE, INVENTEE)], { nom: 'mistral' })],
    attendre: async () => {},
    journal: (e) => journal.push(e),
    ...options,
  });
  return { gerer, journal };
}

describe('POST /api/quiz', () => {
  it('génère à partir du vrai texte du passage et renvoie acceptées et rejetées', async () => {
    const simule = creerFournisseurSimule([reponseModele(BONNE, INVENTEE)], { nom: 'mistral', modele: 'mistral-small-latest' });
    const { gerer } = gestionnaire({ fournisseurs: [simule] });
    const reponse = await gerer(post({ coursId: 1, bloc: 0, nombre: 2 }));
    expect(reponse.status).toBe(200);
    expect(reponse.headers.get('cache-control')).toBe('no-store');
    const corps = await reponse.json();
    expect(corps).toMatchObject({
      passage: { coursId: 1, bloc: 0, titre: 'La grille' },
      fournisseur: 'mistral',
      modele: 'mistral-small-latest',
      questions: [{ question: BONNE.question, bonneReponse: 1, citation: BONNE.citation }],
    });
    expect(corps.rejetees).toHaveLength(1);
    expect(corps.rejetees[0].raisons[0]).toContain('ne figure pas mot pour mot');
    expect(simule.appels[0].consigne).toContain(texteDuBloc(COURS_TEST[0].blocs[0].html));
  });

  it('demande trois questions par défaut', async () => {
    const simule = creerFournisseurSimule([reponseModele(BONNE)]);
    await gestionnaire({ fournisseurs: [simule] }).gerer(post({ coursId: 1, bloc: 0 }));
    expect(simule.appels[0].consigne).toContain('Rédige exactement 3 questions');
  });

  it.each([
    ['du texte qui n’est pas du JSON', '{coupé', 400],
    ['un tableau', [], 400],
    ['un cours non entier', { coursId: '1', bloc: 0 }, 400],
    ['un bloc négatif', { coursId: 1, bloc: -1 }, 400],
    ['trop de questions', { coursId: 1, bloc: 0, nombre: 6 }, 400],
    ['aucune question', { coursId: 1, bloc: 0, nombre: 0 }, 400],
    ['des énoncés déjà posés mal formés', { coursId: 1, bloc: 0, dejaPosees: [3] }, 400],
    ['un cours inconnu', { coursId: 9, bloc: 0 }, 404],
    ['un bloc inconnu', { coursId: 1, bloc: 4 }, 404],
  ] as const)('refuse %s', async (_cas, corps, statut) => {
    const simule = creerFournisseurSimule([reponseModele(BONNE)]);
    const reponse = await gestionnaire({ fournisseurs: [simule] }).gerer(post(corps));
    expect(reponse.status).toBe(statut);
    expect((await reponse.json()).message).toBeTruthy();
    expect(simule.appels).toHaveLength(0);
  });

  it('refuse un corps trop gros, un autre type de contenu et une autre méthode', async () => {
    const { gerer } = gestionnaire();
    expect((await gerer(post(`{"coursId":1,"bloc":0,"x":"${'a'.repeat(17_000)}"}`))).status).toBe(413);
    // La plus grosse demande valide (30 énoncés de 500 caractères) passe sous la limite.
    expect((await gerer(post({ coursId: 1, bloc: 0, dejaPosees: Array(30).fill('é'.repeat(500)) }))).status).toBe(200);
    expect((await gerer(new Request(URL_API, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{"coursId":1,"bloc":0}' }))).status).toBe(415);
    const put = await gerer(new Request(URL_API, { method: 'PUT' }));
    expect(put.status).toBe(405);
    expect(put.headers.get('allow')).toBe('GET, POST, OPTIONS');
  });

  it('répond 503 avec un message clair quand aucun fournisseur n’est configuré', async () => {
    const { gerer, journal } = gestionnaire({ fournisseurs: [] });
    const reponse = await gerer(post({ coursId: 1, bloc: 0 }));
    expect(reponse.status).toBe(503);
    expect(await reponse.json()).toEqual({ erreur: 'non_configure', message: 'La génération de questions est momentanément indisponible.' });
    expect(journal).toEqual([{ evenement: 'quiz', issue: 'non_configure' }]);
  });

  it('transmet une limite atteinte partout avec l’attente conseillée', async () => {
    const limite = new ErreurFournisseur('limite', 'mistral', '429', { statut: 429, reessayerApresMs: 40_000 });
    const { gerer } = gestionnaire({ fournisseurs: [creerFournisseurSimule([limite])] });
    const reponse = await gerer(post({ coursId: 1, bloc: 0 }));
    expect(reponse.status).toBe(429);
    expect(reponse.headers.get('retry-after')).toBe('40');
    expect(await reponse.json()).toMatchObject({ erreur: 'limite', reessayerDansS: 40 });
  });

  it('renvoie 503 quand les fournisseurs sont en panne, 502 quand leurs réponses sont illisibles', async () => {
    const panne = new ErreurFournisseur('indisponible', 'mistral', '503', { statut: 503 });
    expect((await gestionnaire({ fournisseurs: [creerFournisseurSimule([panne])] }).gerer(post({ coursId: 1, bloc: 0 }))).status).toBe(503);
    expect((await gestionnaire({ fournisseurs: [creerFournisseurSimule(['pas du json'])] }).gerer(post({ coursId: 1, bloc: 0 }))).status).toBe(502);
  });

  it('limite le nombre de demandes par adresse et par minute', async () => {
    let t = 0;
    const { gerer } = gestionnaire({ limiteParMinute: 2, maintenant: () => t });
    const depuis = (adresse: string) => post({ coursId: 1, bloc: 0 }, { 'X-Forwarded-For': `${adresse}, 10.0.0.1` });
    expect((await gerer(depuis('1.1.1.1'))).status).toBe(200);
    expect((await gerer(depuis('1.1.1.1'))).status).toBe(200);
    const trop = await gerer(depuis('1.1.1.1'));
    expect(trop.status).toBe(429);
    expect(await trop.json()).toMatchObject({ erreur: 'trop_de_demandes', reessayerDansS: 60 });
    expect((await gerer(depuis('2.2.2.2'))).status).toBe(200);
    t = 61_000;
    expect((await gerer(depuis('1.1.1.1'))).status).toBe(200);
  });

  it('journalise l’issue sans texte de cours, sans question et sans adresse', async () => {
    const { gerer, journal } = gestionnaire();
    await gerer(post({ coursId: 1, bloc: 0, nombre: 2, dejaPosees: ['Ma question perso ?'] }, { 'X-Forwarded-For': '9.9.9.9' }));
    expect(journal[0]).toMatchObject({ evenement: 'quiz', coursId: 1, bloc: 0, nombre: 2, issue: 'reussite', fournisseur: 'mistral', acceptees: 1, rejetees: 1 });
    const texte = JSON.stringify(journal);
    for (const interdit of ['grille', 'Combien', 'perso', '9.9.9.9']) expect(texte).not.toContain(interdit);
  });
});

describe('journal en cas de refus', () => {
  it('donne le code et l’explication du fournisseur, pour comprendre sans rien afficher à l’utilisatrice', async () => {
    const f = (async () =>
      new Response(JSON.stringify({ message: 'Unauthorized', request_id: 'x' }), { status: 401, headers: { 'Content-Type': 'application/json' } })) as unknown as Fetch;
    const journal: Record<string, unknown>[] = [];
    const gerer = creerGestionnaire({ env: { FOURNISSEUR: 'mistral', MISTRAL_API_KEY: 'cle-secrete', FOURNISSEUR_SECOURS: 'aucun' }, fetch: f, cours: COURS_TEST, journal: (e) => journal.push(e) });
    const reponse = await gerer(post({ coursId: 1, bloc: 0 }));
    expect(reponse.status).toBe(503);
    expect(await reponse.text()).not.toContain('Unauthorized');
    expect(journal[0]).toMatchObject({ issue: 'refus', tentatives: [{ fournisseur: 'mistral', issue: 'refus', detail: 'mistral : requête refusée (401) : Unauthorized' }] });
    expect(JSON.stringify(journal)).not.toContain('cle-secrete');
  });
});

describe('origines', () => {
  const autorise = 'https://iskyeagle.github.io';

  it('répond à la vérification préalable d’un site autorisé', async () => {
    const { gerer } = gestionnaire({ env: { ORIGINES_AUTORISEES: `${autorise}/` } });
    const reponse = await gerer(new Request(URL_API, { method: 'OPTIONS', headers: { Origin: autorise } }));
    expect(reponse.status).toBe(204);
    expect(reponse.headers.get('access-control-allow-origin')).toBe(autorise);
    expect(reponse.headers.get('access-control-allow-headers')).toBe('Content-Type');
    const post200 = await gerer(post({ coursId: 1, bloc: 0 }, { Origin: autorise }));
    expect(post200.headers.get('access-control-allow-origin')).toBe(autorise);
  });

  it('refuse un autre site, même sans vérification préalable', async () => {
    const simule = creerFournisseurSimule([reponseModele(BONNE)]);
    const { gerer } = gestionnaire({ env: { ORIGINES_AUTORISEES: autorise }, fournisseurs: [simule] });
    expect((await gerer(new Request(URL_API, { method: 'OPTIONS', headers: { Origin: 'https://pirate.exemple' } }))).status).toBe(403);
    expect((await gerer(post({ coursId: 1, bloc: 0 }, { Origin: 'https://pirate.exemple' }))).status).toBe(403);
    expect(simule.appels).toHaveLength(0);
  });

  it('accepte le site servi par le même hébergeur et les appels sans navigateur', async () => {
    const { gerer } = gestionnaire();
    expect((await gerer(post({ coursId: 1, bloc: 0 }, { Origin: 'https://revision.exemple' }))).status).toBe(200);
    expect((await gerer(post({ coursId: 1, bloc: 0 }))).status).toBe(200);
  });
});

describe('GET /api/quiz', () => {
  it('indique l’état des réglages sans aucun secret', async () => {
    const f = (async () => new Response('{}')) as unknown as Fetch;
    const gerer = creerGestionnaire({ env: { FOURNISSEUR: 'mistral', MISTRAL_API_KEY: 'cle-mistral', GEMINI_API_KEY: 'cle-gemini', GEMINI_MODELE: 'gemini-x' }, fetch: f });
    const texte = await (await gerer(new Request(URL_API))).text();
    expect(JSON.parse(texte)).toEqual({ pret: true, fournisseurs: [{ nom: 'mistral', modele: 'mistral-small-latest' }, { nom: 'gemini', modele: 'gemini-x' }] });
    expect(texte).not.toContain('cle-');
  });
});

describe('fournisseursDepuisEnv', () => {
  it('suit les réglages : principal, secours, ou aucun', () => {
    expect(fournisseursDepuisEnv({ ANTHROPIC_API_KEY: 'a', GEMINI_API_KEY: 'g' }).map((f) => `${f.nom}:${f.modele}`)).toEqual([
      'claude:claude-haiku-5-5',
      'gemini:gemini-3.1-flash-lite',
    ]);
    expect(fournisseursDepuisEnv({ ANTHROPIC_API_KEY: 'a', FOURNISSEUR: 'anthropic:claude-x' }).map((f) => `${f.nom}:${f.modele}`)).toEqual(['claude:claude-x']);
    const cles = { MISTRAL_API_KEY: 'm', GEMINI_API_KEY: 'g', FOURNISSEUR: 'mistral' };
    expect(fournisseursDepuisEnv(cles).map((f) => f.nom)).toEqual(['mistral', 'gemini']);
    expect(fournisseursDepuisEnv({ ...cles, FOURNISSEUR: 'gemini', FOURNISSEUR_SECOURS: 'mistral' }).map((f) => f.nom)).toEqual(['gemini', 'mistral']);
    expect(fournisseursDepuisEnv({ ...cles, FOURNISSEUR_SECOURS: 'aucun' }).map((f) => f.nom)).toEqual(['mistral']);
    expect(fournisseursDepuisEnv({ ...cles, FOURNISSEUR: 'Gemini ', FOURNISSEUR_SECOURS: 'gemini' }).map((f) => f.nom)).toEqual(['gemini']);
  });

  it('accepte un modèle par élément et plusieurs secours, sans doublon', () => {
    const decrire = (env: Record<string, string>) => fournisseursDepuisEnv({ GEMINI_API_KEY: 'g', MISTRAL_API_KEY: 'm', ...env }).map((f) => `${f.nom}:${f.modele}`);
    expect(decrire({ FOURNISSEUR: 'gemini', FOURNISSEUR_SECOURS: 'gemini:gemini-3.5-flash' })).toEqual(['gemini:gemini-3.1-flash-lite', 'gemini:gemini-3.5-flash']);
    expect(decrire({ FOURNISSEUR: 'gemini', FOURNISSEUR_SECOURS: 'gemini:gemini-3.5-flash, mistral' })).toEqual([
      'gemini:gemini-3.1-flash-lite',
      'gemini:gemini-3.5-flash',
      'mistral:mistral-small-latest',
    ]);
    expect(decrire({ FOURNISSEUR: 'gemini', FOURNISSEUR_SECOURS: 'gemini, gemini:gemini-3.1-flash-lite' })).toEqual(['gemini:gemini-3.1-flash-lite']);
    expect(decrire({ FOURNISSEUR: 'gemini', GEMINI_MODELE: 'gemini-x', FOURNISSEUR_SECOURS: 'aucun' })).toEqual(['gemini:gemini-x']);
  });

  it('ignore un fournisseur sans clé ou inconnu', () => {
    expect(fournisseursDepuisEnv({ GEMINI_API_KEY: 'g' }).map((f) => f.nom)).toEqual(['gemini']);
    expect(fournisseursDepuisEnv({ FOURNISSEUR: 'claude', MISTRAL_API_KEY: 'm', FOURNISSEUR_SECOURS: 'aucun' })).toEqual([]);
    expect(fournisseursDepuisEnv({ FOURNISSEUR: 'openai', MISTRAL_API_KEY: 'm' }).map((f) => f.nom)).toEqual([]);
    expect(fournisseursDepuisEnv({})).toEqual([]);
  });
});

describe('lireDemande', () => {
  it('complète les valeurs par défaut', () => {
    expect(lireDemande({ coursId: 6, bloc: 2 })).toEqual({ coursId: 6, bloc: 2, nombre: 3, dejaPosees: [] });
  });
});

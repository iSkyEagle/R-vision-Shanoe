// Vérifie que le serveur fonctionne une fois compilé en JavaScript et chargé par Node,
// comme dans une fonction Vercel : modules ES, imports résolus, réponse complète.
// Aucun appel réseau : fetch est remplacé par une réponse simulée de l'API Messages (Claude).
// Usage : npm run verifier:serveur (compile d'abord avec tsconfig.serveur.json).
import assert from 'node:assert/strict';

const CLE = 'cle-factice-de-verification';
process.env.ANTHROPIC_API_KEY = CLE;
process.env.FOURNISSEUR_SECOURS = 'aucun';

const { COURS } = await import('../.serveur-compile/src/data/index.js');
const { texteDuBloc } = await import('../.serveur-compile/src/ia/texte.js');
const { creerGestionnaire } = await import('../.serveur-compile/src/serveur/quiz.js');

const passage = texteDuBloc(COURS.find((c) => c.id === 6).blocs[0].html);
const phrase = passage.split('\n').find((l) => l.length > 40);
const mots = phrase.split(' ');
const reponseJuste = mots.slice(0, 3).join(' ');

const appels = [];
globalThis.fetch = async (url, init) => {
  appels.push({ url, init });
  const questions = [
    { question: 'Que dit le cours ?', choix: [reponseJuste, 'Le système nerveux central', 'Le tube digestif humain', 'Le squelette osseux entier'], bonne_reponse: 0, citation: phrase },
    { question: 'Question inventée ?', choix: ['a1', 'b2', 'c3', 'd4'], bonne_reponse: 1, citation: 'Cette phrase ne figure pas dans le cours.' },
  ];
  return new Response(JSON.stringify({ model: 'claude-haiku-5-5', content: [{ type: 'text', text: JSON.stringify({ questions }) }], stop_reason: 'end_turn' }), {
    headers: { 'Content-Type': 'application/json' },
  });
};

const { default: fonction } = await import('../.serveur-compile/api/quiz.js');
assert.equal(typeof fonction.fetch, 'function', 'api/quiz.ts doit exporter { fetch }');

const etat = await (await fonction.fetch(new Request('https://exemple.test/api/quiz'))).json();
assert.deepEqual(etat, { pret: true, fournisseurs: [{ nom: 'claude', modele: 'claude-haiku-5-5' }] });

const reponse = await fonction.fetch(
  new Request('https://exemple.test/api/quiz', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ coursId: 6, bloc: 0, nombre: 2 }),
  }),
);
const texte = await reponse.text();
assert.equal(reponse.status, 200, texte);
const corps = JSON.parse(texte);
assert.equal(corps.questions.length, 1);
assert.equal(corps.rejetees.length, 1);
assert.ok(corps.rejetees[0].raisons.length > 0);
assert.ok(!texte.includes(CLE), 'la clé ne doit jamais apparaître dans une réponse');
assert.equal(appels.length, 1);
assert.equal(appels[0].url, 'https://api.anthropic.com/v1/messages');
assert.equal(appels[0].init.headers['x-api-key'], CLE);
assert.ok(JSON.parse(appels[0].init.body).messages[0].content.includes(phrase), 'le passage du cours est envoyé au modèle');

const sansCle = creerGestionnaire({ env: {}, journal: () => {} });
const nonConfigure = await sansCle(
  new Request('https://exemple.test/api/quiz', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"coursId":6,"bloc":0}' }),
);
assert.equal(nonConfigure.status, 503);

console.log('Serveur compilé : chargement, génération simulée, garde-fou et absence de clé vérifiés.');

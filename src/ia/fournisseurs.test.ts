// @vitest-environment node
import { ErreurFournisseur, lireRetryAfter, type Fetch, type RequeteModele } from './fournisseur';
import { creerMistral, URL_MISTRAL } from './mistral';
import { attenteGemini, creerGemini, urlGemini } from './gemini';
import { creerClaude, URL_CLAUDE } from './claude';

const REQUETE: RequeteModele = { systeme: 'Système', consigne: 'Consigne', temperature: 0.7, maxJetons: 1500 };
const CLE = 'cle-secrete-123';

/** Faux fetch : enregistre l'appel et rend la réponse prévue. */
function fauxFetch(reponse: Response | (() => Promise<Response>)) {
  const appels: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    appels.push({ url, init });
    return typeof reponse === 'function' ? reponse() : reponse.clone();
  }) as unknown as Fetch;
  return { f, appels };
}

const json = (corps: unknown, statut = 200, enTetes: Record<string, string> = {}) =>
  new Response(JSON.stringify(corps), { status: statut, headers: { 'Content-Type': 'application/json', ...enTetes } });

async function erreurDe(promesse: Promise<unknown>): Promise<ErreurFournisseur> {
  try {
    await promesse;
  } catch (e) {
    if (e instanceof ErreurFournisseur) return e;
    throw e;
  }
  throw new Error('aucune erreur levée');
}

describe('Mistral', () => {
  it('envoie la consigne en mode JSON avec la clé dans l’en-tête', async () => {
    const { f, appels } = fauxFetch(json({ model: 'mistral-small-2603', choices: [{ message: { content: '{"questions": []}' } }] }));
    const reponse = await creerMistral({ cle: CLE, fetch: f }).generer(REQUETE);
    expect(reponse).toMatchObject({ texte: '{"questions": []}', modele: 'mistral-small-2603', tronquee: false });
    expect(appels[0].url).toBe(URL_MISTRAL);
    expect((appels[0].init.headers as Record<string, string>).Authorization).toBe(`Bearer ${CLE}`);
    expect(JSON.parse(appels[0].init.body as string)).toEqual({
      model: 'mistral-small-latest',
      messages: [
        { role: 'system', content: 'Système' },
        { role: 'user', content: 'Consigne' },
      ],
      temperature: 0.7,
      max_tokens: 1500,
      response_format: { type: 'json_object' },
    });
  });

  it('indique une réponse coupée et les jetons produits', async () => {
    const { f } = fauxFetch(json({ choices: [{ message: { content: '{"questions": [' }, finish_reason: 'length' }], usage: { completion_tokens: 1500 } }));
    expect(await creerMistral({ cle: CLE, fetch: f }).generer(REQUETE)).toMatchObject({ fin: 'length', tronquee: true, jetonsSortie: 1500 });
  });

  it('accepte un contenu découpé en morceaux de texte', async () => {
    const { f } = fauxFetch(json({ choices: [{ message: { content: [{ type: 'text', text: '{"questions"' }, { type: 'text', text: ': []}' }] } }] }));
    expect((await creerMistral({ cle: CLE, fetch: f }).generer(REQUETE)).texte).toBe('{"questions": []}');
  });

  it.each([
    [429, 'limite'],
    [401, 'refus'],
    [403, 'refus'],
    [400, 'refus'],
    [500, 'indisponible'],
    [503, 'indisponible'],
  ] as const)('classe le code %i comme « %s »', async (statut, type) => {
    const { f } = fauxFetch(json({ message: 'erreur' }, statut));
    const erreur = await erreurDe(creerMistral({ cle: CLE, fetch: f }).generer(REQUETE));
    expect(erreur).toMatchObject({ type, statut, fournisseur: 'mistral' });
    expect(erreur.message).not.toContain(CLE);
  });

  it('garde l’explication de Mistral pour le journal, sans jamais la clé', async () => {
    const refus = fauxFetch(json({ message: 'Unauthorized', request_id: 'abc' }, 401));
    expect((await erreurDe(creerMistral({ cle: CLE, fetch: refus.f }).generer(REQUETE))).message).toBe('mistral : requête refusée (401) : Unauthorized');
    const modele = fauxFetch(json({ object: 'error', message: 'Invalid model: mistral-inconnu', type: 'invalid_model' }, 400));
    expect((await erreurDe(creerMistral({ cle: CLE, fetch: modele.f }).generer(REQUETE))).message).toContain('Invalid model: mistral-inconnu');
    const echo = fauxFetch(json({ detail: [{ msg: `clé ${CLE} refusée` }] }, 422));
    const erreur = await erreurDe(creerMistral({ cle: CLE, fetch: echo.f }).generer(REQUETE));
    expect(erreur.message).toContain('[clé masquée]');
    expect(erreur.message).not.toContain(CLE);
  });

  it('lit l’attente conseillée d’une limite atteinte', async () => {
    const { f } = fauxFetch(json({}, 429, { 'Retry-After': '2' }));
    expect((await erreurDe(creerMistral({ cle: CLE, fetch: f }).generer(REQUETE))).reessayerApresMs).toBe(2000);
  });

  it('signale une réponse sans texte', async () => {
    const { f } = fauxFetch(json({ choices: [{ message: { content: '  ' } }] }));
    expect((await erreurDe(creerMistral({ cle: CLE, fetch: f }).generer(REQUETE))).type).toBe('reponse_invalide');
  });

  it('signale une réponse qui n’est pas du JSON', async () => {
    const { f } = fauxFetch(new Response('<html>passerelle</html>', { status: 200 }));
    expect((await erreurDe(creerMistral({ cle: CLE, fetch: f }).generer(REQUETE))).type).toBe('reponse_invalide');
  });

  it('signale une connexion impossible', async () => {
    const f = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as Fetch;
    expect((await erreurDe(creerMistral({ cle: CLE, fetch: f }).generer(REQUETE))).type).toBe('indisponible');
  });

  it('abandonne après le délai prévu', async () => {
    const f = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('abandon', 'AbortError'))))) as unknown as Fetch;
    const erreur = await erreurDe(creerMistral({ cle: CLE, fetch: f, delaiMs: 20 }).generer(REQUETE));
    expect(erreur.type).toBe('delai');
  });

  it('s’arrête si la requête est abandonnée', async () => {
    const f = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('abandon', 'AbortError'))))) as unknown as Fetch;
    const controleur = new AbortController();
    const promesse = creerMistral({ cle: CLE, fetch: f, delaiMs: 10_000 }).generer({ ...REQUETE, signal: controleur.signal });
    controleur.abort();
    expect((await erreurDe(promesse)).type).toBe('delai');
  });
});

describe('Gemini', () => {
  it('envoie la consigne avec réponse JSON et la clé dans un en-tête, pas dans l’adresse', async () => {
    const { f, appels } = fauxFetch(json({ modelVersion: 'gemini-3.1-flash-lite-001', candidates: [{ content: { parts: [{ text: '{"questions": []}' }] } }] }));
    const reponse = await creerGemini({ cle: CLE, fetch: f }).generer(REQUETE);
    expect(reponse).toMatchObject({ texte: '{"questions": []}', modele: 'gemini-3.1-flash-lite-001', tronquee: false });
    expect(appels[0].url).toBe(urlGemini('gemini-3.1-flash-lite'));
    expect(appels[0].url).not.toContain(CLE);
    expect((appels[0].init.headers as Record<string, string>)['x-goog-api-key']).toBe(CLE);
    expect(JSON.parse(appels[0].init.body as string)).toEqual({
      systemInstruction: { parts: [{ text: 'Système' }] },
      contents: [{ role: 'user', parts: [{ text: 'Consigne' }] }],
      generationConfig: { temperature: 0.7, maxOutputTokens: 1500, responseMimeType: 'application/json' },
    });
  });

  it('indique une réponse coupée par la limite de jetons et compte la réflexion', async () => {
    const { f } = fauxFetch(
      json({
        candidates: [{ content: { parts: [{ text: '{"questions": [{"question": "Coup' }] }, finishReason: 'MAX_TOKENS' }],
        usageMetadata: { candidatesTokenCount: 120, thoughtsTokenCount: 1380 },
      }),
    );
    expect(await creerGemini({ cle: CLE, fetch: f }).generer(REQUETE)).toMatchObject({ fin: 'MAX_TOKENS', tronquee: true, jetonsSortie: 120, jetonsReflexion: 1380 });
  });

  it('ignore les « pensées » et assemble les morceaux de réponse', async () => {
    const { f } = fauxFetch(json({ candidates: [{ content: { parts: [{ text: 'je réfléchis', thought: true }, { text: '{"questions"' }, { text: ': []}' }] } }] }));
    expect((await creerGemini({ cle: CLE, fetch: f }).generer(REQUETE)).texte).toBe('{"questions": []}');
  });

  it('lit l’attente conseillée dans le corps d’une erreur 429', async () => {
    const corps = { error: { code: 429, status: 'RESOURCE_EXHAUSTED', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '31s' }] } };
    expect(attenteGemini(corps)).toBe(31_000);
    const { f } = fauxFetch(json(corps, 429));
    expect(await erreurDe(creerGemini({ cle: CLE, fetch: f }).generer(REQUETE))).toMatchObject({ type: 'limite', reessayerApresMs: 31_000 });
  });

  it('signale une consigne bloquée ou une réponse vide', async () => {
    const bloquee = fauxFetch(json({ promptFeedback: { blockReason: 'SAFETY' } }));
    expect((await erreurDe(creerGemini({ cle: CLE, fetch: bloquee.f }).generer(REQUETE))).message).toContain('SAFETY');
    const vide = fauxFetch(json({ candidates: [{ content: { parts: [] }, finishReason: 'MAX_TOKENS' }] }));
    const erreur = await erreurDe(creerGemini({ cle: CLE, fetch: vide.f }).generer(REQUETE));
    expect(erreur).toMatchObject({ type: 'reponse_invalide' });
    expect(erreur.message).toContain('MAX_TOKENS');
  });

  it('classe une clé refusée comme un refus, avec l’explication de Google', async () => {
    const { f } = fauxFetch(json({ error: { code: 403, message: 'API key not valid.', status: 'PERMISSION_DENIED' } }, 403));
    const erreur = await erreurDe(creerGemini({ cle: CLE, fetch: f }).generer(REQUETE));
    expect(erreur.type).toBe('refus');
    expect(erreur.message).toBe('gemini : requête refusée (403) : API key not valid.');
  });
});

describe('Claude', () => {
  it('envoie la consigne à l’API Messages avec la clé et la version dans les en-têtes', async () => {
    const { f, appels } = fauxFetch(
      json({ model: 'claude-haiku-5-5', content: [{ type: 'text', text: '{"questions": []}' }], stop_reason: 'end_turn', usage: { output_tokens: 12 } }),
    );
    const reponse = await creerClaude({ cle: CLE, fetch: f }).generer(REQUETE);
    expect(reponse).toMatchObject({ texte: '{"questions": []}', modele: 'claude-haiku-5-5', fin: 'end_turn', tronquee: false, jetonsSortie: 12 });
    expect(appels[0].url).toBe(URL_CLAUDE);
    const enTetes = appels[0].init.headers as Record<string, string>;
    expect(enTetes['x-api-key']).toBe(CLE);
    expect(enTetes['anthropic-version']).toBe('2023-06-01');
    expect(JSON.parse(appels[0].init.body as string)).toEqual({
      model: 'claude-haiku-5-5',
      max_tokens: 1500,
      temperature: 0.7,
      system: 'Système',
      messages: [{ role: 'user', content: 'Consigne' }],
    });
  });

  it('assemble les blocs de texte et ignore les autres', async () => {
    const { f } = fauxFetch(json({ content: [{ type: 'thinking', thinking: '…' }, { type: 'text', text: '```json\n{"questions"' }, { type: 'text', text: ': []}\n```' }] }));
    expect((await creerClaude({ cle: CLE, fetch: f }).generer(REQUETE)).texte).toBe('```json\n{"questions": []}\n```');
  });

  it('signale une réponse coupée par la limite de jetons', async () => {
    const { f } = fauxFetch(json({ content: [{ type: 'text', text: '{"questions": [' }], stop_reason: 'max_tokens' }));
    expect(await creerClaude({ cle: CLE, fetch: f }).generer(REQUETE)).toMatchObject({ fin: 'max_tokens', tronquee: true });
  });

  it.each([
    [401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, 'refus', 'invalid x-api-key'],
    [400, { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } }, 'refus', 'credit balance is too low'],
    [429, { type: 'error', error: { type: 'rate_limit_error', message: 'Number of requests has exceeded your rate limit.' } }, 'limite', 'rate limit'],
    [529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }, 'indisponible', 'Overloaded'],
  ] as const)('classe le code %i et garde l’explication d’Anthropic', async (statut, corps, type, extrait) => {
    const { f } = fauxFetch(json(corps, statut));
    const erreur = await erreurDe(creerClaude({ cle: CLE, fetch: f }).generer(REQUETE));
    expect(erreur.type).toBe(type);
    expect(erreur.message).toContain(extrait);
    expect(erreur.message).not.toContain(CLE);
  });
});

describe('lireRetryAfter', () => {
  it('lit des secondes ou une date', () => {
    expect(lireRetryAfter('1.5')).toBe(1500);
    expect(lireRetryAfter(new Date(10_000).toUTCString(), 4_000)).toBe(6_000);
    expect(lireRetryAfter(null)).toBeUndefined();
    expect(lireRetryAfter('demain')).toBeUndefined();
  });
});

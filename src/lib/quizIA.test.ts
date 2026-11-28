import { demanderQuizIA } from './quizIA';

const DEMANDE = { coursId: 6, bloc: 2, nombre: 3, dejaPosees: ['Ancienne ?'] };
const QUESTION = { question: 'Combien ?', choix: ['a', 'b', 'c', 'd'], bonneReponse: 2, citation: 'La phrase du cours.' };

const json = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: { 'Content-Type': 'application/json' } });
const fetchQuiRend = (reponse: Response) => vi.fn(async () => reponse) as unknown as typeof fetch;

describe('demanderQuizIA', () => {
  it('envoie la demande en JSON au serveur', async () => {
    const f = fetchQuiRend(json({ questions: [], rejetees: [] }));
    await demanderQuizIA(DEMANDE, { fetch: f, url: '/api/quiz' });
    const [url, init] = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/quiz');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body as string)).toEqual(DEMANDE);
  });

  it('rend les questions valides et compte celles qui sont écartées', async () => {
    const malformee = { ...QUESTION, choix: ['a', 'b'] };
    const f = fetchQuiRend(json({ passage: { titre: 'Le néphron' }, questions: [QUESTION, malformee], rejetees: [{}, {}] }));
    expect(await demanderQuizIA(DEMANDE, { fetch: f })).toEqual({ ok: true, questions: [QUESTION], ecartees: 3, titrePassage: 'Le néphron' });
  });

  it('reprend le message et l’attente conseillée du serveur', async () => {
    const f = fetchQuiRend(json({ erreur: 'limite', message: 'Le service est très sollicité.', reessayerDansS: 20 }, 429));
    expect(await demanderQuizIA(DEMANDE, { fetch: f })).toEqual({ ok: false, code: 'limite', message: 'Le service est très sollicité.', reessayerDansS: 20 });
  });

  it('explique qu’il n’y a pas de serveur quand le site répond par une page HTML', async () => {
    const f = fetchQuiRend(new Response('<!DOCTYPE html><title>404</title>', { status: 404 }));
    expect(await demanderQuizIA(DEMANDE, { fetch: f })).toMatchObject({ ok: false, code: 'indisponible', message: "Le Quiz IA n'est pas disponible pour le moment." });
  });

  it('explique une coupure réseau', async () => {
    const f = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    expect(await demanderQuizIA(DEMANDE, { fetch: f })).toMatchObject({ ok: false, code: 'reseau' });
  });

  it('distingue une annulation volontaire', async () => {
    const f = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('abandon', 'AbortError')))),
    ) as unknown as typeof fetch;
    const controleur = new AbortController();
    const promesse = demanderQuizIA(DEMANDE, { fetch: f, signal: controleur.signal });
    controleur.abort();
    expect(await promesse).toMatchObject({ ok: false, code: 'annule' });
  });
});

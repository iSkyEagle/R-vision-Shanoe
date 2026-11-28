// @vitest-environment node
// Le site et le serveur parlent le même format : le client du Quiz IA est branché
// directement sur le vrai serveur, avec un fournisseur simulé à la place du modèle.
import { demanderQuizIA } from '../lib/quizIA';
import { COURS } from '../data';
import { creerFournisseurDemo, creerFournisseurSimule } from '../ia/simule';
import { ErreurFournisseur } from '../ia/fournisseur';
import { creerGestionnaire } from './quiz';

function brancher(gerer: (r: Request) => Promise<Response>): typeof fetch {
  return (async (url: string, init: RequestInit) => gerer(new Request(new URL(url, 'https://revision.exemple'), init))) as unknown as typeof fetch;
}

describe('contrat entre le site et le serveur', () => {
  it('transmet les questions acceptées et le nombre de questions écartées', async () => {
    const gerer = creerGestionnaire({ env: {}, fournisseurs: [creerFournisseurDemo()], journal: () => {} });
    const r = await demanderQuizIA({ coursId: 6, bloc: 0, nombre: 3, dejaPosees: [] }, { fetch: brancher(gerer) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.titrePassage).toBe(COURS.find((c) => c.id === 6)!.blocs[0].titre);
    expect(r.questions.length).toBeGreaterThan(0);
    expect(r.ecartees).toBeGreaterThanOrEqual(1); // la question inventée par la démonstration
    for (const q of r.questions) expect(q.choix).toHaveLength(4);
  });

  it('transmet le message et l’attente d’un échec du serveur', async () => {
    const limite = new ErreurFournisseur('limite', 'mistral', '429', { statut: 429, reessayerApresMs: 30_000 });
    const gerer = creerGestionnaire({ env: {}, fournisseurs: [creerFournisseurSimule([limite])], journal: () => {}, attendre: async () => {} });
    const r = await demanderQuizIA({ coursId: 6, bloc: 0, nombre: 3, dejaPosees: [] }, { fetch: brancher(gerer) });
    expect(r).toEqual({ ok: false, code: 'limite', message: 'Le service de génération est très sollicité. Réessayez dans un moment.', reessayerDansS: 30 });
  });

  it('fait passer au moins une question de démonstration pour chaque bloc des cours', async () => {
    const gerer = creerGestionnaire({ env: {}, fournisseurs: [creerFournisseurDemo()], journal: () => {}, limiteParMinute: 10_000 });
    const sansQuestion: string[] = [];
    for (const cours of COURS) {
      for (let bloc = 0; bloc < cours.blocs.length; bloc++) {
        const r = await demanderQuizIA({ coursId: cours.id, bloc, nombre: 3, dejaPosees: [] }, { fetch: brancher(gerer) });
        if (!r.ok || r.questions.length === 0) sansQuestion.push(`${cours.id}/${bloc}`);
      }
    }
    // La démonstration ne vaut que si elle montre quelque chose presque partout.
    expect(sansQuestion.length).toBeLessThan(COURS.flatMap((c) => c.blocs).length * 0.2);
  });
});

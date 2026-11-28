/** Appel du serveur du Quiz IA depuis le site. Aucune clé ici : le serveur les garde. */

export interface QuestionIA {
  question: string;
  choix: string[];
  bonneReponse: number;
  citation: string;
}

export interface DemandeQuizIA {
  coursId: number;
  bloc: number;
  nombre: number;
  dejaPosees: string[];
}

export type ReponseQuizIA =
  | { ok: true; questions: QuestionIA[]; ecartees: number; titrePassage: string }
  | { ok: false; code: string; message: string; reessayerDansS?: number };

/** Adresse du serveur : même hébergeur par défaut, ou réglée au build (VITE_URL_QUIZ). */
export const URL_QUIZ: string = import.meta.env.VITE_URL_QUIZ || '/api/quiz';

export const DELAI_CLIENT_MS = 60_000;

const MESSAGES: Record<string, string> = {
  reseau: 'Impossible de joindre le serveur. Vérifiez la connexion internet.',
  delai: 'Le serveur met trop de temps à répondre. Réessayez.',
  indisponible: "Le Quiz IA n'est pas disponible pour le moment.",
};

function estQuestion(q: unknown): q is QuestionIA {
  if (typeof q !== 'object' || q === null) return false;
  const { question, choix, bonneReponse, citation } = q as Record<string, unknown>;
  return (
    typeof question === 'string' &&
    question.trim() !== '' &&
    Array.isArray(choix) &&
    choix.length === 4 &&
    choix.every((c) => typeof c === 'string' && c.trim() !== '') &&
    Number.isInteger(bonneReponse) &&
    (bonneReponse as number) >= 0 &&
    (bonneReponse as number) <= 3 &&
    typeof citation === 'string' &&
    citation.trim() !== ''
  );
}

export async function demanderQuizIA(
  demande: DemandeQuizIA,
  options: { signal?: AbortSignal; fetch?: typeof fetch; url?: string } = {},
): Promise<ReponseQuizIA> {
  const f = options.fetch ?? fetch;
  const controleur = new AbortController();
  let delaiDepasse = false;
  const minuteur = setTimeout(() => {
    delaiDepasse = true;
    controleur.abort();
  }, DELAI_CLIENT_MS);
  const relayer = () => controleur.abort();
  options.signal?.addEventListener('abort', relayer, { once: true });

  try {
    let reponse: Response;
    try {
      reponse = await f(options.url ?? URL_QUIZ, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(demande),
        signal: controleur.signal,
      });
    } catch {
      if (options.signal?.aborted) return { ok: false, code: 'annule', message: 'Génération annulée.' };
      if (delaiDepasse) return { ok: false, code: 'delai', message: MESSAGES.delai };
      return { ok: false, code: 'reseau', message: MESSAGES.reseau };
    }

    let corps: Record<string, unknown>;
    try {
      corps = (await reponse.json()) as Record<string, unknown>;
      if (typeof corps !== 'object' || corps === null) throw new Error();
    } catch {
      // Par exemple une page d'erreur HTML : le site est servi sans le serveur.
      return { ok: false, code: 'indisponible', message: MESSAGES.indisponible };
    }

    if (!reponse.ok) {
      const secondes = typeof corps.reessayerDansS === 'number' ? corps.reessayerDansS : undefined;
      return {
        ok: false,
        code: typeof corps.erreur === 'string' ? corps.erreur : 'indisponible',
        message: typeof corps.message === 'string' ? corps.message : MESSAGES.indisponible,
        reessayerDansS: secondes,
      };
    }

    const brutes = Array.isArray(corps.questions) ? corps.questions : [];
    const questions = brutes.filter(estQuestion);
    const rejetees = Array.isArray(corps.rejetees) ? corps.rejetees.length : 0;
    const passage = corps.passage as { titre?: unknown } | undefined;
    return {
      ok: true,
      questions,
      ecartees: rejetees + (brutes.length - questions.length),
      titrePassage: typeof passage?.titre === 'string' ? passage.titre : '',
    };
  } finally {
    clearTimeout(minuteur);
    options.signal?.removeEventListener('abort', relayer);
  }
}

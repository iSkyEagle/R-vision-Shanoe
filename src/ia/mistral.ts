import { appelerJson, DELAI_APPEL_MS, ErreurFournisseur, type Fetch, type Fournisseur } from './fournisseur.js';

export const URL_MISTRAL = 'https://api.mistral.ai/v1/chat/completions';
export const MODELE_MISTRAL = 'mistral-small-latest';

interface ReponseMistral {
  model?: string;
  choices?: { message?: { content?: unknown }; finish_reason?: string }[];
  usage?: { completion_tokens?: unknown };
}

/** Contenu d'un message Mistral : une chaîne, ou une liste de morceaux de texte. */
function texteDuMessage(contenu: unknown): string | null {
  if (typeof contenu === 'string') return contenu;
  if (Array.isArray(contenu)) {
    const morceaux = contenu.map((m) => (m && typeof m === 'object' && typeof (m as { text?: unknown }).text === 'string' ? (m as { text: string }).text : ''));
    return morceaux.join('');
  }
  return null;
}

/** Fournisseur Mistral (API « chat completions », mode JSON). */
export function creerMistral(options: { cle: string; modele?: string; fetch?: Fetch; delaiMs?: number }): Fournisseur {
  const modele = options.modele || MODELE_MISTRAL;
  const f = options.fetch ?? fetch;
  return {
    nom: 'mistral',
    modele,
    async generer(requete) {
      const { corps } = await appelerJson(
        'mistral',
        f,
        URL_MISTRAL,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${options.cle}` },
          body: JSON.stringify({
            model: modele,
            messages: [
              { role: 'system', content: requete.systeme },
              { role: 'user', content: requete.consigne },
            ],
            temperature: requete.temperature,
            max_tokens: requete.maxJetons,
            response_format: { type: 'json_object' },
          }),
        },
        { delaiMs: options.delaiMs ?? DELAI_APPEL_MS, signal: requete.signal, secrets: [options.cle] },
      );
      const reponse = corps as ReponseMistral;
      const texte = texteDuMessage(reponse?.choices?.[0]?.message?.content);
      if (!texte || !texte.trim()) throw new ErreurFournisseur('reponse_invalide', 'mistral', 'mistral : réponse sans texte');
      const fin = reponse.choices?.[0]?.finish_reason;
      const sortie = reponse.usage?.completion_tokens;
      return {
        texte,
        modele: typeof reponse.model === 'string' ? reponse.model : modele,
        fin,
        tronquee: fin === 'length',
        jetonsSortie: typeof sortie === 'number' ? sortie : undefined,
      };
    },
  };
}

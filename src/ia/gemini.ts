import { appelerJson, DELAI_APPEL_MS, ErreurFournisseur, type Fetch, type Fournisseur } from './fournisseur.js';

// Modèle léger inscrit à l'offre gratuite de l'API Gemini (page des tarifs, novembre 2026).
export const MODELE_GEMINI = 'gemini-3.1-flash-lite';
export const urlGemini = (modele: string) => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modele)}:generateContent`;

interface ReponseGemini {
  modelVersion?: string;
  usageMetadata?: { candidatesTokenCount?: unknown; thoughtsTokenCount?: unknown };
  candidates?: { content?: { parts?: { text?: unknown; thought?: unknown }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}

/** Attente conseillée dans une erreur 429 de Google (RetryInfo, « 30s » par exemple). */
export function attenteGemini(corps: unknown): number | undefined {
  const details = (corps as { error?: { details?: { retryDelay?: unknown }[] } })?.error?.details;
  if (!Array.isArray(details)) return undefined;
  for (const d of details) {
    const m = typeof d?.retryDelay === 'string' ? /^(\d+(?:\.\d+)?)s$/.exec(d.retryDelay) : null;
    if (m) return Math.round(Number(m[1]) * 1000);
  }
  return undefined;
}

/** Fournisseur Gemini (API « generateContent », réponse en JSON). */
export function creerGemini(options: { cle: string; modele?: string; fetch?: Fetch; delaiMs?: number }): Fournisseur {
  const modele = options.modele || MODELE_GEMINI;
  const f = options.fetch ?? fetch;
  return {
    nom: 'gemini',
    modele,
    async generer(requete) {
      const { corps } = await appelerJson(
        'gemini',
        f,
        urlGemini(modele),
        {
          method: 'POST',
          // La clé passe dans un en-tête, jamais dans l'adresse (qui finit souvent dans les journaux).
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': options.cle },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: requete.systeme }] },
            contents: [{ role: 'user', parts: [{ text: requete.consigne }] }],
            generationConfig: {
              temperature: requete.temperature,
              maxOutputTokens: requete.maxJetons,
              responseMimeType: 'application/json',
            },
          }),
        },
        { delaiMs: options.delaiMs ?? DELAI_APPEL_MS, signal: requete.signal, attenteDansErreur: attenteGemini, secrets: [options.cle] },
      );
      const reponse = corps as ReponseGemini;
      if (reponse?.promptFeedback?.blockReason) {
        throw new ErreurFournisseur('reponse_invalide', 'gemini', `gemini : consigne bloquée (${reponse.promptFeedback.blockReason})`);
      }
      const parts = reponse?.candidates?.[0]?.content?.parts ?? [];
      // Les « pensées » éventuelles du modèle ne font pas partie de la réponse.
      const texte = parts.filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text as string).join('');
      if (!texte.trim()) {
        const raison = reponse?.candidates?.[0]?.finishReason;
        throw new ErreurFournisseur('reponse_invalide', 'gemini', `gemini : réponse sans texte${raison ? ` (${raison})` : ''}`);
      }
      const fin = reponse.candidates?.[0]?.finishReason;
      const nombre = (v: unknown) => (typeof v === 'number' ? v : undefined);
      return {
        texte,
        modele: typeof reponse.modelVersion === 'string' ? reponse.modelVersion : modele,
        fin,
        tronquee: fin === 'MAX_TOKENS',
        jetonsSortie: nombre(reponse.usageMetadata?.candidatesTokenCount),
        jetonsReflexion: nombre(reponse.usageMetadata?.thoughtsTokenCount),
      };
    },
  };
}

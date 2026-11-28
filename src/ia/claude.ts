import { appelerJson, DELAI_APPEL_MS, ErreurFournisseur, type Fetch, type Fournisseur } from './fournisseur.js';

export const URL_CLAUDE = 'https://api.anthropic.com/v1/messages';
export const MODELE_CLAUDE = 'claude-haiku-5-5';
export const VERSION_API_ANTHROPIC = '2023-06-01';

interface ReponseClaude {
  model?: string;
  content?: { type?: string; text?: unknown }[];
  stop_reason?: string;
  usage?: { output_tokens?: unknown };
}

/**
 * Fournisseur Claude (API Messages d'Anthropic). Pas de mode JSON imposé ici : la consigne
 * demande un objet JSON, et le garde-fou sait l'extraire d'un bloc de code ou d'un texte.
 * Les erreurs usuelles sont classées comme les autres : 401 clé invalide, 400 crédits épuisés
 * (refus), 429 limite, 529 service surchargé (indisponible).
 */
export function creerClaude(options: { cle: string; modele?: string; fetch?: Fetch; delaiMs?: number }): Fournisseur {
  const modele = options.modele || MODELE_CLAUDE;
  const f = options.fetch ?? fetch;
  return {
    nom: 'claude',
    modele,
    async generer(requete) {
      const { corps } = await appelerJson(
        'claude',
        f,
        URL_CLAUDE,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': options.cle, 'anthropic-version': VERSION_API_ANTHROPIC },
          body: JSON.stringify({
            model: modele,
            max_tokens: requete.maxJetons,
            temperature: requete.temperature,
            system: requete.systeme,
            messages: [{ role: 'user', content: requete.consigne }],
          }),
        },
        { delaiMs: options.delaiMs ?? DELAI_APPEL_MS, signal: requete.signal, secrets: [options.cle] },
      );
      const reponse = corps as ReponseClaude;
      const texte = (reponse?.content ?? [])
        .filter((bloc) => bloc?.type === 'text' && typeof bloc.text === 'string')
        .map((bloc) => bloc.text as string)
        .join('');
      if (!texte.trim()) {
        throw new ErreurFournisseur('reponse_invalide', 'claude', `claude : réponse sans texte${reponse?.stop_reason ? ` (${reponse.stop_reason})` : ''}`);
      }
      const sortie = reponse.usage?.output_tokens;
      return {
        texte,
        modele: typeof reponse.model === 'string' ? reponse.model : modele,
        fin: reponse.stop_reason,
        tronquee: reponse.stop_reason === 'max_tokens',
        jetonsSortie: typeof sortie === 'number' ? sortie : undefined,
      };
    },
  };
}

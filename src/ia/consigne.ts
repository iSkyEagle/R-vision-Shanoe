/**
 * Consigne envoyée au modèle, reprise mot pour mot du banc d'évaluation
 * (dépôt portfolio, banc/generer.py) : les mesures du banc valent pour elle.
 */

export const CONSIGNE_SYSTEME =
  'Tu rédiges des questions à choix multiples pour aider un étudiant à réviser un cours. ' +
  "Tu t'appuies uniquement sur le passage fourni. Tu n'ajoutes aucune connaissance extérieure.";

const CONSIGNE = `Voici un passage de cours.

<passage>
{passage}
</passage>

Rédige exactement {n} questions à choix multiples sur ce passage, en français.
Pour chaque question :
- "question" : l'énoncé de la question ;
- "choix" : quatre propositions, dont une seule est juste d'après le passage ;
- "bonne_reponse" : la position de la proposition juste, de 0 à 3 ;
- "citation" : la phrase du passage, recopiée mot pour mot, qui justifie la bonne réponse.

Réponds uniquement avec un objet JSON de la forme {"questions": [...]}.`;

/** Au plus autant d'énoncés déjà posés rappelés au modèle, pour borner la taille de la consigne. */
export const MAX_RAPPELS = 10;

/**
 * Consigne pour un passage. Sans questions déjà posées, elle est identique à celle du banc.
 * Avec, une phrase s'ajoute à la fin pour éviter de reposer les mêmes questions
 * (le garde-fou rejette de toute façon les doublons).
 */
export function construireConsigne(passage: string, n: number, dejaPosees: string[] = []): string {
  // {n} d'abord, puis le passage par une fonction : un « {n} » ou un « $& » du cours reste tel quel.
  const consigne = CONSIGNE.replace('{n}', String(n)).replace('{passage}', () => passage);
  const rappels = dejaPosees.slice(-MAX_RAPPELS);
  if (rappels.length === 0) return consigne;
  return `${consigne}\n\nNe reprends pas ces questions déjà posées :\n${rappels.map((q) => `- ${q}`).join('\n')}`;
}

/**
 * Réglages de génération. Le banc fixe la température à 0 pour comparer les modèles ;
 * ici, une température plus haute donne des questions différentes à chaque demande.
 * maxJetons est un plafond, pas une dépense : chez Gemini, la « réflexion » du modèle
 * est décomptée de cette même limite, et 1 500 jetons coupaient la réponse de Gemini 3.5 Flash.
 */
export const REGLAGES = { temperature: 0.7, maxJetons: 8192 };

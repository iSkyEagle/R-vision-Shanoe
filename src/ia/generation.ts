import { controlerReponse, questionsAcceptees, raisonsDuRejet } from '../garde-fou/controles.js';
import { CONSIGNE_SYSTEME, construireConsigne, REGLAGES } from './consigne.js';
import { ErreurFournisseur, type Fournisseur, type TypeErreur } from './fournisseur.js';

export interface DemandeQuiz {
  /** Texte brut du passage : la seule source autorisée pour les questions. */
  passage: string;
  nombre: number;
  /** Énoncés déjà proposés à l'utilisatrice pour ce passage. */
  dejaPosees?: string[];
}

export interface QuestionAcceptee {
  question: string;
  choix: string[];
  bonneReponse: number;
  citation: string;
}

export interface QuestionRejetee {
  question: string;
  choix: string[];
  citation: string;
  raisons: string[];
}

export type IssueTentative = 'reussite' | TypeErreur | 'reponse_illisible';

export interface Tentative {
  fournisseur: string;
  modele: string;
  issue: IssueTentative;
  dureeMs: number;
  detail?: string;
  /** Jetons produits, quand le fournisseur les indique : pour suivre la consommation. */
  jetonsSortie?: number;
  jetonsReflexion?: number;
}

export type CodeEchec = 'limite' | 'refus' | 'indisponible' | 'reponse_illisible';

export type ResultatQuiz =
  | {
      ok: true;
      fournisseur: string;
      modele: string;
      acceptees: QuestionAcceptee[];
      rejetees: QuestionRejetee[];
      tentatives: Tentative[];
    }
  | { ok: false; erreur: CodeEchec; reessayerDansMs?: number; tentatives: Tentative[] };

export interface OptionsGeneration {
  /** Fournisseur principal d'abord, puis secours éventuels. */
  fournisseurs: Fournisseur[];
  /** Au-delà de cette attente conseillée, on bascule vers le secours au lieu d'attendre. */
  attenteMaxMs?: number;
  /** Temps total accordé à la demande, nouvels essais et bascule compris : aucun appel ne le dépasse. */
  budgetMs?: number;
  attendre?: (ms: number) => Promise<void>;
  maintenant?: () => number;
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Temps total accordé à une demande. Les modèles gratuits peuvent mettre une vingtaine de
 * secondes à répondre (Gemini, premier essai réel : 19,9 s) ; le site attend 60 s au plus.
 */
export const BUDGET_MS = 55_000;

/** Code d'échec global, à partir des tentatives qui ont toutes échoué. */
function codeEchec(tentatives: Tentative[]): CodeEchec {
  const issues = tentatives.map((t) => t.issue);
  if (issues.length > 0 && issues.every((i) => i === 'limite')) return 'limite';
  if (issues.length > 0 && issues.every((i) => i === 'refus')) return 'refus';
  if (issues.length > 0 && issues.every((i) => i === 'reponse_illisible' || i === 'reponse_invalide')) return 'reponse_illisible';
  return 'indisponible';
}

/**
 * Demande des QCM aux fournisseurs, dans l'ordre, et applique le garde-fou.
 *
 * Pour chaque fournisseur, au plus deux essais :
 * - trop de requêtes : nouvel essai après l'attente conseillée si elle est courte, sinon bascule ;
 * - panne, saturation, délai dépassé : bascule vers le secours ; le dernier de la liste a droit
 *   à un nouvel essai après une seconde ;
 * - JSON illisible : un nouvel essai après une seconde ;
 * - refus (clé invalide, offre suspendue) : bascule immédiate, un nouvel essai échouerait pareil.
 * Seules les questions qui passent tous les contrôles sont acceptées ; les autres sont
 * renvoyées avec la raison de leur rejet.
 */
export async function genererQuiz(demande: DemandeQuiz, options: OptionsGeneration): Promise<ResultatQuiz> {
  const attenteMaxMs = options.attenteMaxMs ?? 3_000;
  const attendre = options.attendre ?? pause;
  const maintenant = options.maintenant ?? Date.now;
  const fin = maintenant() + (options.budgetMs ?? BUDGET_MS);
  const tentatives: Tentative[] = [];
  const consigne = construireConsigne(demande.passage, demande.nombre, demande.dejaPosees);
  let attenteConseillee: number | undefined;

  for (const [rang, fournisseur] of options.fournisseurs.entries()) {
    const dernier = rang === options.fournisseurs.length - 1;
    for (let essai = 1; essai <= 2; essai++) {
      if (maintenant() >= fin) return { ok: false, erreur: codeEchec(tentatives), reessayerDansMs: attenteConseillee, tentatives };
      const debut = maintenant();
      const noter = (issue: IssueTentative, detail?: string, jetons: { jetonsSortie?: number; jetonsReflexion?: number } = {}) =>
        tentatives.push({ fournisseur: fournisseur.nom, modele: fournisseur.modele, issue, dureeMs: maintenant() - debut, detail, ...jetons });

      let attenteAvantNouvelEssai: number | null = null;
      // L'appel est interrompu quand le temps total accordé est écoulé.
      const arret = new AbortController();
      const minuteur = setTimeout(() => arret.abort(), Math.max(0, fin - maintenant()));
      try {
        const reponse = await fournisseur.generer({ systeme: CONSIGNE_SYSTEME, consigne, ...REGLAGES, signal: arret.signal });
        const controle = controlerReponse(reponse.texte, demande.passage, { attendues: demande.nombre, precedentes: demande.dejaPosees });
        const jetons = { jetonsSortie: reponse.jetonsSortie, jetonsReflexion: reponse.jetonsReflexion };
        if (controle.echec) {
          // Ni le texte ni la citation dans le journal : seulement de quoi comprendre l'échec.
          const precisions = [`${reponse.texte.length} caractères`, reponse.fin && `fin : ${reponse.fin}`].filter(Boolean).join(', ');
          noter('reponse_illisible', `${controle.echec} (${precisions})`, jetons);
          // Une réponse coupée par la limite de jetons le serait encore : on passe au suivant.
          attenteAvantNouvelEssai = reponse.tronquee ? null : 1_000;
        } else {
          noter('reussite', undefined, jetons);
          return {
            ok: true,
            fournisseur: fournisseur.nom,
            modele: reponse.modele,
            acceptees: questionsAcceptees(controle).map(({ question, choix, bonneReponse, citation }) => ({ question, choix, bonneReponse, citation })),
            rejetees: controle.questions
              .filter((q) => !q.tousControles)
              .map((q) => ({ question: q.question, choix: q.choix, citation: q.citation, raisons: raisonsDuRejet(q) })),
            tentatives,
          };
        }
      } catch (e) {
        const erreur = e instanceof ErreurFournisseur ? e : new ErreurFournisseur('indisponible', fournisseur.nom, `${fournisseur.nom} : erreur inattendue`);
        noter(erreur.type, erreur.message);
        if (erreur.type === 'limite') {
          const attente = erreur.reessayerApresMs ?? 1_000;
          attenteConseillee = attenteConseillee === undefined ? attente : Math.min(attenteConseillee, attente);
          attenteAvantNouvelEssai = attente <= attenteMaxMs ? attente : null;
        } else if (erreur.type !== 'refus' && dernier) {
          // Panne, saturation ou délai dépassé : un secours répond plus vite qu'un nouvel essai
          // sur le même modèle. Le dernier fournisseur de la liste, lui, a droit à un nouvel essai.
          attenteAvantNouvelEssai = 1_000;
        }
      } finally {
        clearTimeout(minuteur);
      }

      if (essai === 2 || attenteAvantNouvelEssai === null) break;
      if (maintenant() + attenteAvantNouvelEssai >= fin) break;
      await attendre(attenteAvantNouvelEssai);
    }
  }
  return { ok: false, erreur: codeEchec(tentatives), reessayerDansMs: attenteConseillee, tentatives };
}

/** Messages montrés à l'utilisatrice selon le code d'échec. Jamais d'écran vide. */
export const MESSAGES_ECHEC: Record<CodeEchec, string> = {
  limite: 'Le service de génération est très sollicité. Réessayez dans un moment.',
  refus: 'La génération de questions est momentanément indisponible.',
  indisponible: 'Le service de génération ne répond pas pour le moment.',
  reponse_illisible: "Le modèle n'a pas rendu de questions exploitables. Réessayez.",
};

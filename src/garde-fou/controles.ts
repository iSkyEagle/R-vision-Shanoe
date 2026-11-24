/**
 * Garde-fou des questions générées par un modèle de langage.
 *
 * Portage en TypeScript des contrôles automatiques du banc d'évaluation
 * (dépôt portfolio, banc/evaluer.py). Mêmes règles, mêmes seuils : une question
 * qui échoue à un seul contrôle n'est jamais montrée à l'utilisatrice.
 *
 * Ces contrôles repèrent les défauts de forme et les citations inventées.
 * Ils ne disent pas si une question est juste ou utile : c'est le rôle du
 * bouton « Cette question est fausse » et de la relecture humaine.
 *
 * Aucune dépendance au navigateur : le même code tourne côté serveur.
 */

export const LONGUEUR_MIN_CITATION = 20;
export const SEUIL_APPUI = 0.5;
export const SEUIL_DOUBLON = 0.7;

export type NomControle = 'format_valide' | 'citation_fidele' | 'reponse_appuyee' | 'sans_indice_longueur' | 'sans_doublon';

/** Libellés du banc : ce que vérifie chaque contrôle. */
export const CONTROLES: Record<NomControle, string> = {
  format_valide: 'Format valide (énoncé, quatre propositions distinctes, une bonne réponse)',
  citation_fidele: 'Citation présente mot pour mot dans le passage',
  reponse_appuyee: 'Bonne réponse retrouvée dans la citation',
  sans_indice_longueur: 'Bonne réponse pas nettement plus longue que les autres',
  sans_doublon: 'Question distincte des autres questions',
};

/** Raison affichée quand une question est rejetée par un contrôle. */
export const RAISONS_REJET: Record<NomControle, string> = {
  format_valide: 'Format invalide : il faut un énoncé, quatre propositions distinctes et une bonne réponse',
  citation_fidele: 'La citation ne figure pas mot pour mot dans le passage, ou elle est trop courte',
  reponse_appuyee: 'La bonne réponse ne se retrouve pas dans la citation',
  sans_indice_longueur: 'La bonne réponse se devine : elle est nettement plus longue que les autres',
  sans_doublon: 'La question est trop proche d’une question précédente',
};

/** Question telle que le modèle doit l'écrire (voir la consigne de banc/generer.py). */
export type QuestionModele = {
  question: string;
  choix: string[];
  bonne_reponse: number;
  citation: string;
};

/** Ce que le modèle a réellement écrit : rien n'est garanti. */
export type QuestionBrute = Record<string, unknown>;

export type Mesures = Record<NomControle, boolean>;

export interface QuestionControlee {
  question: string;
  choix: string[];
  /** null quand le format est invalide. */
  bonneReponse: number | null;
  citation: string;
  mesures: Mesures;
  tousControles: boolean;
}

const MOTS_VIDES = new Set([
  'les', 'des', 'une', 'est', 'que', 'qui', 'par', 'pour', 'dans', 'sur', 'avec', 'aux', 'ses', 'son',
  'sont', 'pas', 'plus', 'elle', 'ils', 'leur', 'leurs', 'cette', 'ces', 'tout', 'tous', 'entre', 'comme',
  'ainsi', 'afin', 'dont', 'aussi', 'être', 'fait', 'the', 'and',
]);

/** Longueur en caractères, comme len() en Python (un emoji compte pour un). */
function longueur(texte: string): number {
  return [...texte].length;
}

/** Retire aux deux bouts tous les caractères de la liste, comme str.strip(liste) en Python. */
function rogner(texte: string, caracteres: string): string {
  const chars = [...texte];
  let debut = 0;
  let fin = chars.length;
  while (debut < fin && caracteres.includes(chars[debut])) debut++;
  while (fin > debut && caracteres.includes(chars[fin - 1])) fin--;
  return chars.slice(debut, fin).join('');
}

/** Ramène un texte à une forme comparable : casse, apostrophes, guillemets et espaces unifiés. */
export function normaliser(texte: string): string {
  let t = texte.normalize('NFC').toLowerCase();
  t = t.replace(/’/g, "'").replace(/‘/g, "'").replace(/ /g, ' ').replace(/ /g, ' ');
  t = t.replace(/[«»“”"]/g, '');
  t = t.replace(/\s+/g, ' ');
  return rogner(t, ' .;:,!?');
}

// Nombres écrits en lettres, ramenés à des chiffres : un modèle peut répondre « 18 »
// quand le cours écrit « dix-huit ». Les formes composées passent avant les formes simples.
const NOMBRES: Record<string, string> = {
  'dix-sept': '17', 'dix-huit': '18', 'dix-neuf': '19',
  zéro: '0', deux: '2', trois: '3', quatre: '4', cinq: '5', six: '6', sept: '7',
  huit: '8', neuf: '9', dix: '10', onze: '11', douze: '12', treize: '13',
  quatorze: '14', quinze: '15', seize: '16', vingt: '20', trente: '30',
  quarante: '40', cinquante: '50', soixante: '60', cent: '100',
};
// [\p{L}\p{N}_] reproduit le \w de Python, qui reconnaît les lettres accentuées.
const MOTIF_NOMBRES = new RegExp(`(?<![\\p{L}\\p{N}_-])(${Object.keys(NOMBRES).join('|')})(?![\\p{L}\\p{N}_-])`, 'gu');

/** Mots porteurs de sens : au moins trois lettres, ou un nombre, hors mots vides. */
export function mots(texte: string): string[] {
  const t = normaliser(texte).replace(MOTIF_NOMBRES, (m) => NOMBRES[m]);
  const trouves = t.match(/[a-zàâäçéèêëîïôöùûüœ]+|\d+/g) ?? [];
  return trouves.filter((m) => (/^\d+$/.test(m) || longueur(m) >= 3) && !MOTS_VIDES.has(m));
}

function estObjet(v: unknown): v is QuestionBrute {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function lireJson(texte: string): { ok: true; valeur: unknown } | { ok: false } {
  try {
    return { ok: true, valeur: JSON.parse(texte) };
  } catch {
    return { ok: false };
  }
}

/** Lit la réponse brute d'un modèle. Renvoie les questions et, en cas d'échec, la raison. */
export function extraireQuestions(brut: string | null | undefined): { questions: QuestionBrute[]; raison: string | null } {
  if (!brut || !brut.trim()) return { questions: [], raison: 'réponse vide' };
  let candidat = brut.trim();
  const bloc = /```(?:json)?\s*([\s\S]+?)```/.exec(candidat);
  if (bloc) candidat = bloc[1].trim();
  let lu = lireJson(candidat);
  if (!lu.ok) {
    const debut = candidat.indexOf('{');
    const fin = candidat.lastIndexOf('}');
    if (debut === -1 || fin <= debut) return { questions: [], raison: 'JSON illisible' };
    lu = lireJson(candidat.slice(debut, fin + 1));
    if (!lu.ok) return { questions: [], raison: 'JSON illisible' };
  }
  let donnees = lu.valeur;
  if (estObjet(donnees)) donnees = donnees.questions;
  if (!Array.isArray(donnees)) return { questions: [], raison: 'pas de liste de questions' };
  return { questions: donnees.filter(estObjet), raison: null };
}

/**
 * Un énoncé, quatre propositions non vides et distinctes, une position entière de 0 à 3.
 * « 2.0 » vaut 2 : JSON.parse le lit ainsi, et le banc Python a été aligné sur cette lecture.
 */
export function formatValide(q: QuestionBrute): q is QuestionBrute & QuestionModele {
  const { question: enonce, choix, bonne_reponse: bonne } = q;
  if (typeof enonce !== 'string' || !enonce.trim()) return false;
  if (!Array.isArray(choix) || choix.length !== 4) return false;
  if (!choix.every((c) => typeof c === 'string' && c.trim())) return false;
  if (new Set(choix.map((c: string) => normaliser(c))).size !== 4) return false;
  return typeof bonne === 'number' && Number.isInteger(bonne) && bonne >= 0 && bonne <= 3;
}

export function citationFidele(q: QuestionBrute, passage: string): boolean {
  if (typeof q.citation !== 'string') return false;
  const citation = normaliser(q.citation);
  return longueur(citation) >= LONGUEUR_MIN_CITATION && normaliser(passage).includes(citation);
}

/**
 * La moitié au moins des mots de la bonne réponse se retrouvent dans la citation.
 * Deux mots sont rapprochés par leurs cinq premières lettres, pour tolérer
 * les accords (« critère » et « critères »). À n'appeler que sur un format valide.
 */
export function reponseAppuyee(q: QuestionModele): boolean {
  const bonne = mots(q.choix[q.bonne_reponse]);
  const citation = new Set(mots(typeof q.citation === 'string' ? q.citation : '').map((m) => [...m].slice(0, 5).join('')));
  if (bonne.length === 0 || citation.size === 0) return false;
  return bonne.filter((m) => citation.has([...m].slice(0, 5).join(''))).length / bonne.length >= SEUIL_APPUI;
}

/** Défaut classique de rédaction : la bonne réponse se devine parce qu'elle est la plus longue. */
export function sansIndiceLongueur(q: QuestionModele): boolean {
  const longueurs = q.choix.map((c) => longueur(c.trim()));
  const bonne = longueurs[q.bonne_reponse];
  const autres = longueurs.filter((_, i) => i !== q.bonne_reponse);
  const moyenne = autres.reduce((a, b) => a + b, 0) / autres.length;
  return bonne <= 1.5 * moyenne || bonne - moyenne < 15;
}

/** Indice de Jaccard entre les mots de deux énoncés. */
export function ressemblance(a: string, b: string): number {
  const ma = new Set(mots(a));
  const mb = new Set(mots(b));
  if (ma.size === 0 || mb.size === 0) return 0;
  const communs = [...ma].filter((m) => mb.has(m)).length;
  return communs / new Set([...ma, ...mb]).size;
}

/** Applique les quatre premiers contrôles à une question. Le contrôle des doublons se fait sur la série. */
export function controlerQuestion(q: QuestionBrute, passage: string): QuestionControlee {
  const valide = formatValide(q);
  const mesures: Mesures = {
    format_valide: valide,
    citation_fidele: citationFidele(q, passage),
    reponse_appuyee: valide && reponseAppuyee(q),
    sans_indice_longueur: valide && sansIndiceLongueur(q),
    sans_doublon: true,
  };
  return {
    question: typeof q.question === 'string' ? q.question : '',
    choix: Array.isArray(q.choix) ? q.choix.filter((c): c is string => typeof c === 'string') : [],
    bonneReponse: valide ? q.bonne_reponse : null,
    citation: typeof q.citation === 'string' ? q.citation : '',
    mesures,
    tousControles: false,
  };
}

/**
 * Marque les questions trop proches d'une question qui les précède dans la liste,
 * puis calcule le verdict final. precedentes : énoncés déjà proposés avant cette série.
 */
export function marquerDoublons(questions: QuestionControlee[], precedentes: string[] = []): QuestionControlee[] {
  return questions.map((q, i) => {
    const deja = [...precedentes, ...questions.slice(0, i).map((p) => p.question)];
    const sansDoublon = !deja.some((p) => ressemblance(q.question, p) >= SEUIL_DOUBLON);
    const mesures = { ...q.mesures, sans_doublon: sansDoublon };
    return { ...q, mesures, tousControles: Object.values(mesures).every(Boolean) };
  });
}

export interface ResultatControle {
  /** Toutes les questions lues, acceptées ou non, dans l'ordre du modèle. */
  questions: QuestionControlee[];
  /** Raison de l'échec quand la réponse entière est inutilisable (réponse vide, JSON illisible…). */
  echec: string | null;
}

/**
 * Contrôle une réponse brute du modèle pour un passage.
 * attendues : un modèle qui écrit plus de questions que demandé n'est jugé que sur les premières.
 */
export function controlerReponse(
  brut: string,
  passage: string,
  options: { attendues?: number; precedentes?: string[] } = {},
): ResultatControle {
  const { questions, raison } = extraireQuestions(brut);
  if (raison) return { questions: [], echec: raison };
  const retenues = options.attendues === undefined ? questions : questions.slice(0, options.attendues);
  return { questions: marquerDoublons(retenues.map((q) => controlerQuestion(q, passage)), options.precedentes), echec: null };
}

/** Questions qu'on peut montrer à l'utilisatrice. */
export function questionsAcceptees(r: ResultatControle): (QuestionControlee & { bonneReponse: number })[] {
  return r.questions.filter((q): q is QuestionControlee & { bonneReponse: number } => q.tousControles && q.bonneReponse !== null);
}

/** Raisons du rejet d'une question, dans l'ordre des contrôles. Vide si la question est acceptée. */
export function raisonsDuRejet(q: QuestionControlee): string[] {
  return (Object.keys(RAISONS_REJET) as NomControle[]).filter((nom) => !q.mesures[nom]).map((nom) => RAISONS_REJET[nom]);
}

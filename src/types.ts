/** Un passage de cours, affiché comme un bloc dépliable. */
export interface Bloc {
  titre: string;
  /** HTML écrit à la main ou converti depuis le Markdown du module. */
  html: string;
}

export interface Cours {
  id: number;
  titre: string;
  sousTitre: string;
  icone: string;
  blocs: Bloc[];
}

export interface Flashcard {
  id: number;
  coursId: number;
  recto: string;
  verso: string;
}

export interface Qcm {
  id: number;
  coursId: number;
  question: string;
  options: string[];
  /** Position de la bonne réponse dans options, à partir de 0. */
  reponse: number;
  explication: string;
}

/** Format des fichiers de module rédigés en Markdown (module 14 et suivants). */
export interface ModuleSource {
  id: string;
  title: string;
  description?: string;
  icon: string;
  cours: { id: string; partie: string; titre: string; contenu: string; aRetenir?: string }[];
  flashcards: { id: number; recto: string; verso: string }[];
  qcm: { id: number; question: string; options: string[]; reponse: number; explication: string }[];
}

export type Statut = 'upcoming' | 'inprogress' | 'completed';

/** Suivi d'une flashcard par l'algorithme SM-2. next est une date en millisecondes. */
export interface ProgresCarte {
  reps: number;
  ef: number;
  interval: number;
  next: number;
}

/**
 * Ce qui est gardé dans le navigateur, sous la clé « shanoe ».
 * Les noms anglais viennent de la première version : les garder permet de relire
 * la progression déjà enregistrée sur le téléphone.
 */
export interface Sauvegarde {
  statuses: Record<number, Statut>;
  fcProgress: Record<number, ProgresCarte>;
  qcmAnswers: Record<number, number>;
}

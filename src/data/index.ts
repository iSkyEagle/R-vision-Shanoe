import type { Cours, Flashcard, ModuleSource, Qcm } from '../types.js';
import { encadreARetenir, markdownVersHtml } from '../lib/markdown.js';
import { COURS_ANTICANCEREUX, FLASHCARDS_ANTICANCEREUX, QCM_ANTICANCEREUX } from './pharmacologie-anticancereuse.js';
import { MODULE_14 } from './module14.js';
import { COURS_MODULE_15, FLASHCARDS_MODULE_15, QCM_MODULE_15 } from './module15.js';

interface Integration {
  coursId: number;
  titre: string;
  sousTitre: string;
  /** Décalage ajouté aux numéros des flashcards et des QCM du module. */
  decalageFlashcards: number;
  decalageQcm: number;
}

/**
 * Transforme un module rédigé en Markdown en cours affichable.
 * Les numéros de flashcards et de QCM sont décalés pour rester uniques : la progression
 * déjà enregistrée dans le navigateur est rangée sous ces numéros, ils ne doivent pas changer.
 */
export function integrerModule(m: ModuleSource, i: Integration): { cours: Cours; flashcards: Flashcard[]; qcm: Qcm[] } {
  return {
    cours: {
      id: i.coursId,
      titre: i.titre,
      sousTitre: i.sousTitre,
      icone: m.icon,
      blocs: m.cours.map((b) => ({
        titre: b.titre,
        html: markdownVersHtml(b.contenu) + (b.aRetenir ? encadreARetenir(b.aRetenir) : ''),
      })),
    },
    flashcards: m.flashcards.map((f) => ({ id: i.decalageFlashcards + f.id, coursId: i.coursId, recto: f.recto, verso: f.verso })),
    qcm: m.qcm.map((q) => ({
      id: i.decalageQcm + q.id,
      coursId: i.coursId,
      question: q.question,
      options: q.options,
      reponse: q.reponse,
      explication: q.explication,
    })),
  };
}

const module14 = integrerModule(MODULE_14, {
  coursId: 6,
  titre: "L'Appareil Respiratoire",
  sousTitre: 'Module 14 — Anatomie, physiologie, pathologies et pharmacologie',
  decalageFlashcards: 60,
  decalageQcm: 45,
});

export const COURS: Cours[] = [...COURS_ANTICANCEREUX, module14.cours, ...COURS_MODULE_15];
export const FLASHCARDS: Flashcard[] = [...FLASHCARDS_ANTICANCEREUX, ...module14.flashcards, ...FLASHCARDS_MODULE_15];
export const QCMS: Qcm[] = [...QCM_ANTICANCEREUX, ...module14.qcm, ...QCM_MODULE_15];

// Parité avec le banc Python : sur les vraies réponses des modèles enregistrées par le banc
// (Mistral 7B et Qwen 2.5 7B), le garde-fou TypeScript doit rendre exactement les mêmes
// mesures que banc/evaluer.py, question par question.
// banc/attendu.json a été produit par evaluer.py ; voir banc/README.md pour le refaire.
import coursMd from './banc/cours.md?raw';
import attendu from './banc/attendu.json';
import casLimites from './banc/cas-limites.json';
import { controlerQuestion, controlerReponse, extraireQuestions, marquerDoublons, type QuestionControlee } from './controles';

interface Appel {
  passage_id: string;
  brut?: string;
  erreur?: string;
}
interface Sortie {
  modele: { nom: string };
  questions_par_passage?: number;
  appels: Appel[];
}

const fichiers = import.meta.glob<Sortie>('./banc/sorties/*.json', { eager: true, import: 'default' });
// Même ordre que le banc : fichiers triés par nom.
const sorties = Object.keys(fichiers)
  .sort()
  .map((chemin) => fichiers[chemin]);

/** Découpe du cours comme lire_cours() du banc : un passage commence par « ## identifiant · titre ». */
function passages(md: string): Map<string, string> {
  const resultat = new Map<string, string>();
  for (const bloc of md.split(/^## /m).slice(1)) {
    const saut = bloc.indexOf('\n');
    const entete = saut === -1 ? bloc : bloc.slice(0, saut);
    const corps = saut === -1 ? '' : bloc.slice(saut + 1);
    resultat.set(entete.split('·')[0].trim(), corps.trim());
  }
  return resultat;
}

function evaluerModele(sortie: Sortie, textes: Map<string, string>) {
  const attendues = sortie.questions_par_passage ?? 2;
  const echecs: { passage_id: string; raison: string }[] = [];
  const questions: (QuestionControlee & { passage_id: string })[] = [];
  for (const appel of sortie.appels) {
    const texte = textes.get(appel.passage_id);
    if (texte === undefined) continue;
    if (appel.erreur) {
      echecs.push({ passage_id: appel.passage_id, raison: appel.erreur });
      continue;
    }
    const { questions: brutes, raison } = extraireQuestions(appel.brut ?? '');
    if (raison) {
      echecs.push({ passage_id: appel.passage_id, raison });
      continue;
    }
    for (const q of brutes.slice(0, attendues)) questions.push({ ...controlerQuestion(q, texte), passage_id: appel.passage_id });
  }
  // Dans le banc, les doublons se cherchent parmi toutes les questions d'un même modèle.
  const marquees = marquerDoublons(questions).map((q, i) => ({ ...q, passage_id: questions[i].passage_id }));
  return { echecs, questions: marquees };
}

describe('parité avec le banc Python', () => {
  const textes = passages(coursMd);

  it('lit les six passages du cours du banc', () => {
    expect([...textes.keys()]).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
  });

  it('rend les mêmes mesures que evaluer.py pour chaque question', () => {
    const obtenu = sorties.flatMap((s) =>
      evaluerModele(s, textes).questions.map((q) => ({
        modele: s.modele.nom,
        passage_id: q.passage_id,
        question: q.question,
        bonne_reponse: q.bonneReponse,
        mesures: q.mesures,
        tous_controles: q.tousControles,
      })),
    );
    expect(obtenu).toEqual(attendu.questions);
  });

  it('retrouve les résultats publiés : Qwen 2.5 7B 10 sur 12, Mistral 7B 5 sur 12', () => {
    const resume = sorties.map((s) => {
      const r = evaluerModele(s, textes);
      return { nom: s.modele.nom, echecs: r.echecs, tous_controles: r.questions.filter((q) => q.tousControles).length, questions_obtenues: r.questions.length };
    });
    expect(resume).toEqual(attendu.modeles);
    expect(resume.map((m) => `${m.nom} ${m.tous_controles}/${m.questions_obtenues}`)).toEqual(['mistral:latest 5/12', 'qwen2.5:7b 10/12']);
  });
});

// Cas fabriqués exprès (apostrophes, espaces insécables, nombres en lettres, emoji,
// positions mal typées, JSON abîmé…), jugés d'abord par evaluer.py : banc/cas-limites.json.
describe('parité avec le banc Python sur des cas limites', () => {
  it.each(casLimites.cas.map((c) => [c.nom, c] as const))('%s', (_nom, c) => {
    const r = controlerReponse(c.brut, c.passage);
    expect(r.echec).toBe(c.echec);
    expect(r.questions.map((q) => q.mesures)).toEqual(c.questions);
  });
});

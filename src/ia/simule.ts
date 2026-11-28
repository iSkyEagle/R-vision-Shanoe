import { ErreurFournisseur, type Fournisseur, type ReponseModele, type RequeteModele } from './fournisseur.js';

/**
 * Ce que fait le fournisseur simulé à un appel : répondre un texte, répondre avec des précisions
 * (raison de fin, jetons), échouer, ou calculer sa réponse.
 */
export type EtapeSimulee =
  | string
  | Omit<ReponseModele, 'modele'>
  | ErreurFournisseur
  | ((requete: RequeteModele) => string | Promise<string>);

/**
 * Fournisseur simulé, pour les tests et les essais sans réseau ni clé.
 * Il joue les étapes dans l'ordre (la dernière se répète) et garde la trace des appels.
 */
export function creerFournisseurSimule(etapes: EtapeSimulee[], options: { nom?: string; modele?: string } = {}) {
  const appels: RequeteModele[] = [];
  const nom = options.nom ?? 'simule';
  const fournisseur: Fournisseur & { appels: RequeteModele[] } = {
    nom,
    modele: options.modele ?? 'modele-simule',
    appels,
    async generer(requete) {
      appels.push(requete);
      const etape = etapes[Math.min(appels.length - 1, etapes.length - 1)];
      if (etape === undefined) throw new ErreurFournisseur('indisponible', nom, `${nom} : aucune réponse prévue`);
      if (etape instanceof ErreurFournisseur) throw etape;
      if (typeof etape === 'object') return { ...etape, modele: fournisseur.modele };
      const texte = typeof etape === 'function' ? await etape(requete) : etape;
      return { texte, modele: fournisseur.modele };
    },
  };
  return fournisseur;
}

/**
 * Fournisseur de démonstration, pour le serveur local seulement (QUIZ_SIMULE=1 dans .env.local) :
 * il fabrique des questions à partir des phrases du passage, sans modèle ni clé, et en invente
 * une dont la citation n'est pas dans le cours, pour voir le garde-fou l'écarter.
 * La fonction Vercel ne l'utilise jamais.
 */
export function creerFournisseurDemo(): Fournisseur {
  return {
    nom: 'demo',
    modele: 'questions-fabriquees',
    async generer(requete) {
      const passage = /<passage>\n([\s\S]*?)\n<\/passage>/.exec(requete.consigne)?.[1] ?? '';
      const n = Number(/exactement (\d+) questions/.exec(requete.consigne)?.[1] ?? 3);
      const phrases = passage
        .split('\n')
        .flatMap((l) => l.split(/(?<=[.!?])\s+/))
        .map((p) => p.trim())
        .filter((p) => p.split(' ').length >= 6);
      const debut = (p: string) => p.split(' ').slice(0, 4).join(' ').replace(/[.,;:!?]$/, '');
      const questions = phrases.slice(0, Math.max(0, n - 1)).map((phrase, i) => {
        const autres = phrases.filter((_, j) => j !== i).map(debut);
        const leurres = [...autres, 'Aucune de ces propositions', 'Le cours ne le précise pas', 'Toutes les propositions'].slice(0, 3);
        const position = i % 4;
        const choix = [...leurres];
        choix.splice(position, 0, debut(phrase));
        return { question: `Quel début de phrase figure dans ce passage du cours ? (${i + 1})`, choix, bonne_reponse: position, citation: phrase };
      });
      questions.push({
        question: 'Question inventée par la démonstration ?',
        choix: ['Première idée', 'Deuxième idée', 'Troisième idée', 'Quatrième idée'],
        bonne_reponse: 0,
        citation: 'Cette phrase ne figure dans aucun cours de la plateforme.',
      });
      return { texte: JSON.stringify({ questions }), modele: 'questions-fabriquees' };
    },
  };
}

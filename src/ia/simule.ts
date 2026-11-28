import { ErreurFournisseur, type Fournisseur, type RequeteModele } from './fournisseur.js';

/** Ce que fait le fournisseur simulé à un appel : répondre un texte, échouer, ou calculer sa réponse. */
export type EtapeSimulee = string | ErreurFournisseur | ((requete: RequeteModele) => string | Promise<string>);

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
      const texte = typeof etape === 'function' ? await etape(requete) : etape;
      return { texte, modele: fournisseur.modele };
    },
  };
  return fournisseur;
}

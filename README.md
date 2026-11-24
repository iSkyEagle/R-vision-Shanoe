# Révision Shanoe

Application de révision de cours (pharmacologie, appareil respiratoire, système urinaire) :
lecture du cours par blocs, flashcards avec répétition espacée (SM-2) et QCM corrigés.
Elle s'utilise sur téléphone et garde la progression dans le navigateur.

## Lancer

```bash
npm install
npm run dev        # serveur de développement
npm test           # tests (Vitest et Testing Library)
npm run build      # vérification des types puis site statique dans dist/
```

Chaque envoi sur GitHub lance les types, les tests et le build. Sur la branche par défaut du dépôt,
le site construit est publié sur GitHub Pages (réglage du dépôt : Settings → Pages → Source : GitHub Actions).

## Organisation

- `src/data/` : le contenu des cours. `pharmacologie-anticancereuse.ts` et `module15.ts` sont en HTML,
  `module14.ts` est en Markdown simple, converti à l'affichage par `src/lib/markdown.ts`.
  `index.ts` assemble les cours et fixe les numéros des flashcards et des QCM.
- `src/lib/` : la logique sans interface (répétition espacée, avancement, sauvegarde, adresses).
- `src/components/` : la bibliothèque de cours et les onglets d'un cours.
- `src/garde-fou/` : les contrôles appliqués à chaque question générée par un modèle avant de la montrer
  (format, citation présente mot pour mot dans le cours, bonne réponse appuyée par la citation,
  pas d'indice de longueur, pas de doublon). Portage des contrôles du banc d'évaluation du portfolio,
  vérifié sur ses vraies sorties et sur 48 cas limites.
- `sources/module15_data.js` : une version plus complète du module 15, jamais branchée.
  L'application affiche la version de `src/data/module15.ts`.

## Ajouter un module

Écrire le module au format de `src/data/module14.ts`, puis l'ajouter dans `src/data/index.ts`
avec `integrerModule`, en choisissant des numéros de flashcards et de QCM qui ne chevauchent
pas les existants (les tests le vérifient).

## Progression

Elle est gardée dans le navigateur sous la clé `shanoe`, au même format que la première version :
statut de chaque cours, suivi de chaque flashcard et dernière réponse à chaque QCM.
Les numéros des cours, flashcards et QCM ne doivent donc pas changer.

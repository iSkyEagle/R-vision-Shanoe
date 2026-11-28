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
npm run verifier:serveur  # serveur compilé et chargé par Node, sans réseau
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

## Quiz IA : le serveur

Le navigateur n'appelle jamais un modèle directement et ne voit aucune clé. Il envoie à `/api/quiz`
un numéro de cours et de bloc ; le serveur retrouve le texte du passage, demande des QCM au modèle
avec la consigne du banc d'évaluation, applique le garde-fou et ne renvoie que les questions qui
passent tous les contrôles (les autres sont renvoyées à part, avec la raison du rejet).

- `src/ia/` : interface commune aux fournisseurs, clients Claude, Gemini et Mistral, fournisseur simulé pour
  les tests, consigne, génération avec nouvel essai et bascule vers le fournisseur de secours.
- `src/serveur/quiz.ts` : le serveur, au format standard Request → Response, indépendant de l'hébergeur.
- `api/quiz.ts` : la fonction Vercel, qui ne fait qu'appeler le serveur.

Le fournisseur et le modèle se choisissent par réglage, sans toucher au code : voir `.env.example`.
Si le premier refuse ou sature (limite de requêtes, offre suspendue, « high demand »), le serveur
réessaie ou passe au secours, qui peut être un autre fournisseur ou un autre modèle du même
fournisseur ; si tout échoue, il renvoie un message clair, jamais une réponse vide.

Réglage actuel : Claude Haiku 5.5 en principal (crédits API prépayés : de l'ordre de 0,50 $ pour
1 000 générations), puis Gemini 3.1 Flash-Lite et Gemini 3.5 Flash, gratuits, en secours. Depuis
novembre 2026, l'offre gratuite de Mistral n'inclut plus l'API ; Mistral reste disponible par
simple réglage, avec des crédits prépayés.

### Essayer en local avec une vraie clé

1. Copier `.env.example` en `.env.local` et y mettre la clé (`.env.local` n'est jamais envoyé sur GitHub).
2. `npm run dev` : le site et `/api/quiz` tournent sur l'ordinateur.
3. Dans un autre terminal PowerShell :

```powershell
Invoke-RestMethod http://localhost:5173/api/quiz
Invoke-RestMethod http://localhost:5173/api/quiz -Method Post -ContentType 'application/json' -Body '{"coursId": 6, "bloc": 0, "nombre": 3}'
```

La première commande indique les fournisseurs configurés, la seconde génère trois questions sur le
premier bloc du module 14. Dans le navigateur, l'onglet Quiz IA d'un cours fait la même chose :
http://localhost:5173/#/cours/6/quiz

Sans clé, `QUIZ_SIMULE=1` dans `.env.local` remplace le modèle par des questions fabriquées à partir
du passage (dont une inventée, que le garde-fou écarte) : de quoi voir l'écran fonctionner.
Ce réglage n'existe que pour le serveur local.

### L'écran du Quiz IA

L'utilisatrice choisit un passage et demande trois questions. Après chaque réponse, la phrase du
cours qui la justifie s'affiche. Une nouvelle série rappelle au serveur les questions déjà posées pour
éviter les redites. En cas d'échec (pas de réseau, service saturé, serveur absent), un message dit
quoi faire, et les flashcards et les QCM restent utilisables. Le site construit ne contient aucune clé
ni aucun appel direct à un modèle.

## Ajouter un module

Écrire le module au format de `src/data/module14.ts`, puis l'ajouter dans `src/data/index.ts`
avec `integrerModule`, en choisissant des numéros de flashcards et de QCM qui ne chevauchent
pas les existants (les tests le vérifient).

## Progression

Elle est gardée dans le navigateur sous la clé `shanoe`, au même format que la première version :
statut de chaque cours, suivi de chaque flashcard et dernière réponse à chaque QCM.
Les numéros des cours, flashcards et QCM ne doivent donc pas changer.

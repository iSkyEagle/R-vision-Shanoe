# Données du banc d'évaluation

Copie du cours et des réponses brutes du banc d'évaluation (dépôt `portfolio`, dossier `banc/`),
qui servent à vérifier que le garde-fou TypeScript juge exactement comme `banc/evaluer.py`.

- `cours.md`, `sorties/` : copiés tels quels depuis le banc.
- `attendu.json` : mesures de `evaluer.py` pour les 24 questions des sorties (Mistral 7B et Qwen 2.5 7B).
- `cas-limites.json` : 41 cas fabriqués exprès (apostrophes, espaces insécables, nombres en lettres,
  emoji, positions mal typées, JSON abîmé…) et le verdict de `evaluer.py` pour chacun.

Pour les refaire après un changement du banc, depuis ce dossier :

```
python calculer_attendu.py CHEMIN/portfolio/banc attendu.json
python cas_limites.py CHEMIN/portfolio/banc cas-limites.json
```

Écart connu : un modèle qui écrirait la position de la bonne réponse sous la forme `2.0`
est refusé par Python et accepté ici, car `JSON.parse` lit `2.0` comme l'entier 2.

# Calcule, avec le banc Python, les mesures attendues pour chaque question des sorties du banc.
import json, pathlib, sys
banc = pathlib.Path(sys.argv[1]); sortie = pathlib.Path(sys.argv[2])
sys.path.insert(0, str(banc))
import evaluer
r = evaluer.construire(banc)
attendu = {
    "source": "banc/evaluer.py du dépôt portfolio, appliqué à banc/sorties et banc/cours.md",
    "modeles": [{"nom": m["nom"], "echecs": m["echecs"], "tous_controles": m["tous_controles"], "questions_obtenues": m["questions_obtenues"]} for m in r["modeles"]],
    "questions": [{"modele": q["modele"], "passage_id": q["passage_id"], "question": q["question"], "bonne_reponse": q["bonne_reponse"], "mesures": q["mesures"], "tous_controles": q["tous_controles"]} for q in r["questions"]],
}
sortie.write_text(json.dumps(attendu, ensure_ascii=False, indent=1), encoding="utf-8")
for m in attendu["modeles"]: print(m["nom"], m["tous_controles"], "/", m["questions_obtenues"], "échecs", m["echecs"])

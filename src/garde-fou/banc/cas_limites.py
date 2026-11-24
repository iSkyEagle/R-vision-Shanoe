# Fabrique des cas limites et les fait juger par le banc Python ; la version TypeScript doit rendre les mêmes verdicts.
import json, pathlib, sys
banc = pathlib.Path(sys.argv[1]); sortie = pathlib.Path(sys.argv[2])
sys.path.insert(0, str(banc))
import evaluer
from generer import lire_cours

passages = {p["id"]: p["texte"] for p in lire_cours(banc / "cours.md")["passages"]}
P1 = passages["p1"]; P2 = passages["p2"]
EMOJI = "⚠️ Le Bactrim® n’est PAS « anodin » : 1 prise/jour 💡 dix-sept jours au total."

def q(**r):
    base = {"question": "Combien de critères principaux compte la grille ?", "choix": ["Six critères", "Huit critères", "Dix critères", "Douze critères"], "bonne_reponse": 1, "citation": "La grille compte huit critères principaux"}
    return {**base, **r}

def brut(*qs): return json.dumps({"questions": list(qs)}, ensure_ascii=False)

cas = [
    ("citation en majuscules", P1, brut(q(citation="LA GRILLE COMPTE HUIT CRITÈRES PRINCIPAUX"))),
    ("apostrophes typographiques dans la citation", P2, brut(q(citation="L’incitation indique à l’utilisateur ce qu’il peut faire", choix=["Ce qu'il peut faire", "Sa couleur", "Son âge", "Sa langue"], bonne_reponse=0))),
    ("espaces insécables et ponctuation finale", P1, brut(q(citation="la grille compte huit critères principaux ;!"))),
    ("guillemets autour de la citation", P1, brut(q(citation="« La grille compte huit critères principaux »"))),
    ("citation de 19 caractères", P1, brut(q(citation="La grille compte hu"))),
    ("citation de 20 caractères", P1, brut(q(citation="La grille compte hui"))),
    ("citation qui déborde du passage", P1, brut(q(citation="La grille compte huit critères principaux et neuf secondaires"))),
    ("nombre en lettres dans la réponse, en chiffres dans la citation", "Il y a 18 critères élémentaires dans la grille complète.", brut(q(choix=["huit", "seize", "dix-huit", "vingt"], bonne_reponse=2, citation="Il y a 18 critères élémentaires dans la grille"))),
    ("dix-huit ne doit pas devenir 10-8", P1, brut(q(choix=["8", "10", "18", "20"], bonne_reponse=1, citation="pour un total de dix-huit critères élémentaires"))),
    ("mot composé avec un nombre", "Le sous-critère six-bis concerne la lisibilité des écrans.", brut(q(choix=["six", "sept", "huit", "neuf"], bonne_reponse=0, citation="Le sous-critère six-bis concerne la lisibilité"))),
    ("accents et accords", P1, brut(q(choix=["Critère élémentaire", "Critères élémentaires réunis", "Sous-domaine", "Famille"], bonne_reponse=1, citation="pour un total de dix-huit critères élémentaires"))),
    ("mots vides seulement dans la réponse", P1, brut(q(choix=["les des une", "par pour", "dans sur", "avec aux"], bonne_reponse=0, citation="La grille compte huit critères principaux"))),
    ("réponse nettement plus longue", P1, brut(q(choix=["Six", "Huit critères principaux répartis en plusieurs familles distinctes", "Dix", "Douze"]))),
    ("réponse plus longue mais de moins de 15 caractères", P1, brut(q(choix=["Six", "Huit grands", "Dix", "Douze"]))),
    ("emoji, symbole et insécable dans le passage", EMOJI, brut(q(question="Combien de jours ?", choix=["7 jours", "10 jours", "17 jours", "21 jours"], bonne_reponse=2, citation="1 prise/jour 💡 dix-sept jours au total"))),
    ("citation avec emoji juste au seuil", EMOJI, brut(q(question="Combien de prises ?", choix=["1 prise", "2 prises", "3 prises", "4 prises"], bonne_reponse=0, citation="💡 dix-sept jours au tot"))),
    ("position 4", P1, brut(q(bonne_reponse=4))),
    ("position négative", P1, brut(q(bonne_reponse=-1))),
    ("position en texte", P1, brut(q(bonne_reponse="1"))),
    ("position booléenne", P1, brut(q(bonne_reponse=True))),
    ("position nulle", P1, brut(q(bonne_reponse=None))),
    ("trois propositions", P1, brut(q(choix=["a", "b", "c"]))),
    ("cinq propositions", P1, brut(q(choix=["a", "b", "c", "d", "e"]))),
    ("proposition vide", P1, brut(q(choix=["Six", "  ", "Dix", "Douze"]))),
    ("proposition non textuelle", P1, brut(q(choix=["Six", 8, "Dix", "Douze"]))),
    ("propositions identiques à la casse et aux guillemets près", P1, brut(q(choix=["« Huit »", "huit", "Dix", "Douze"]))),
    ("énoncé vide", P1, brut(q(question="   "))),
    ("énoncé absent", P1, brut({k: v for k, v in q().items() if k != "question"})),
    ("citation absente", P1, brut({k: v for k, v in q().items() if k != "citation"})),
    ("citation nombre", P1, brut(q(citation=42, bonne_reponse=7))),
    ("doublon reformulé", P1, brut(q(), q(question="Combien de critères principaux la grille compte-t-elle ?"))),
    ("questions distinctes", P1, brut(q(), q(question="À quoi sert l'inspection ergonomique ?", choix=["À repérer tôt les défauts", "À vendre", "À coder", "À tester le réseau"], bonne_reponse=0, citation="en repérant tôt les défauts les plus courants"))),
    ("élément non objet dans la liste", P1, json.dumps({"questions": [q(), "texte", 3, None, [1]]}, ensure_ascii=False)),
    ("liste nue sans objet englobant", P1, json.dumps([q()], ensure_ascii=False)),
    ("bloc de code sans langage", P1, "```\n" + brut(q()) + "\n```"),
    ("texte avant et après le JSON", P1, "Bien sûr ! " + brut(q()) + " Bonne révision."),
    ("JSON tronqué", P1, brut(q())[:-5]),
    ("réponse vide", P1, "   \n "),
    ("objet sans questions", P1, '{"items": []}'),
    ("questions qui n'est pas une liste", P1, '{"questions": {"a": 1}}'),
    ("accolades dans le texte autour", P1, "Voici {un exemple} : " + brut(q())),
    ("position écrite 1.0", P1, brut(q()).replace('"bonne_reponse": 1', '"bonne_reponse": 1.0')),
    ("position écrite 1.5", P1, brut(q()).replace('"bonne_reponse": 1', '"bonne_reponse": 1.5')),
    ("position écrite 1e0", P1, brut(q()).replace('"bonne_reponse": 1', '"bonne_reponse": 1e0')),
    ("position NaN", P1, brut(q()).replace('"bonne_reponse": 1', '"bonne_reponse": NaN')),
    ("position Infinity", P1, brut(q()).replace('"bonne_reponse": 1', '"bonne_reponse": Infinity')),
    ("citation nombre dans une question valide", P1, brut(q(citation=42))),
    ("citation liste dans une question valide", P1, brut(q(citation=["La grille compte huit critères principaux"]))),
]

resultats = []
for nom, passage, b in cas:
    questions, raison = evaluer.extraire_questions(b)
    entree = {"nom": nom, "passage": passage, "brut": b, "echec": raison, "questions": []}
    if not raison:
        controlees = []
        for x in questions:
            valide = evaluer.format_valide(x)
            try:
                appui = valide and evaluer.reponse_appuyee(x)
            except Exception as e:
                appui = "plantage : " + type(e).__name__
            m = {"format_valide": valide, "citation_fidele": evaluer.citation_fidele(x, passage), "reponse_appuyee": appui, "sans_indice_longueur": valide and evaluer.sans_indice_longueur(x), "sans_doublon": True}
            controlees.append({"question": x.get("question") if isinstance(x.get("question"), str) else "", "mesures": m})
        for i, c in enumerate(controlees):
            if any(evaluer.ressemblance(c["question"], p["question"]) >= evaluer.SEUIL_DOUBLON for p in controlees[:i]):
                c["mesures"]["sans_doublon"] = False
        entree["questions"] = [c["mesures"] for c in controlees]
    resultats.append(entree)

plantages = [r["nom"] for r in resultats if any(isinstance(v, str) for m in r["questions"] for v in m.values())]
print(len(resultats), "cas ;", "plantages Python :", plantages or "aucun")
sortie.write_text(json.dumps({"source": "banc/evaluer.py appliqué à des cas fabriqués à la main", "cas": resultats}, ensure_ascii=False, indent=1), encoding="utf-8")

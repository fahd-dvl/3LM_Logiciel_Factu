"""
Outil : suggerer_categorie_depense
-----------------------------------
Appelle le backend NestJS (POST /depenses/suggerer-categorie) pour obtenir
une suggestion de catégorie basée sur l'historique du fournisseur, ou à
défaut sur un rapprochement par mots-clés.

Action LECTURE SEULE : ne crée ni ne modifie aucune dépense. C'est pour ça
que cet outil n'apparaît pas dans OUTILS_A_CONFIRMER (voir tools_schema.py).

Remarque : le fournisseur est résolu par nom côté backend (même pattern que
mettre_a_jour_email_client et relancer_client) — le LLM ne fournit que le
nom tel que donné par l'utilisateur, pas d'ID. L'authentification et
l'entreprise active sont gérées par call_backend_api (outils/backend_api.py).
"""

import logging

from .backend_api import call_backend_api

logger = logging.getLogger("outils.suggerer_categorie_depense")


def suggerer_categorie_depense(fournisseur: str, description: str = "") -> dict:
    logger.info(
        "suggerer_categorie_depense appelé avec fournisseur=%s description=%s",
        fournisseur,
        description,
    )

    result = call_backend_api(
        "POST",
        "/depenses/suggerer-categorie",
        json={"fournisseur": fournisseur, "description": description},
    )

    if not result["success"]:
        # Cas "fournisseur introuvable" : NestJS répond 404
        if result.get("status_code") == 404:
            return {
                "status": "introuvable",
                "message": f"Aucun fournisseur trouvé pour \"{fournisseur}\".",
                "données": None,
            }

        # Cas "plusieurs fournisseurs correspondent" : NestJS répond 409
        # avec {"message": ..., "candidats": [{"id":..., "nom":...}, ...]}
        if result.get("status_code") == 409:
            body = result.get("data") or {}
            return {
                "status": "ambigu",
                "message": body.get(
                    "message",
                    f"Plusieurs fournisseurs correspondent à \"{fournisseur}\".",
                ),
                "candidats": body.get("candidats", []),
            }

        return {
            "status": "erreur",
            "message": result["message"],
            "données": None,
        }

    data = result["data"] or {}
    return {
        "status": "succès" if data.get("categorie_id") else "aucune_suggestion",
        "categorie_id": data.get("categorie_id"),
        "categorie_nom": data.get("categorie_nom"),
        "source": data.get("source"),
        "confiance": data.get("confiance"),
    }
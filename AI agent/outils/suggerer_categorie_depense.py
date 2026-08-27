"""
Outil : suggerer_categorie_depense
-----------------------------------
Appelle le backend NestJS (POST /depenses/suggerer-categorie) pour obtenir
une suggestion de catégorie basée sur l'historique du fournisseur, ou à
défaut sur un rapprochement par mots-clés.

Action LECTURE SEULE : ne crée ni ne modifie aucune dépense. C'est pour ça
que cet outil n'apparaît pas dans OUTILS_A_CONFIRMER (voir tools_schema.py).

Remarque : l'authentification (token JWT) et l'entreprise active sont
gérées par le client HTTP partagé (outils/clients/auth_client.py), pas
passées explicitement par le LLM — ce dernier ne fournit que
fournisseur_id et description.
"""

from outils.clients.auth_client import auth_client
from error_handling import ToolExecutionError


def suggerer_categorie_depense(fournisseur_id: int, description: str = "") -> dict:
    try:
        reponse = auth_client.post(
            "/depenses/suggerer-categorie",
            json={"fournisseur_id": fournisseur_id, "description": description},
        )
    except Exception as e:
        raise ToolExecutionError(
            f"Impossible de contacter le backend pour suggérer une catégorie : {e}",
            nom_outil="suggerer_categorie_depense",
            details={"fournisseur_id": fournisseur_id},
        ) from e

    donnees = reponse.json() if hasattr(reponse, "json") else reponse

    return {
        "status": "succès" if donnees.get("categorie_id") else "aucune_suggestion",
        "categorie_id": donnees.get("categorie_id"),
        "categorie_nom": donnees.get("categorie_nom"),
        "source": donnees.get("source"),
        "confiance": donnees.get("confiance"),
    }
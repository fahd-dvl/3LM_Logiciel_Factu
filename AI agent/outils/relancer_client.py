"""
Outil : relancer_client
-------------------------
Action à impact réel (envoi effectif d'un email de relance) : DOIT
toujours passer par une confirmation utilisateur avant exécution (voir
OUTILS_A_CONFIRMER dans tools_schema.py et main.py).

Résout le client par nom côté backend (même pattern que creer_facture) :
c'est NestJS qui a accès à Prisma et gère la recherche floue et l'envoi
d'email ; l'agent ne fait que transmettre le nom tel que fourni par
l'utilisateur et relayer le statut métier retourné.
"""

import logging

from .backend_api import call_backend_api

logger = logging.getLogger("outils.relancer_client")


def relancer_client(client: str) -> dict:
    logger.info("relancer_client appelé avec client=%s", client)

    result = call_backend_api("POST", "/client/relance-chatbot", json={"client": client})

    if not result["success"]:
        return {
            "status": "erreur",
            "message": result["message"],
            "données": None,
        }

    data = result["data"] or {}
    return {
        "status": data.get("status", "erreur"),
        "message": data.get("message", "Réponse inattendue du backend."),
        "données": data,
    }
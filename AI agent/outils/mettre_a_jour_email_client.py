"""
Outil : mettre_a_jour_email_client
-------------------------------------
Action à impact réel (modification d'une donnée client) : DOIT toujours
passer par une confirmation utilisateur avant exécution (voir
OUTILS_A_CONFIRMER dans tools_schema.py et main.py).

Résout le client par nom côté backend (même pattern que relancer_client
et creer_facture) : c'est NestJS qui a accès à Prisma et gère la
recherche floue ; l'agent transmet le nom tel que fourni par
l'utilisateur et relaie le statut métier retourné (y compris le cas où
plusieurs clients correspondent, ou aucun).
"""

import logging

from .backend_api import call_backend_api

logger = logging.getLogger("outils.mettre_a_jour_email_client")


def mettre_a_jour_email_client(client: str, email: str) -> dict:
    logger.info(
        "mettre_a_jour_email_client appelé avec client=%s, email=%s",
        client, email,
    )

    result = call_backend_api(
        "POST",
        "/client/email-chatbot",
        json={"client": client, "email": email},
    )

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
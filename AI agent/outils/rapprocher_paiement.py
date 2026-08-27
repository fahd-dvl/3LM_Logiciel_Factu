"""
Outil : rapprocher_paiement
------------------------------
Enregistre un paiement rapproché sur une facture, via l'endpoint dédié
POST /paiements du Backend (CreatePaiementDto : facture_id, montant,
methode, reference?).

Action à impact réel (écrit en base, modèle Paiement) : c'est main.py qui
exige une confirmation explicite avant d'appeler cette fonction (voir
OUTILS_A_CONFIRMER dans tools_schema.py).

À utiliser uniquement après que l'utilisateur a choisi une proposition
retournée par rapprocher_paiement_auto (outils/banking.py) : facture_id et
montant doivent provenir de cette proposition, pas être redevinés.
"""

import logging

from .backend_api import call_backend_api

logger = logging.getLogger("outils.rapprocher_paiement")

# Valeurs exactes de l'enum Prisma MethodePaiement (schema.prisma).
METHODES_PAIEMENT_VALIDES = ("CB", "CHEQUE", "VIREMENT", "ESPECES")


def rapprocher_paiement(
    facture_id: int,
    montant: float,
    methode: str,
    reference: str | None = None,
) -> dict:
    logger.info(
        "rapprocher_paiement appelé avec facture_id=%s, montant=%s, "
        "methode=%s, reference=%s",
        facture_id, montant, methode, reference,
    )

    if methode not in METHODES_PAIEMENT_VALIDES:
        return {
            "status": "erreur",
            "message": (
                f"Méthode de paiement invalide : '{methode}'. "
                f"Valeurs acceptées : {', '.join(METHODES_PAIEMENT_VALIDES)}."
            ),
            "données": None,
        }

    payload = {
        "facture_id": facture_id,
        "montant": montant,
        "methode": methode,
    }
    if reference:
        payload["reference"] = reference

    result = call_backend_api("POST", "/paiements", json=payload)

    return {
        "status": "succès" if result["success"] else "erreur",
        "message": result["message"],
        "données": result["data"],
    }
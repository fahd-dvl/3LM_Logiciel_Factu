"""
Outil : creer_facture
----------------------
Appelle l'endpoint dédié /factures/chatbot du Backend via requests
(session authentifiée, cookies JWT gérés automatiquement).

Signature identique au stub d'origine (semaine 3) pour rester compatible
avec tools_schema.py et main.py sans rien changer côté agent.
"""

import logging
from datetime import datetime

from .backend_api import call_backend_api

logger = logging.getLogger("outils.creer_facture")


def _convertir_date_iso(date_facture: str) -> str | None:
    """
    tools_schema.py demande au LLM le format JJ/MM/AAAA, mais le backend
    (CreateFactureChatbotDto avec @IsDateString()) attend du ISO 8601
    (YYYY-MM-DD). On convertit ici pour ne pas avoir à toucher au prompt
    ni au schéma d'outil déjà calibrés pour le modèle.

    Retourne None si le format ne correspond à aucun des deux cas gérés,
    pour laisser l'appelant renvoyer une erreur explicite plutôt que
    d'envoyer une date invalide au backend.
    """
    for fmt in ("%d/%m/%Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(date_facture, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def _convertir_elements_backend(elements: list) -> list:
    """
    tools_schema.py (et le garde-fou _elements_suspects de main.py) utilisent
    les clés `type_element` et `prix_unitaire`, calibrées pour le modèle et
    pour rester cohérentes avec le nom du champ côté agent.

    Le backend NestJS (CreateFactureLigneDto, utilisé par creerViaChatbot)
    attend en réalité `type_ligne` et `prix_unitaire_ht` sur chaque ligne,
    et rejette toute clé en trop avec une 400 (whitelist activée sur le DTO).

    On traduit donc chaque élément ici, au même titre que la date, pour ne
    pas avoir à toucher au schéma d'outil ni au prompt système.
    """
    elements_convertis = []
    for e in elements:
        elements_convertis.append({
            "type_ligne": e.get("type_element"),
            "description": e.get("description"),
            "quantite": e.get("quantite"),
            "prix_unitaire_ht": e.get("prix_unitaire"),
        })
    return elements_convertis


def creer_facture(client: str, matricule_fiscal: str,
                   adresse_client: str, date_facture: str, elements: list) -> dict:
    logger.info(
        "creer_facture appelé avec client=%s, matricule_fiscal=%s, adresse_client=%s, "
        "date_facture=%s, elements=%s",
        client, matricule_fiscal, adresse_client, date_facture, elements,
    )

    date_iso = _convertir_date_iso(date_facture)
    if date_iso is None:
        return {
            "status": "erreur",
            "message": f"Format de date invalide : '{date_facture}' (attendu JJ/MM/AAAA).",
            "données": None,
        }

    elements_backend = _convertir_elements_backend(elements)

    result = call_backend_api(
        "POST",
        "/factures/chatbot",
        json={
            "client": client,
            "numero_tva": matricule_fiscal,
            "adresse_client": adresse_client,
            "date_facture": date_iso,
            "elements": elements_backend,
        },
    )

    return {
        "status": "succès" if result["success"] else "erreur",
        "message": result["message"],
        "données": result["data"],
    }
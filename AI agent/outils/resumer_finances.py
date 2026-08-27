"""
Outil : resumer_finances
---------------------------
Action de lecture seule (aucun impact réel) : ne nécessite PAS de
confirmation avant exécution.

Convertit la période en langage naturel donnée par l'utilisateur en une
plage de dates concrète, puis appelle le backend NestJS pour récupérer
les vrais chiffres (factures + dépenses) sur cette période. Ne retourne
jamais de valeurs inventées : toutes les données proviennent de
/dashboard/resume-financier.
"""

import calendar
import logging
from datetime import date

from .backend_api import call_backend_api

logger = logging.getLogger("outils.resumer_finances")


def _premier_jour_mois(annee: int, mois: int) -> date:
    return date(annee, mois, 1)


def _dernier_jour_mois(annee: int, mois: int) -> date:
    dernier_jour = calendar.monthrange(annee, mois)[1]
    return date(annee, mois, dernier_jour)


def _resoudre_periode(periode: str) -> tuple[str | None, str | None]:
    """
    Convertit une période exprimée en langage naturel en (date_debut,
    date_fin) au format ISO (YYYY-MM-DD). Retourne (None, None) si la
    période n'est pas reconnue -> le backend renverra alors les chiffres
    sur tout l'historique, sans filtrer.
    """
    aujourdhui = date.today()
    p = (periode or "").strip().lower()

    if p in ("", "ce mois-ci", "ce mois", "mois en cours", "actuel"):
        debut = _premier_jour_mois(aujourdhui.year, aujourdhui.month)
        fin = _dernier_jour_mois(aujourdhui.year, aujourdhui.month)
    elif p in ("le mois dernier", "mois dernier", "mois précédent"):
        mois = aujourdhui.month - 1 or 12
        annee = aujourdhui.year if aujourdhui.month > 1 else aujourdhui.year - 1
        debut = _premier_jour_mois(annee, mois)
        fin = _dernier_jour_mois(annee, mois)
    elif p in ("cette année", "cette annee", "année en cours", "annee en cours"):
        debut = date(aujourdhui.year, 1, 1)
        fin = date(aujourdhui.year, 12, 31)
    elif p in ("l'année dernière", "l'annee derniere", "année dernière", "annee derniere"):
        debut = date(aujourdhui.year - 1, 1, 1)
        fin = date(aujourdhui.year - 1, 12, 31)
    else:
        # Période non reconnue (ex. formulation inhabituelle) : pas de
        # filtre, on renvoie tout l'historique plutôt que de deviner des
        # dates arbitraires.
        return None, None

    return debut.isoformat(), fin.isoformat()


def resumer_finances(periode: str = "ce mois-ci") -> dict:
    date_debut, date_fin = _resoudre_periode(periode)

    logger.info(
        "resumer_finances appelé avec periode=%s -> date_debut=%s date_fin=%s",
        periode, date_debut, date_fin,
    )

    params = {}
    if date_debut:
        params["date_debut"] = date_debut
    if date_fin:
        params["date_fin"] = date_fin

    result = call_backend_api("GET", "/dashboard/resume-financier", params=params)

    if not result["success"]:
        return {
            "status": "erreur",
            "message": result["message"],
            "données": None,
        }

    return {
        "status": "succès",
        "periode_demandee": periode,
        "données": result["data"],
    }
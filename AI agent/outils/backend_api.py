import logging
import time

import requests

from .session_context import current_auth_client

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("backend_api")


def call_backend_api(
    method: str,
    endpoint: str,
    json: dict | None = None,
    params: dict | None = None,
    max_retries: int = 3,
    backoff_seconds: float = 1.0,
) -> dict:
    auth_client = current_auth_client.get()
    url = f"{auth_client.base_url}{endpoint}"  # voir modif ci-dessous sur AuthClient
    attempt = 0
    last_error = None

    while attempt < max_retries:
        attempt += 1
        logger.info(
            "Appel API [%s] %s (tentative %d/%d) - params=%s json=%s",
            method, url, attempt, max_retries, params, json,
        )
        try:
            response = auth_client.session.request(
                method, url, json=json, params=params, timeout=10
            )
        except requests.exceptions.RequestException as e:
            last_error = str(e)
            logger.warning("Erreur réseau lors de l'appel %s : %s", url, e)
            time.sleep(backoff_seconds * attempt)
            continue

        status = response.status_code
        logger.info("Réponse %s -> HTTP %d", url, status)

        if status in (200, 201):
            try:
                data = response.json() if response.content else None
            except ValueError:
                data = None
            return {"success": True, "message": "Requête réussie", "data": data, "status_code": status}

        if status == 400:
            detail = _extract_error_message(response)
            logger.error("Requête invalide (400) sur %s : %s", url, detail)
            return {"success": False, "message": f"Requête invalide : {detail}", "data": None, "status_code": 400}

        if status == 401:
            # Mode token (web) : pas de refresh possible côté Python — le
            # token vient de la session React de l'utilisateur. On échoue
            # proprement ; le prochain message renverra un token à jour
            # (voir mise à jour du token à chaque appel dans api.py).
            logger.warning("Non authentifié (401) sur %s", url)
            return {
                "success": False,
                "message": "Session expirée, veuillez vous reconnecter",
                "data": None,
                "status_code": 401,
            }

        if status == 500:
            last_error = _extract_error_message(response)
            logger.warning("Erreur serveur (500) sur %s : %s", url, last_error)
            time.sleep(backoff_seconds * attempt)
            continue

        # Codes non explicitement gérés ci-dessus (dont 404 "introuvable" et
        # 409 "ambigu", utilisés par ex. par suggerer_categorie_depense pour
        # la résolution de fournisseur par nom). On conserve le corps JSON
        # complet dans "data" (et pas seulement le message) pour que
        # l'appelant puisse exploiter des champs additionnels comme
        # "candidats" en cas de 409.
        detail = _extract_error_message(response)
        try:
            body = response.json() if response.content else None
        except ValueError:
            body = None
        logger.error("Code HTTP inattendu (%d) sur %s : %s", status, url, detail)
        return {
            "success": False,
            "message": f"Erreur inattendue (HTTP {status}) : {detail}",
            "data": body,
            "status_code": status,
        }

    logger.error("Échec après %d tentatives sur %s : %s", max_retries, url, last_error)
    return {"success": False, "message": f"Échec après {max_retries} tentatives : {last_error}", "data": None, "status_code": None}


def _extract_error_message(response: requests.Response) -> str:
    try:
        body = response.json()
        if isinstance(body, dict):
            return str(body.get("message", body))
        return str(body)
    except ValueError:
        return response.text or "réponse vide"
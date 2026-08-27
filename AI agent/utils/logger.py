"""
utils/logger.py
----------------
Logging structuré de l'agent : chaque événement (appel d'outil, erreur,
clarification, blocage garde-fou...) est écrit à la fois :

  - sur la CONSOLE, dans un format lisible par un humain (pour le dev qui
    fait tourner l'agent en direct),
  - dans un FICHIER, en JSON Lines (une ligne JSON par événement), pour
    permettre plus tard des analyses (grep, jq, import dans un outil de
    log, etc.).

Chaque entrée contient systématiquement :
    timestamp   (UTC, ISO 8601)
    event       (ex: "tool_call_executed", "error", "clarification")
    user_id     (celui de la session authentifiée, ou None)
    level       (info / warning / error)
    tool        (nom de l'outil concerné, si applicable)
    details     (dict libre : arguments, message d'erreur, statut, etc.)

Usage :

    from utils.logger import log_event

    log_event(
        event="tool_call_executed",
        user_id=auth_client.user_id,
        tool="creer_facture",
        details={"arguments": arguments, "status": resultat.get("status")},
    )

Pour éviter de répéter user_id partout, main.py peut aussi utiliser
`get_logger_for_session(user_id)` qui retourne une fonction log_event déjà
pré-remplie avec ce user_id (voir get_session_logger ci-dessous).
"""

import json
import logging
import os
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

LOG_DIR = os.getenv("AGENT_LOG_DIR", "logs")
LOG_FILE = os.path.join(LOG_DIR, "agent_events.jsonl")

MAX_BYTES = 5 * 1024 * 1024  # 5 Mo par fichier avant rotation
BACKUP_COUNT = 5             # nombre de fichiers de rotation conservés

NIVEAUX_VALIDES = {"debug", "info", "warning", "error", "critical"}


class _JsonLineFormatter(logging.Formatter):
    """Formatte chaque enregistrement en une seule ligne JSON.

    Le dict structuré est passé via `extra={"payload": {...}}` au moment du
    log ; ce formatter se contente de le sérialiser (avec un fallback sur
    str() pour tout objet non JSON-sérialisable, pour ne jamais faire
    planter le logging lui-même)."""

    def format(self, record: logging.LogRecord) -> str:
        payload = getattr(record, "payload", None)
        if payload is None:
            payload = {"message": record.getMessage()}
        try:
            return json.dumps(payload, ensure_ascii=False, default=str)
        except (TypeError, ValueError):
            return json.dumps({**payload, "details": str(payload.get("details"))}, ensure_ascii=False)


class _HumanConsoleFormatter(logging.Formatter):
    """Format lisible pour la console : une ligne courte et parlante."""

    def format(self, record: logging.LogRecord) -> str:
        payload = getattr(record, "payload", {})
        ts = payload.get("timestamp", "")
        event = payload.get("event", record.getMessage())
        user_id = payload.get("user_id")
        tool = payload.get("tool")

        prefixe = {
            "debug": "🔎",
            "info": "ℹ️ ",
            "warning": "⚠️ ",
            "error": "❌",
            "critical": "🔥",
        }.get(record.levelname.lower(), "•")

        morceaux = [f"{prefixe} [{ts}] {event}"]
        if user_id is not None:
            morceaux.append(f"user={user_id}")
        if tool:
            morceaux.append(f"tool={tool}")
        details = payload.get("details")
        if details:
            morceaux.append(f"details={details}")

        return " | ".join(morceaux)


def _build_logger() -> logging.Logger:
    logger = logging.getLogger("agent")
    logger.setLevel(logging.DEBUG)
    logger.propagate = False  # évite les doublons si le root logger est aussi configuré

    if logger.handlers:
        # déjà configuré (ex. import multiple) : on ne ré-ajoute pas les handlers
        return logger

    os.makedirs(LOG_DIR, exist_ok=True)

    file_handler = RotatingFileHandler(
        LOG_FILE, maxBytes=MAX_BYTES, backupCount=BACKUP_COUNT, encoding="utf-8"
    )
    file_handler.setLevel(logging.DEBUG)
    file_handler.setFormatter(_JsonLineFormatter())

    console_handler = logging.StreamHandler()
    console_handler.setLevel(logging.INFO)
    console_handler.setFormatter(_HumanConsoleFormatter())

    logger.addHandler(file_handler)
    logger.addHandler(console_handler)

    return logger


_logger = _build_logger()


def log_event(event: str, user_id=None, tool: str = None, details=None, level: str = "info") -> None:
    """Écrit un événement structuré dans la console et dans le fichier de log.

    Args:
        event: nom court de l'événement, ex. "tool_call_executed",
            "tool_call_blocked", "clarification", "error", "auth_success".
        user_id: identifiant de l'utilisateur/session (peut être None si
            inconnu à ce stade, ex. avant authentification).
        tool: nom de l'outil concerné, si applicable.
        details: dict (ou toute donnée sérialisable) avec le contexte utile
            (arguments, message d'erreur, statut du résultat...).
        level: "debug" | "info" | "warning" | "error" | "critical".
    """
    level = level.lower()
    if level not in NIVEAUX_VALIDES:
        level = "info"

    payload = {
        "timestamp": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "event": event,
        "user_id": user_id,
        "tool": tool,
        "details": details,
    }

    log_fn = getattr(_logger, level)
    log_fn(event, extra={"payload": payload})


def get_session_logger(user_id):
    """Retourne une fonction log_event() pré-remplie avec ce user_id, pour
    éviter de le répéter à chaque appel dans main.py.

    Exemple :
        log = get_session_logger(auth_client.user_id)
        log("tool_call_executed", tool="creer_facture", details={...})
    """

    def _log(event: str, tool: str = None, details=None, level: str = "info") -> None:
        log_event(event=event, user_id=user_id, tool=tool, details=details, level=level)

    return _log
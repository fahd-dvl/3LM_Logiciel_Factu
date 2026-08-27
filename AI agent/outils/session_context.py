"""
session_context.py
-------------------
Context variable portant l'AuthClient de la session en cours. Chaque
requête FastAPI (donc chaque utilisateur/conversation) reçoit son propre
contexte isolé automatiquement par asyncio, y compris en cas d'appels
concurrents — pas besoin de passer auth_client en paramètre à travers
toute la chaîne d'appels (main.py -> outils/*.py -> backend_api.py).
"""

from contextvars import ContextVar
from outils.clients.auth_client import AuthClient

current_auth_client: ContextVar[AuthClient] = ContextVar("current_auth_client")
"""
config.py
-----------
Centralise toutes les variables de configuration du projet.
Aucune valeur sensible n'est écrite en dur : tout vient de .env
"""
import os
from dotenv import load_dotenv

load_dotenv()

# Clé API du LLM (Groq). Obligatoire, sinon l'agent ne peut pas démarrer.
GROQ_API_KEY = os.environ.get("GROQ_API_KEY")

# URL de base de l'API Backend (factures, dépenses, règles TVA...).
# En local avec le mock : http://127.0.0.1:8000
BACKEND_URL = os.environ.get("BACKEND_URL", "http://127.0.0.1:8000")

# Modèle Groq utilisé (voir llm_client.py pour le détail du choix).
MODELE_LLM = os.environ.get("MODELE_LLM", "openai/gpt-oss-20b")

# Température : contrôle la créativité du modèle. Basse (0.2-0.3) pour un
# agent métier fiable, qui ne doit pas "improviser".
TEMPERATURE = float(os.environ.get("TEMPERATURE", "0.2"))

# Nombre max de tokens générés par réponse.
MAX_TOKENS = int(os.environ.get("MAX_TOKENS", "1024"))
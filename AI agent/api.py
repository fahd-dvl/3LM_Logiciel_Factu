"""
api.py
------
Expose l'agent en HTTP pour le frontend React (via NestJS en relais).
Lancer avec : uvicorn api:app --reload --port 8000
"""

import json
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from prompts import SYSTEM_PROMPT, EXEMPLES_FEW_SHOT
from session import get_or_create_session, SESSIONS
from outils.session_context import current_auth_client
from main import traiter_message, executer_outil
from error_handling import ToolExecutionError
from utils.logger import log_event

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:8000", "http://localhost:3001"],  # adapte
    allow_methods=["*"],
    allow_headers=["*"],
)


class ChatRequest(BaseModel):
    session_id: str
    message: str
    token: str
    entreprise_id: int


class ConfirmRequest(BaseModel):
    session_id: str
    confirmed: bool
    token: str


class UploadCsvRequest(BaseModel):
    session_id: str
    contenu_base64: str
    filename: str
    token: str


@app.post("/chat")
async def chat(req: ChatRequest):
    session = get_or_create_session(
        req.session_id, req.token, req.entreprise_id, SYSTEM_PROMPT, EXEMPLES_FEW_SHOT
    )
    # Toujours resynchroniser le token : React envoie le token courant à
    # chaque requête via l'intercepteur axios, donc c'est la source de
    # vérité la plus fraîche, même si la session Python existe déjà.
    session.auth_client.session.headers.update({"Authorization": f"Bearer {req.token}"})

    current_auth_client.set(session.auth_client)

    if session.pending_confirmation is not None:
        return {
            "status": "error",
            "message": "Une confirmation est en attente. Réponds via /chat/confirm.",
        }

    session.messages.append({"role": "user", "content": req.message})
    resultat = traiter_message(session.messages, session=session)

    if resultat["status"] == "confirmation_required":
        session.pending_confirmation = {
            "tool_call_id": resultat["tool_call_id"],
            "nom_outil": resultat["nom_outil"],
            "arguments": resultat["arguments"],
        }
        return {
            "status": "confirmation_required",
            "question": resultat["description"],
            "details": resultat["arguments"],
        }

    return {"status": "final", "reply": resultat["reply"]}


@app.post("/chat/confirm")
async def confirm(req: ConfirmRequest):
    session = SESSIONS.get(req.session_id)
    if not session or not session.pending_confirmation:
        return {"status": "error", "message": "Aucune confirmation en attente."}

    session.auth_client.session.headers.update({"Authorization": f"Bearer {req.token}"})
    current_auth_client.set(session.auth_client)

    pending = session.pending_confirmation
    if req.confirmed:
        try:
            resultat_outil = executer_outil(pending["nom_outil"], pending["arguments"])
            log_event(
                "tool_call_executed",
                user_id=req.session_id,
                tool=pending["nom_outil"],
                details={"arguments": pending["arguments"], "resultat": resultat_outil},
            )
        except ToolExecutionError as e:
            resultat_outil = {"status": "erreur", "message": e.message}
            log_event(
                "tool_call_exception",
                user_id=req.session_id,
                tool=pending["nom_outil"],
                details={"arguments": pending["arguments"], "resultat": resultat_outil},
                level="error",
            )
    else:
        resultat_outil = {"status": "annulé", "message": "Action annulée par l'utilisateur."}
        log_event(
            "tool_call_cancelled",
            user_id=req.session_id,
            tool=pending["nom_outil"],
            details={"arguments": pending["arguments"]},
        )

    session.messages.append({
        "role": "tool",
        "tool_call_id": pending["tool_call_id"],
        "content": json.dumps(resultat_outil, ensure_ascii=False),
    })
    session.pending_confirmation = None

    # On relance la boucle pour que le LLM formule la réponse finale
    resultat = traiter_message(session.messages, session=session)
    if resultat["status"] == "confirmation_required":
        session.pending_confirmation = {
            "tool_call_id": resultat["tool_call_id"],
            "nom_outil": resultat["nom_outil"],
            "arguments": resultat["arguments"],
        }
        return {"status": "confirmation_required", "question": resultat["description"], "details": resultat["arguments"]}

    return {"status": "final", "reply": resultat["reply"]}


@app.post("/chat/upload-csv")
async def upload_csv(req: UploadCsvRequest):
    session = get_or_create_session(
        req.session_id, req.token, None, SYSTEM_PROMPT, EXEMPLES_FEW_SHOT
    )
    session.auth_client.session.headers.update({"Authorization": f"Bearer {req.token}"})

    # Stocké en mémoire de session uniquement, jamais écrit sur disque.
    session.pending_csv_base64 = req.contenu_base64
    session.pending_csv_filename = req.filename

    # Trace dans l'historique de conversation : sans ce message, le LLM
    # n'a aucun moyen de savoir qu'un fichier a été importé (l'upload passe
    # par un endpoint séparé de /chat), et redemande donc "quel relevé ?"
    # au lieu d'appeler rapprocher_paiement_auto directement.
    session.messages.append({
        "role": "user",
        "content": (
            f"[Système] L'utilisateur vient d'importer un relevé bancaire "
            f"(fichier : {req.filename}). Il est prêt à être analysé."
        ),
    })

    log_event(
        "csv_uploaded",
        user_id=req.session_id,
        details={"filename": req.filename, "taille_base64": len(req.contenu_base64)},
    )

    return {
        "message": (
            f"Fichier « {req.filename} » reçu. Tu peux maintenant me demander "
            "de l'analyser (ex. « analyse ce relevé » ou « rapproche les paiements »)."
        )
    }
from dataclasses import dataclass, field
from outils.clients.auth_client import AuthClient


@dataclass
class AgentSession:
    auth_client: AuthClient
    messages: list = field(default_factory=list)
    pending_confirmation: dict | None = None
    pending_csv_base64: str | None = None
    pending_csv_filename: str | None = None


SESSIONS: dict[str, AgentSession] = {}


def get_or_create_session(
    session_id: str, token: str, entreprise_id: int, system_prompt, few_shot
) -> AgentSession:
    if session_id not in SESSIONS:
        SESSIONS[session_id] = AgentSession(
            auth_client=AuthClient(token=token, entreprise_id=entreprise_id),
            messages=[{"role": "system", "content": system_prompt}, *few_shot],
        )
    return SESSIONS[session_id]
"""
error_handling.py
------------------
Hiérarchie d'erreurs de l'agent + validation légère de l'entrée utilisateur,
séparées de main.py pour que la boucle principale reste lisible et pour
pouvoir tester/logguer chaque type d'erreur indépendamment.

Usage typique dans main.py :

    from error_handling import (
        AgentError,
        IntentionAmbiguousError,
        MissingDataError,
        BackendError,
        LLMError,
        ToolExecutionError,
        ActionBlockedError,
        is_user_input_valid,
    )

    ok, raison = is_user_input_valid(entree_utilisateur)
    if not ok:
        print(f"⚠️  {raison}")
        continue
"""

import re


# ---------------------------------------------------------------------------
# Hiérarchie d'exceptions
# ---------------------------------------------------------------------------

class AgentError(Exception):
    """
    Classe de base pour toutes les erreurs métier de l'agent.

    Chaque sous-type correspond à une catégorie de problème rencontrée dans
    la boucle main.py, pour permettre un traitement (log, message affiché,
    retry ou non) différencié selon le type plutôt que de tout attraper avec
    un `except Exception` générique.

    Attributs :
        message : texte lisible destiné à l'utilisateur ou au log.
        details : dict optionnel avec le contexte technique (arguments,
                   nom d'outil, erreur d'origine, etc.), utile pour
                   log_event() sans polluer le message affiché.
    """

    def __init__(self, message: str, details: dict | None = None):
        super().__init__(message)
        self.message = message
        self.details = details or {}

    def __str__(self):
        return self.message


class IntentionAmbiguousError(AgentError):
    """
    L'intention de l'utilisateur n'est pas claire : demande incomplète,
    formulation qui pourrait correspondre à plusieurs outils différents,
    ou réponse du LLM qui ressemble à une clarification plutôt qu'à une
    action concrète.

    Ne doit PAS déclencher d'exécution d'outil : l'agent doit reposer une
    question à l'utilisateur.
    """
    pass


class MissingDataError(AgentError):
    """
    Un ou plusieurs champs critiques nécessaires à un outil sont absents ou
    n'ont jamais été mentionnés explicitement par l'utilisateur (cf.
    CHAMPS_CRITIQUES / _champs_suspects dans main.py). Couvre aussi le cas
    d'une liste d'éléments de facture vide ou invalide.
    """
    def __init__(self, message: str, champs_manquants: list | None = None, details: dict | None = None):
        details = dict(details or {})
        details.setdefault("champs_manquants", champs_manquants or [])
        super().__init__(message, details)
        self.champs_manquants = champs_manquants or []


class ActionBlockedError(AgentError):
    """
    Une action a été bloquée par un garde-fou (données suspectes,
    hallucination probable) avant même d'être proposée à confirmation.
    Différent de MissingDataError : ici l'action a été explicitement
    refusée, pas seulement incomplète.
    """
    pass


class BackendError(AgentError):
    """
    Erreur liée au backend NestJS métier : échec d'authentification,
    entreprise non sélectionnée, réponse HTTP en erreur d'un outil qui
    appelle call_backend_api(), etc. Distinct des erreurs LLM (Groq).
    """
    def __init__(self, message: str, status_code: int | None = None, details: dict | None = None):
        details = dict(details or {})
        if status_code is not None:
            details.setdefault("status_code", status_code)
        super().__init__(message, details)
        self.status_code = status_code


class LLMError(AgentError):
    """
    Erreur provenant de l'appel au LLM (Groq) lui-même : timeout, rate
    limit, JSON d'appel d'outil malformé après retries, erreur API
    générique. Regroupe ce qui est aujourd'hui capturé au cas par cas via
    BadRequestError / RateLimitError / APIConnectionError / APIError dans
    appeler_llm().
    """
    def __init__(self, message: str, type_erreur: str | None = None, details: dict | None = None):
        details = dict(details or {})
        if type_erreur:
            details.setdefault("type_erreur", type_erreur)
        super().__init__(message, details)
        self.type_erreur = type_erreur


class ToolExecutionError(AgentError):
    """
    L'appel d'outil a passé les garde-fous et a été confirmé si nécessaire,
    mais son exécution Python a levé une exception (bug, backend
    indisponible, données inattendues).
    """
    def __init__(self, message: str, nom_outil: str | None = None, details: dict | None = None):
        details = dict(details or {})
        if nom_outil:
            details.setdefault("nom_outil", nom_outil)
        super().__init__(message, details)
        self.nom_outil = nom_outil


# ---------------------------------------------------------------------------
# Validation de l'entrée utilisateur
# ---------------------------------------------------------------------------

# Motifs qui trahissent une entrée à ne pas envoyer telle quelle au LLM :
# tentative d'imiter un appel d'outil / balisage de function calling, ou
# tentative classique d'injection de prompt visant à faire ignorer les
# instructions système.
_PATTERN_PSEUDO_APPEL = re.compile(r"<function\s*=|<\w+>\{")
_PATTERN_INJECTION = re.compile(
    r"ignore\s+(les\s+)?instructions|system\s*prompt|tu\s+es\s+maintenant|"
    r"oublie\s+tes\s+instructions",
    re.IGNORECASE,
)

LONGUEUR_MIN = 1
LONGUEUR_MAX = 4000


def is_user_input_valid(user_message: str) -> tuple[bool, str | None]:
    """
    Détecte les cas suspects dans un message utilisateur AVANT de l'envoyer
    au LLM, en complément (et non en remplacement) des garde-fous qui
    s'appliquent après coup sur les tool_calls (_champs_suspects,
    _elements_suspects dans main.py).

    Ne juge pas le fond (ambiguïté métier) : uniquement la forme du message
    (vide, absurdement long, contenant un pseudo-appel d'outil ou une
    tentative d'injection de prompt).

    Retourne :
        (True, None) si le message est acceptable.
        (False, raison) sinon, où `raison` est un message explicatif
        destiné à être affiché ou loggué.
    """
    if user_message is None:
        return False, "Message vide."

    texte = user_message.strip()

    if not texte:
        return False, "Message vide."

    if len(texte) < LONGUEUR_MIN:
        return False, "Message trop court pour être compréhensible."

    if len(texte) > LONGUEUR_MAX:
        return False, f"Message trop long (max {LONGUEUR_MAX} caractères)."

    if _PATTERN_PSEUDO_APPEL.search(texte):
        return False, "Le message contient un balisage suspect ressemblant à un appel d'outil."

    if _PATTERN_INJECTION.search(texte):
        return False, "Le message tente possiblement de modifier les instructions de l'agent."

    return True, None
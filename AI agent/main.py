"""
main.py
----------
Boucle principale de l'Agent IA, connectée à Groq.

Cycle général (agent loop) :
  1. Message utilisateur (validé en amont par error_handling.is_user_input_valid)
  2. Envoi au LLM (Groq) avec le prompt système + la liste des outils
  3. Si le LLM demande un appel d'outil :
       - si l'outil est sensible (impact réel) -> demander confirmation
       - exécuter la fonction correspondante
       - renvoyer le résultat au LLM pour qu'il formule une réponse finale
  4. Si le LLM répond directement en texte (ex. clarification) -> afficher

Tous les événements notables (appels d'outil bloqués/confirmés/exécutés,
erreurs LLM, clarifications) sont journalisés de façon structurée via
utils/logger.py (console + fichier logs/agent_events.jsonl).

Les erreurs métier (LLM, backend, données manquantes, action bloquée,
échec d'exécution d'outil) sont représentées par les classes définies dans
error_handling.py (AgentError et ses sous-types) plutôt que par des
print()/dict ad-hoc dispersés dans ce fichier.

traiter_message() retourne désormais systématiquement un dict structuré
(et non plus l'historique `messages` brut), pour être utilisable aussi
bien par main() (mode terminal) que par api.py (mode web, sans input()
bloquant) :

  {"status": "final", "reply": "..."}
  {"status": "confirmation_required", "tool_call_id": ..., "nom_outil": ...,
   "arguments": ..., "description": ..., "prompt": ...}

Lancer avec : python main.py
"""

import json
import os
import re

from groq import APIError, APIConnectionError, BadRequestError, RateLimitError

from config import TEMPERATURE, MAX_TOKENS
from llm_client import appeler_avec_retry
from prompts import SYSTEM_PROMPT, EXEMPLES_FEW_SHOT
from tools_schema import TOOLS, OUTILS_A_CONFIRMER
from confirmation import construire_confirmation_request, ask_user_confirmation
from outils.clients.auth_client import auth_client
from outils.creer_facture import creer_facture
from outils.suggerer_categorie_depense import suggerer_categorie_depense
from outils.creer_depense import creer_depense
from outils.relancer_client import relancer_client
from outils.rapprocher_paiement import rapprocher_paiement
from outils.resumer_finances import resumer_finances
from outils.banking import rapprocher_paiement_auto
from outils.mettre_a_jour_email_client import mettre_a_jour_email_client
from utils.logger import log_event
from error_handling import (
    MissingDataError,
    ActionBlockedError,
    BackendError,
    LLMError,
    ToolExecutionError,
    is_user_input_valid,
)

# Table de correspondance nom d'outil -> fonction Python réelle
FONCTIONS_DISPONIBLES = {
    "creer_facture": creer_facture,
    "suggerer_categorie_depense": suggerer_categorie_depense,
    "creer_depense": creer_depense,
    "relancer_client": relancer_client,
    "rapprocher_paiement": rapprocher_paiement,
    "resumer_finances": resumer_finances,
    "rapprocher_paiement_auto": rapprocher_paiement_auto,
    "mettre_a_jour_email_client": mettre_a_jour_email_client,
}

# Nombre de messages "fixes" injectés au début de chaque conversation
# (system + few-shot), à exclure de la recherche de texte utilisateur
# réel dans le garde-fou anti-hallucination.
NB_MESSAGES_CONTEXTE_FIXE = 1 + len(EXEMPLES_FEW_SHOT)

# Champs "critiques" par outil : valeurs qui doivent impérativement provenir
# d'une donnée réellement fournie par l'utilisateur (nom, montant, référence),
# par opposition aux champs de texte libre (description, motif) qui peuvent
# légitimement être reformulés par le modèle.
CHAMPS_CRITIQUES = {
    "creer_facture": ["client", "matricule_fiscal", "adresse_client", "date_facture"],
    "relancer_client": ["client"],
    "rapprocher_paiement": ["montant"],
    "mettre_a_jour_email_client": ["client", "email"],
    "creer_depense": ["fournisseur", "montant"],
}


def _current_user_id():
    """Identifiant à utiliser dans les logs pour la session en cours.

    On retombe sur plusieurs attributs possibles de auth_client selon ce
    qui est disponible (le module outils.clients.auth_client peut exposer
    user_id, email ou seulement entreprise_id selon la version) plutôt que
    de dépendre d'un seul nom d'attribut qui pourrait ne pas exister."""
    for attribut in ("user_id", "email"):
        valeur = getattr(auth_client, attribut, None)
        if valeur:
            return valeur
    entreprise_id = getattr(auth_client, "entreprise_id", None)
    return f"entreprise:{entreprise_id}" if entreprise_id else None


def authentifier_backend():
    """
    Authentifie la session globale contre le backend NestJS avant de
    démarrer la boucle de chat (MODE TERMINAL UNIQUEMENT — le mode web
    via api.py n'appelle jamais cette fonction, il authentifie chaque
    session avec le token JWT transmis par NestJS).

    Les identifiants sont lus depuis les variables d'environnement
    (à ajouter dans .env) :
        BACKEND_EMAIL
        BACKEND_PASSWORD
        BACKEND_ENTREPRISE_ID   (optionnel, si l'utilisateur a plusieurs
                                  entreprises et qu'aucune n'est
                                  sélectionnée automatiquement)

    Lève BackendError en cas d'échec (config manquante ou login refusé) ;
    c'est main() qui décide de l'affichage et de l'arrêt du programme.
    """
    email = os.getenv("BACKEND_EMAIL")
    password = os.getenv("BACKEND_PASSWORD")

    if not email or not password:
        log_event("auth_config_missing", level="error")
        raise BackendError(
            "BACKEND_EMAIL / BACKEND_PASSWORD introuvables.\n"
            "Ajoute-les dans ton fichier .env :\n"
            "BACKEND_EMAIL=test@test.com\n"
            "BACKEND_PASSWORD=Test1234!"
        )

    print("Connexion au backend...")
    try:
        result = auth_client.login(email, password)
    except Exception as e:
        log_event("auth_failed", details={"email": email, "erreur": str(e)}, level="error")
        raise BackendError(f"Échec de connexion au backend : {e}", details={"email": email}) from e

    print(f"✅ Connecté en tant que {result['user']['email']}")
    log_event("auth_success", user_id=_current_user_id(), details={"email": result["user"]["email"]})

    if auth_client.entreprise_id is None:
        entreprise_id_env = os.getenv("BACKEND_ENTREPRISE_ID")
        if entreprise_id_env:
            auth_client.choisir_entreprise(int(entreprise_id_env))
            print(f"✅ Entreprise sélectionnée : {auth_client.entreprise_id}")
            log_event(
                "entreprise_selectionnee",
                user_id=_current_user_id(),
                details={"entreprise_id": auth_client.entreprise_id},
            )
        else:
            print(
                "⚠️  Aucune entreprise active et BACKEND_ENTREPRISE_ID non "
                "défini dans .env. Les outils liés à la facturation "
                "échoueront tant qu'une entreprise n'est pas choisie."
            )
            log_event("entreprise_non_definie", user_id=_current_user_id(), level="warning")
    else:
        print(f"✅ Entreprise active : {auth_client.entreprise_id}")


def _champs_suspects(messages: list, nom_outil: str, arguments: dict) -> list:
    """
    Garde-fou côté code, complémentaire aux instructions du prompt système :
    vérifie que chaque valeur critique d'un appel d'outil a bien été
    mentionnée par l'utilisateur à un moment de la conversation, plutôt
    que d'être une valeur inventée par le modèle pour satisfaire un champ
    obligatoire (ex. 'Nom du client', montant par défaut de 100).

    Un modèle plus petit (llama-3.1-8b-instant) peut occasionnellement
    halluciner une valeur malgré des instructions explicites, en particulier
    face à une entrée inhabituelle (typo, message ambigu). Pour un outil qui
    a un impact réel (créer une facture, relancer un client), on ne peut pas
    compter uniquement sur le prompt : on vérifie aussi le fait, ici, en code.

    Retourne la liste des noms de champs suspects (valeur introuvable dans
    les messages de l'utilisateur).
    """
    champs = CHAMPS_CRITIQUES.get(nom_outil, [])
    if not champs:
        return []

    # On ignore le system prompt + les exemples few-shot : seul le texte
    # RÉELLEMENT tapé par l'utilisateur dans cette conversation doit
    # justifier une valeur.
    messages_reels = messages[NB_MESSAGES_CONTEXTE_FIXE:]
    texte_utilisateur = " ".join(
        str(m.get("content", "")) for m in messages_reels if m.get("role") == "user"
    ).lower()

    suspects = []
    for champ in champs:
        valeur = arguments.get(champ)
        if valeur is None:
            continue
        if str(valeur).strip().lower() not in texte_utilisateur:
            suspects.append(champ)
    return suspects


def _elements_suspects(arguments: dict) -> bool:
    """
    Vérifie que les éléments d'une facture sont cohérents.

    - La liste ne doit pas être vide.
    - PRODUIT et SERVICE : quantité strictement positive ET prix unitaire > 0.
    - REMISE : prix unitaire <= 0 (la quantité n'est pas pertinente pour une
      remise, donc elle n'est pas vérifiée pour ce type — sinon le modèle,
      qui met légitimement 0 ou omet ce champ pour une remise, se fait
      bloquer à tort).
    """
    elements = arguments.get("elements") or []
    if not elements:
        return True

    for e in elements:
        quantite = e.get("quantite", 0)
        prix = e.get("prix_unitaire", 0)
        type_element = e.get("type_element")

        if type_element == "REMISE":
            if prix > 0:
                return True
        else:  # PRODUIT ou SERVICE
            if quantite <= 0 or prix <= 0:
                return True

    return False


def _contient_pseudo_appel(texte: str) -> bool:
    """
    Filet de sécurité final : même si le LLM ne déclenche aucun tool_call
    structuré, il peut parfois répondre en texte libre contenant une
    imitation d'appel d'outil (ex. un fragment de balisage de function
    calling mal généré). Ce texte ne doit jamais être affiché comme une
    réponse finale de confiance sans vérification.
    """
    return bool(re.search(r"<function\s*=|<\w+>\{", texte or ""))


def executer_outil(nom_outil: str, arguments: dict) -> dict:
    """
    Exécute la fonction Python associée à un outil.

    Toute exception levée par la fonction outil elle-même est encapsulée
    dans un ToolExecutionError (plutôt que de laisser fuiter une exception
    arbitraire), pour que l'appelant n'ait qu'un seul type à attraper.
    """
    fonction = FONCTIONS_DISPONIBLES.get(nom_outil)
    if fonction is None:
        raise ToolExecutionError(f"Outil inconnu : {nom_outil}", nom_outil=nom_outil)
    try:
        return fonction(**arguments)
    except ToolExecutionError:
        raise
    except Exception as e:
        raise ToolExecutionError(
            f"Erreur lors de l'exécution : {e}",
            nom_outil=nom_outil,
            details={"arguments": arguments},
        ) from e


def appeler_llm(messages: list):
    """Appelle Groq (avec retry automatique sur les erreurs tool_use_failed
    via llm_client.appeler_avec_retry) et convertit les erreurs restantes en
    LLMError au lieu de laisser planter le programme ou de gérer l'affichage
    ici. Retourne le message du LLM.

    Lève LLMError en cas d'échec ; c'est traiter_message() qui décide du
    message affiché à l'utilisateur et logue l'événement."""

    try:
        response = appeler_avec_retry(messages, tools=TOOLS, temperature=TEMPERATURE, max_tokens=MAX_TOKENS)
        return response.choices[0].message

    except BadRequestError as e:
        # Toutes les tentatives de retry ont échoué : le modèle continue de
        # générer un appel d'outil mal formé (JSON tronqué/invalide) malgré
        # plusieurs essais. Ce n'est pas une erreur de notre code, mais un
        # raté persistant de génération du LLM.
        raise LLMError(
            "L'agent n'a pas réussi à formuler correctement son action, "
            "même après plusieurs tentatives. Peux-tu reformuler ta demande "
            "de façon plus précise ?",
            type_erreur="BadRequestError",
        ) from e

    except RateLimitError as e:
        raise LLMError(
            "Limite de requêtes Groq atteinte pour le moment. "
            "Réessaie dans quelques instants.",
            type_erreur="RateLimitError",
        ) from e

    except APIConnectionError as e:
        raise LLMError(
            "Impossible de contacter l'API Groq (problème réseau). "
            "Vérifie ta connexion internet et réessaie.",
            type_erreur="APIConnectionError",
        ) from e

    except APIError as e:
        raise LLMError(f"Erreur inattendue de l'API Groq : {e}", type_erreur="APIError") from e


def traiter_message(messages: list, session=None) -> dict:
    """Envoie les messages au LLM et gère les appels d'outil éventuels en
    boucle, jusqu'à obtenir une réponse texte finale OU jusqu'à devoir
    s'arrêter pour une confirmation utilisateur.

    Retourne systématiquement un dict :
      {"status": "final", "reply": "..."}
    ou
      {"status": "confirmation_required", "tool_call_id": ..., "nom_outil": ...,
       "arguments": ..., "description": ..., "prompt": ...}

    L'historique `messages` est modifié en place (append) : l'appelant garde
    donc l'historique à jour même quand cette fonction retourne un statut
    "confirmation_required" en cours de route.

    `session` est optionnel (None en mode CLI) : utilisé uniquement pour
    injecter des données en attente (ex. contenu CSV importé) dans les
    arguments de certains outils avant leur exécution, sans jamais les
    faire transiter par le LLM.
    
    Pourquoi une boucle et pas deux appels fixes ("premier appel puis appel
    de formulation") : il arrive, avec le modèle configuré, que même l'appel
    censé formuler la réponse finale déclenche lui-même un nouvel appel
    d'outil au lieu de conclure en texte. Une logique à deux tours fixes
    laissait alors ce tool_call sans réponse associée dans l'historique
    (ce qui casse l'appel API suivant) et affichait "Agent : None". La
    boucle traite systématiquement chaque tool_call tant qu'il y en a, avec
    un plafond de sécurité."""
    MAX_TOURS = 5
    user_id = _current_user_id()

    for tour in range(1, MAX_TOURS + 1):
        try:
            message_llm = appeler_llm(messages)
        except LLMError as e:
            # Échec de l'appel : on ne touche pas à l'historique, on laisse
            # l'utilisateur reformuler son dernier message au tour suivant.
            log_event(
                "llm_error",
                user_id=user_id,
                details={"type": e.type_erreur, **e.details},
                level="error" if e.type_erreur != "RateLimitError" else "warning",
            )
            return {"status": "final", "reply": e.message}

        print("🔍 DEBUG model_dump:", message_llm.model_dump(exclude_none=True))
        # On ajoute la réponse du LLM à l'historique (format attendu par
        # l'API : un dict, pas l'objet Python directement)
        message_dict = message_llm.model_dump(exclude_none=True)

        # Neutralise, dans l'historique stocké, les valeurs inventées d'un
        # tool_call qui va être bloqué par le garde-fou anti-hallucination.
        # Sans ça, le modèle revoit sa propre invention au tour suivant et la
        # traite comme un fait acquis (ex. "tu as déjà mentionné Ahmed Ben
        # Salah") au lieu de comprendre qu'elle a été rejetée.
        if message_llm.tool_calls:
            for idx, tool_call in enumerate(message_llm.tool_calls):
                try:
                    arguments = json.loads(tool_call.function.arguments)
                except json.JSONDecodeError:
                    continue

                suspects = _champs_suspects(messages, tool_call.function.name, arguments)
                if suspects:
                    arguments_nettoyes = dict(arguments)
                    for champ in suspects:
                        arguments_nettoyes[champ] = None
                    message_dict["tool_calls"][idx]["function"]["arguments"] = json.dumps(
                        arguments_nettoyes, ensure_ascii=False
                    )

        messages.append(message_dict)

        if not message_llm.tool_calls:
            # Pas d'appel d'outil : c'est une réponse finale en texte.
            contenu = message_llm.content or ""
            if _contient_pseudo_appel(contenu):
                log_event(
                    "clarification_rejetee",
                    user_id=user_id,
                    details={"contenu_brut": contenu},
                    level="warning",
                )
                return {
                    "status": "final",
                    "reply": "Je n'ai pas réussi à traiter correctement cette demande, peux-tu reformuler ?",
                }

            log_event("clarification", user_id=user_id, details={"contenu": contenu})
            return {"status": "final", "reply": contenu or "(réponse vide...)"}

        for tool_call in message_llm.tool_calls:
            nom_outil = tool_call.function.name

            try:
                arguments = json.loads(tool_call.function.arguments)
            except json.JSONDecodeError:
                resultat = {
                    "status": "erreur",
                    "message": "Arguments d'outil invalides (JSON malformé).",
                }
                log_event(
                    "tool_call_json_invalide",
                    user_id=user_id,
                    tool=nom_outil,
                    details={"arguments_bruts": tool_call.function.arguments},
                    level="error",
                )
                messages.append({
                    "role": "tool",
                    "tool_call_id": tool_call.id,
                    "content": json.dumps(resultat, ensure_ascii=False),
                })
                continue

            suspects = _champs_suspects(messages, nom_outil, arguments)
            elements_invalides = nom_outil == "creer_facture" and _elements_suspects(arguments)

            if suspects or elements_invalides:
                # Garde-fou : au moins un champ critique ne correspond à rien
                # de ce que l'utilisateur a réellement dit, ou la liste
                # d'éléments facturés est vide/invalide. On bloque l'appel
                # au lieu de demander confirmation sur des données fabriquées.
                raisons = []
                if suspects:
                    err_donnees = MissingDataError(
                        f"les champs {suspects} n'ont jamais été mentionnés "
                        f"explicitement par l'utilisateur et semblent inventés",
                        champs_manquants=suspects,
                    )
                    raisons.append(err_donnees.message)
                if elements_invalides:
                    err_elements = ActionBlockedError(
                        "la liste 'elements' est vide ou contient une quantité "
                        "ou un prix unitaire nul/négatif"
                    )
                    raisons.append(err_elements.message)

                resultat = {
                    "status": "action_bloquee",
                    "message": (
                        "Action non exécutée : " + " ; ".join(raisons) +
                        ". Demande ces informations avant de réessayer, ne les devine pas."
                    ),
                }
                log_event(
                    "tool_call_blocked",
                    user_id=user_id,
                    tool=nom_outil,
                    details={"arguments": arguments, "raisons": raisons},
                    level="warning",
                )
                messages.append({
                    "role": "tool",
                    "tool_call_id": tool_call.id,
                    "content": json.dumps(resultat, ensure_ascii=False),
                })
                continue

            elif nom_outil in OUTILS_A_CONFIRMER:
                # Pas d'input() bloquant : on sauvegarde ce qu'il faut pour
                # reprendre plus tard et on retourne la main à l'appelant
                # (main() en mode terminal, api.py en mode web).
                demande_confirmation = construire_confirmation_request(nom_outil, arguments)
                log_event(
                    "tool_call_pending_confirmation",
                    user_id=user_id,
                    tool=nom_outil,
                    details={"arguments": arguments},
                )
                return {
                    "status": "confirmation_required",
                    "tool_call_id": tool_call.id,
                    "nom_outil": nom_outil,
                    "arguments": arguments,
                    "description": demande_confirmation.description_user_friendly,
                    "prompt": demande_confirmation.generate_prompt_confirmation(),
                }

            else:
                # Outils en lecture seule (ex. resumer_finances) : pas de confirmation
                if nom_outil == "rapprocher_paiement_auto" and session is not None:
                    # Le modèle peut générer `null` comme arguments quand le
                    # schéma de l'outil n'a aucun paramètre requis (voir
                    # tools_schema.py) -> arguments vaut alors None ici,
                    # pas {}. dict(None) lèverait une TypeError.
                    arguments = dict(arguments) if arguments else {}
                    arguments["contenu_csv_base64"] = session.pending_csv_base64

                try:
                    resultat = executer_outil(nom_outil, arguments)
                    log_event(
                        "tool_call_executed",
                        user_id=user_id,
                        tool=nom_outil,
                        details={
                            "arguments": {k: v for k, v in arguments.items() if k != "contenu_csv_base64"},
                            "status": resultat.get("status"),
                        },
                    )
                except ToolExecutionError as e:
                    resultat = {"status": "erreur", "message": e.message}
                    # Même précaution que pour le log de succès ci-dessus :
                    # e.details["arguments"] peut lui aussi contenir le CSV
                    # complet (voir executer_outil()), on le retire avant de
                    # journaliser.
                    details_nettoyes = dict(e.details)
                    if "arguments" in details_nettoyes:
                        details_nettoyes["arguments"] = {
                            k: v for k, v in details_nettoyes["arguments"].items()
                            if k != "contenu_csv_base64"
                        }
                    log_event(
                        "tool_call_exception",
                        user_id=user_id,
                        tool=nom_outil,
                        details=details_nettoyes,
                        level="error",
                    )

                # On renvoie le résultat de l'outil au LLM. Le format
                # OpenAI/Groq exige un role "tool" avec le tool_call_id
                # correspondant. Ceci garantit qu'aucun tool_call ne reste
                # jamais sans réponse dans l'historique.
                messages.append({
                    "role": "tool",
                    "tool_call_id": tool_call.id,
                    "content": json.dumps(resultat, ensure_ascii=False),
                })
        # On reboucle : le LLM voit maintenant les résultats des outils et
        # décide s'il conclut en texte ou s'il enchaîne un nouvel appel.

    log_event("max_tours_atteint", user_id=user_id, details={"max_tours": MAX_TOURS}, level="warning")
    return {
        "status": "final",
        "reply": (
            "J'ai effectué plusieurs actions mais je n'arrive pas à conclure "
            "clairement. Peux-tu vérifier le résultat et me redemander un "
            "résumé si besoin ?"
        ),
    }


def _executer_confirmation_terminal(messages: list, resultat: dict) -> None:
    """
    Mode terminal uniquement : gère le dialogue de confirmation (oui/non)
    via input(), exécute (ou annule) l'outil, puis relance traiter_message()
    pour que le LLM formule sa réponse finale. Modifie `messages` en place.

    Peut enchaîner plusieurs confirmations d'affilée si le LLM redemande un
    autre outil sensible juste après (ex. créer une facture PUIS relancer
    le client) — d'où la boucle while.
    """
    while resultat["status"] == "confirmation_required":
        demande_confirmation = construire_confirmation_request(
            resultat["nom_outil"], resultat["arguments"]
        )
        confirme = ask_user_confirmation(demande_confirmation)

        if confirme:
            try:
                resultat_outil = executer_outil(resultat["nom_outil"], resultat["arguments"])
                log_event(
                    "tool_call_executed",
                    user_id=_current_user_id(),
                    tool=resultat["nom_outil"],
                    details={"arguments": resultat["arguments"], "status": resultat_outil.get("status")},
                )
            except ToolExecutionError as e:
                resultat_outil = {"status": "erreur", "message": e.message}
                log_event(
                    "tool_call_exception",
                    user_id=_current_user_id(),
                    tool=resultat["nom_outil"],
                    details={"arguments": resultat["arguments"], **e.details},
                    level="error",
                )
        else:
            resultat_outil = {"status": "annulé", "message": "Action annulée par l'utilisateur."}
            log_event(
                "tool_call_cancelled",
                user_id=_current_user_id(),
                tool=resultat["nom_outil"],
                details={"arguments": resultat["arguments"]},
            )

        messages.append({
            "role": "tool",
            "tool_call_id": resultat["tool_call_id"],
            "content": json.dumps(resultat_outil, ensure_ascii=False),
        })

        resultat = traiter_message(messages)

    print(f"\nAgent : {resultat['reply']}")


def main():
    try:
        authentifier_backend()
    except BackendError as e:
        print(f"❌ {e.message}")
        raise SystemExit(1)

    print("Agent IA (Groq) — tape 'quitter' pour arrêter.\n")
    messages = [{"role": "system", "content": SYSTEM_PROMPT}, *EXEMPLES_FEW_SHOT]

    while True:
        entree_utilisateur = input("Toi : ").strip()
        if entree_utilisateur.lower() in ("quitter", "exit", "quit"):
            log_event("session_terminee", user_id=_current_user_id())
            break

        # Validation légère de la forme du message (vide, trop long,
        # pseudo-appel d'outil imité, tentative d'injection de prompt)
        # AVANT de le transmettre au LLM. Complémentaire aux garde-fous qui
        # s'appliquent après coup sur les tool_calls (_champs_suspects,
        # _elements_suspects) : ceux-ci portent sur le fond, celui-ci sur
        # la forme.
        valide, raison = is_user_input_valid(entree_utilisateur)
        if not valide:
            print(f"⚠️  {raison}")
            log_event(
                "user_input_rejete",
                user_id=_current_user_id(),
                details={"raison": raison, "message_brut": entree_utilisateur},
                level="warning",
            )
            continue

        messages.append({"role": "user", "content": entree_utilisateur})
        resultat = traiter_message(messages)

        if resultat["status"] == "confirmation_required":
            _executer_confirmation_terminal(messages, resultat)
        else:
            print(f"\nAgent : {resultat['reply']}")


if __name__ == "__main__":
    main()
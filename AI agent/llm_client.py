"""
llm_client.py
----------------
Configuration centralisée du client Groq.

Toute la logique de connexion au LLM passe par ce fichier : si Groq change
de nom de modèle, ou si tu changes de fournisseur plus tard, tu ne modifies
que ce fichier, pas le reste du projet.

La clé API et le nom du modèle sont lus depuis config.py (qui lui-même les
charge depuis .env) — pas de second appel à load_dotenv() ni de lecture
directe de os.environ ici, pour ne garder qu'une seule source de vérité.
"""
import re
import sys
import time

from groq import Groq, BadRequestError

from config import GROQ_API_KEY, MODELE_LLM

if not GROQ_API_KEY:
    sys.exit(
        "Erreur : GROQ_API_KEY est introuvable.\n"
        "Vérifie que ton fichier .env existe à la racine du projet et contient :\n"
        "GROQ_API_KEY=ta_cle_ici"
    )

client = Groq(api_key=GROQ_API_KEY)

# Modèle utilisé pour tout le projet, lu depuis config.py (donc depuis
# MODELE_LLM dans .env, avec "llama-3.1-8b-instant" comme valeur par défaut).
#
# llama-3.1-8b-instant est utilisé ici pour rester dans les quotas de tokens
# du tier gratuit Groq (llama-3.3-70b-versatile les épuise trop vite).
# Contrepartie connue : ce modèle plus petit est moins fiable en function
# calling — il produit plus souvent des appels mal formés (tool_use_failed)
# ou, pire, imite la syntaxe d'un appel d'outil directement dans le texte
# de sa réponse au lieu d'utiliser le vrai mécanisme de tool calling. Les
# fonctions ci-dessous (appeler_avec_retry) compensent activement ce
# comportement par du retry, y compris sur ce second cas de figure.
MODELE = MODELE_LLM


def _est_erreur_tool_use_failed(erreur: BadRequestError) -> bool:
    """
    Détermine si une BadRequestError correspond spécifiquement au code
    'tool_use_failed' (appel de fonction mal formé côté modèle), et non
    à une autre erreur 400 (ex. mauvais schéma d'outil, message invalide)
    qu'on ne veut surtout pas masquer par un retry silencieux.
    """
    corps = getattr(erreur, "body", None)
    if isinstance(corps, dict):
        code = corps.get("error", {}).get("code")
        if code:
            return code == "tool_use_failed"
    # Filet de sécurité si la structure de l'exception diffère selon la
    # version du SDK : on retombe sur une recherche dans le message texte.
    return "tool_use_failed" in str(erreur)


def _ressemble_a_appel_outil_mal_forme(contenu: str, noms_outils: set) -> bool:
    """
    Détecte un pseudo-appel d'outil imité en texte brut par le modèle,
    au lieu d'un vrai tool_call structuré.

    On exige la forme complète avec balise fermante
    (ex. "<nom_outil>...</nom_outil>" ou "<function=nom_outil>...") plutôt
    qu'une simple balise ouvrante isolée, pour éviter les faux positifs sur
    un nom d'outil qui coïnciderait avec un mot du texte généré
    (ex. un outil nommé "resumer" ne doit pas matcher un texte contenant
    juste "<resumer>" dans un autre sens).
    """
    if not contenu:
        return False
    return any(
        re.search(
            rf"<function\s*=\s*{re.escape(nom)}>|<{re.escape(nom)}>.*</{re.escape(nom)}>",
            contenu,
            re.DOTALL,
        )
        for nom in noms_outils
    )


def appeler_avec_retry(
    messages,
    tools,
    max_tentatives=4,
    delai_secondes=1.0,
    temperature=None,
    max_tokens=None,
):
    """
    Enveloppe autour de client.chat.completions.create qui réessaie
    automatiquement dans deux cas :
      1. Erreur 'tool_use_failed' (BadRequestError) : le modèle a généré un
         appel de fonction structurellement invalide.
      2. Pseudo-appel en texte brut (pas d'erreur API, mais le contenu
         imite la syntaxe d'un appel d'outil) : fréquent avec des modèles
         plus petits comme llama-3.1-8b-instant.

    Toute autre erreur (BadRequestError différente, erreur réseau, etc.)
    est immédiatement relancée sans retry, pour ne pas masquer un vrai bug.

    Paramètres :
        messages         : liste de messages au format Groq/OpenAI.
        tools             : schéma des outils (TOOLS depuis tools_schema.py).
        max_tentatives    : nombre total d'essais avant abandon (défaut : 4,
                            plus élevé que sur un modèle 70B pour compenser
                            le taux d'échec plus fréquent du 8B).
        delai_secondes    : pause entre deux tentatives (défaut : 1s).
        temperature       : optionnel — transmis tel quel à l'API si fourni.
                            Laissé au choix de l'appelant (ex. main.py) plutôt
                            que fixé ici, pour permettre différents réglages
                            selon le contexte d'appel.
        max_tokens        : optionnel — idem, transmis tel quel si fourni.

    Lève la dernière BadRequestError rencontrée si toutes les tentatives
    échouent avec ce type d'erreur. Si l'échec est uniquement du pseudo-appel
    texte, la dernière réponse est retournée telle quelle après épuisement
    des tentatives (le contenu reste un texte exploitable, potentiellement
    imparfait, plutôt qu'un plantage).
    """
    noms_outils = {t["function"]["name"] for t in tools}
    derniere_erreur = None

    # On ne transmet temperature/max_tokens à l'API que s'ils sont fournis,
    # pour laisser le SDK/l'API appliquer ses propres valeurs par défaut sinon.
    kwargs_optionnels = {}
    if temperature is not None:
        kwargs_optionnels["temperature"] = temperature
    if max_tokens is not None:
        kwargs_optionnels["max_tokens"] = max_tokens

    for tentative in range(1, max_tentatives + 1):
        try:
            reponse = client.chat.completions.create(
                model=MODELE,
                messages=messages,
                tools=tools,
                **kwargs_optionnels,
            )
        except BadRequestError as erreur:
            if not _est_erreur_tool_use_failed(erreur):
                raise  # autre type d'erreur 400 : on ne la masque jamais

            derniere_erreur = erreur
            if tentative < max_tentatives:
                print(
                    f"  ⚠️ tool_use_failed (tentative {tentative}/{max_tentatives}) "
                    f"— nouvel essai dans {delai_secondes}s..."
                )
                time.sleep(delai_secondes)
            continue

        message = reponse.choices[0].message

        if not message.tool_calls and _ressemble_a_appel_outil_mal_forme(message.content, noms_outils):
            if tentative < max_tentatives:
                print(
                    f"  ⚠️ pseudo-appel d'outil détecté en texte brut "
                    f"(tentative {tentative}/{max_tentatives}) — nouvel essai "
                    f"dans {delai_secondes}s..."
                )
                # DEBUG temporaire : affiche le contenu brut généré par le
                # modèle pour comprendre précisément la forme de l'échec
                # (JSON tronqué, syntaxe <function=...> mal formée, etc.).
                # À retirer une fois le diagnostic terminé.
                print(f"  🔍 Contenu brut généré par le modèle :\n{message.content!r}")
                time.sleep(delai_secondes)
                continue
            # Dernière tentative : on renvoie quand même la réponse plutôt
            # que de planter — le code appelant traitera l'absence de
            # tool_calls normalement (comme une réponse texte).
            return reponse

        return reponse

    # On ne sort de la boucle sans avoir fait de "return" que si toutes les
    # tentatives ont échoué avec une erreur tool_use_failed : dans ce cas,
    # derniere_erreur est nécessairement défini, donc on la relance plutôt
    # que de la masquer.
    raise derniere_erreur
"""
confirmation.py
----------------
Structures et logique de confirmation utilisateur avant l'exécution d'un
outil sensible (impact réel : création de facture, relance client...).

Sépare volontairement deux responsabilités qui étaient mélangées dans
l'ancienne fonction demander_confirmation() de main.py :
  - ConfirmationRequest : QUOI afficher (description lisible + données)
  - ask_user_confirmation() : COMMENT poser la question (I/O, retry)
"""

from dataclasses import dataclass, field
from datetime import datetime


# Gabarit de description lisible par outil. Permet d'afficher "Créer une
# facture pour Ahmed Ben Salah" plutôt que "creer_facture({...})" brut.
# Les {champs} correspondent aux clés attendues dans les arguments de
# l'outil ; voir CHAMPS_CRITIQUES dans main.py pour la liste des champs
# critiques de chaque outil.
DESCRIPTIONS_ACTIONS = {
    "creer_facture": "Créer une facture pour {client} (n° {numero_facture})",
    "relancer_client": "Envoyer une relance de paiement à {client}",
    "mettre_a_jour_email_client": "Mettre à jour l'email du client (id {client}) avec : {email}",
}

REPONSES_OUI = {"y", "o", "oui", "yes"}
REPONSES_NON = {"n", "non", "no"}


def _formater_montant(valeur) -> str:
    try:
        return f"{float(valeur):.2f}"
    except (TypeError, ValueError):
        return str(valeur)


def _construire_description_facture(arguments: dict) -> str:
    """Description détaillée pour creer_facture : en-tête + détail de
    chaque ligne (produit/service/remise) + total estimé. Contrairement au
    gabarit simple de DESCRIPTIONS_ACTIONS, cette fonction peut boucler sur
    la liste 'elements' pour donner une vraie vue d'ensemble de la facture
    avant que l'utilisateur ne confirme."""
    client = arguments.get("client", "?")
    numero = arguments.get("numero_facture", "?")
    elements = arguments.get("elements") or []

    lignes = [f"Créer une facture pour {client} (n° {numero})"]

    total = 0.0
    if elements:
        lignes.append("")
        lignes.append("Détail :")
        for e in elements:
            description = e.get("description", "(sans description)")
            quantite = e.get("quantite", 0) or 0
            prix = e.get("prix_unitaire", 0) or 0
            type_element = e.get("type_element", "")

            try:
                if type_element == "REMISE":
                    montant = float(prix)
                else:
                    montant = float(quantite) * float(prix)
            except (TypeError, ValueError):
                montant = 0.0
            total += montant

            if type_element == "REMISE":
                lignes.append(f"  • Remise : {description} ({_formater_montant(prix)})")
            else:
                lignes.append(
                    f"  • {description} : {quantite} x {_formater_montant(prix)} "
                    f"= {_formater_montant(montant)}"
                )

        lignes.append("")
        lignes.append(f"Total estimé (HT) : {_formater_montant(total)}")
    else:
        lignes.append("")
        lignes.append("⚠️  Aucune ligne d'élément fournie.")

    return "\n".join(lignes)

def _construire_description_paiement(arguments: dict) -> str:
    """Description lisible pour rapprocher_paiement. facture_id est un ID
    interne peu parlant pour l'utilisateur ; on l'affiche quand même en
    l'absence d'accès simple au numéro de facture depuis ce module (le
    numéro n'est pas dans les arguments de l'outil, seulement l'id)."""
    facture_id = arguments.get("facture_id", "?")
    montant = _formater_montant(arguments.get("montant"))
    methode = arguments.get("methode", "?")
    reference = arguments.get("reference")

    ligne = f"Rapprocher un paiement de {montant} sur la facture #{facture_id} ({methode})"
    if reference:
        ligne += f" — réf. {reference}"
    return ligne

# Constructeurs de description avancés (accès complet aux arguments, boucles
# possibles), utilisés en priorité sur le gabarit simple de DESCRIPTIONS_ACTIONS
# quand un outil a besoin d'un affichage plus riche qu'une simple substitution.
CONSTRUCTEURS_DESCRIPTION = {
    "creer_facture": _construire_description_facture,
    "rapprocher_paiement": _construire_description_paiement,
}


@dataclass
class ConfirmationRequest:
    action_type: str
    description_user_friendly: str
    data_preview: dict
    timestamp: datetime = field(default_factory=datetime.now)

    def generate_prompt_confirmation(self) -> str:
        """Construit le texte affiché à l'utilisateur avant exécution de
        l'action. Retourne une chaîne (ne fait aucun I/O elle-même, pour
        rester facilement testable)."""
        lignes = [
            f"\n⚠️  Action proposée :\n{self.description_user_friendly}",
            f"\n    Type      : {self.action_type}",
            f"    Heure     : {self.timestamp.strftime('%H:%M:%S')}",
            "Confirmer cette action ? (oui/non) : ",
        ]
        return "\n".join(lignes)


def construire_confirmation_request(nom_outil: str, arguments: dict) -> ConfirmationRequest:
    """Construit un ConfirmationRequest à partir du nom d'un outil et de
    ses arguments (déjà validés par le garde-fou anti-hallucination de
    main.py à ce stade).

    Priorité de résolution de la description :
    1. CONSTRUCTEURS_DESCRIPTION (fonction dédiée, peut boucler/calculer)
    2. DESCRIPTIONS_ACTIONS (gabarit simple .format())
    3. description générique par défaut
    """
    constructeur = CONSTRUCTEURS_DESCRIPTION.get(nom_outil)
    if constructeur:
        description = constructeur(arguments)
    else:
        gabarit = DESCRIPTIONS_ACTIONS.get(nom_outil)
        description = f"Exécuter l'action « {nom_outil} »"
        if gabarit:
            try:
                description = gabarit.format(**arguments)
            except (KeyError, IndexError):
                pass

    return ConfirmationRequest(
        action_type=nom_outil,
        description_user_friendly=description,
        data_preview=arguments,
    )


def ask_user_confirmation(request: ConfirmationRequest, max_tentatives: int = 3) -> bool:
    """Affiche le résumé de l'action (via generate_prompt_confirmation) et
    capture la réponse de l'utilisateur (y/n), avec nouvelle tentative si
    la réponse n'est ni y ni n. Retourne True si confirmé, False si refusé
    explicitement ou si toutes les tentatives sont invalides."""
    for _ in range(max_tentatives):
        reponse = input(request.generate_prompt_confirmation()).strip().lower()
        if reponse in REPONSES_OUI:
            return True
        if reponse in REPONSES_NON:
            return False
        print(f"Réponse non reconnue ('{reponse}'). Réponds par oui ou non.")

    print("Trop de réponses invalides, action annulée par sécurité.")
    return False
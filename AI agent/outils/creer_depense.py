"""
Outil : creer_depense
----------------------
Appelle le backend NestJS (POST /depenses) pour créer une nouvelle dépense.

Action D'ÉCRITURE : crée une dépense en base. C'est pour ça que cet outil
DOIT apparaître dans OUTILS_A_CONFIRMER (voir tools_schema.py) — l'agent
doit présenter une carte de confirmation à l'utilisateur avant d'appeler
cette fonction pour de vrai.

Résolution de catégorie (Option B) :
- Le fournisseur est résolu par nom côté backend (même pattern que
  mettre_a_jour_email_client, relancer_client, suggerer_categorie_depense).
- La catégorie est elle aussi résolue par NOM, jamais par ID :
    - si categorie_nom correspond à une catégorie existante -> réutilisée
    - si categorie_nom ne correspond à rien -> le backend la CRÉE à la volée
    - si categorie_nom est absent -> le backend retombe en interne sur la
      même logique que /depenses/suggerer-categorie pour en déduire une
    - si la suggestion interne ne trouve rien -> la dépense est créée
      SANS catégorie (categorie_id = null), à catégoriser plus tard
- Le LLM ne fournit donc jamais d'ID de catégorie ni de fournisseur.

Recommandation d'usage pour l'agent :
1. Si l'utilisateur ne donne pas de catégorie, appeler d'abord
   suggerer_categorie_depense pour proposer une catégorie et obtenir sa
   confirmation avant de créer la dépense (meilleure UX, évite les
   catégories créées par erreur/faute de frappe).
2. Toujours présenter un récapitulatif (fournisseur, description, montant,
   catégorie retenue) et attendre confirmation utilisateur avant d'appeler
   cette fonction — ne jamais annoncer "dépense enregistrée" tant que
   result["success"] n'est pas True.
"""

import logging

from .backend_api import call_backend_api

logger = logging.getLogger("outils.creer_depense")


def creer_depense(
    fournisseur: str,
    description: str,
    montant: float,
    date: str | None = None,
    categorie_nom: str | None = None,
) -> dict:
    logger.info(
        "creer_depense appelé avec fournisseur=%s description=%s montant=%s "
        "date=%s categorie_nom=%s",
        fournisseur,
        description,
        montant,
        date,
        categorie_nom,
    )

    result = call_backend_api(
        "POST",
        "/depenses/creer-depuis-agent",
        json={
            "fournisseur": fournisseur,
            "description": description,
            "montant": montant,
            "date": date,
            "categorie_nom": categorie_nom,
        },
    )

    if not result["success"]:
        # Fournisseur introuvable (le backend ne crée PAS de fournisseur à
        # la volée, contrairement à la catégorie - à créer/choisir d'abord)
        if result.get("status_code") == 404:
            return {
                "status": "introuvable",
                "message": f"Aucun fournisseur trouvé pour \"{fournisseur}\".",
                "données": None,
            }

        # Plusieurs fournisseurs correspondent au nom donné
        if result.get("status_code") == 409:
            body = result.get("data") or {}
            return {
                "status": "ambigu",
                "message": body.get(
                    "message",
                    f"Plusieurs fournisseurs correspondent à \"{fournisseur}\".",
                ),
                "candidats": body.get("candidats", []),
            }

        # Validation métier refusée côté backend (ex: montant <= 0)
        if result.get("status_code") == 422:
            body = result.get("data") or {}
            return {
                "status": "invalide",
                "message": body.get(
                    "message", "Les données de la dépense ne sont pas valides."
                ),
                "erreurs": body.get("erreurs", []),
            }

        return {
            "status": "erreur",
            "message": result["message"],
            "données": None,
        }

    data = result["data"] or {}
    return {
        "status": "succès",
        "depense_id": data.get("id"),
        "fournisseur_id": data.get("fournisseur_id"),
        "categorie_id": data.get("categorie_id"),
        "categorie_nom": data.get("categorie_nom"),
        "categorie_creee": data.get("categorie_creee", False),
        "montant": data.get("montant"),
        "date": data.get("date"),
    }
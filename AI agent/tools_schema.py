"""
tools_schema.py
------------------
Définitions JSON Schema des outils transmises au LLM (Ollama).

Important : ce fichier décrit uniquement "ce que le LLM voit" (nom,
description, paramètres attendus). La logique réelle de chaque outil
vit dans outils/*.py. Garder les deux séparés facilite l'ajustement
des descriptions (souvent la partie la plus itérative) sans toucher
au code métier.

Astuce : plus une description est précise et concrète, plus le LLM
extrait correctement les arguments. N'hésite pas à donner des exemples
dans les descriptions si le modèle se trompe souvent.
"""

TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "creer_facture",
            "description": "Crée une facture complète. Nécessite TOUTES les informations "
                            "listées, collectées une par une auprès de l'utilisateur.",
            "parameters": {
                "type": "object",
                "properties": {
                    "client": {"type": "string", "description": "Nom du client (personne ou société)"},
                    "matricule_fiscal": {"type": "string", "description": "Matricule fiscal du client"},
                    "adresse_client": {"type": "string", "description": "Adresse de la société cliente"},
                    "date_facture": {"type": "string", "description": "Date de la facture (format JJ/MM/AAAA)"},
                    "elements": {
                        "type": "array",
                        "description": "Liste des prestations/produits facturés",
                        "items": {
                            "type": "object",
                            "properties": {
                                 "type_element": {
                                "type": "string",
                                "description": "Type de la ligne de facture",
                                "enum": ["PRODUIT","SERVICE","REMISE" ]},
                                "description": {"type": "string"},
                                "quantite": {"type": "number"},
                                "prix_unitaire": {"type": "number"},
                            },
                            "required": ["description", "quantite", "prix_unitaire"],
                        },
                    },
                },
                "required": ["client", "matricule_fiscal", "adresse_client",
                             "date_facture", "elements"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "suggerer_categorie_depense",
            "description": (
                "Suggère une catégorie pour une dépense, basée sur l'historique "
                "du fournisseur ou des mots-clés dans la description. Résout le "
                "fournisseur par nom côté backend (même pattern que "
                "relancer_client et mettre_a_jour_email_client) : transmets le "
                "nom du fournisseur tel que fourni par l'utilisateur, la recherche "
                "floue et la désambiguïsation sont gérées côté backend. "
                "Lecture seule : ne crée ni ne modifie aucune dépense."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "fournisseur": {
                        "type": "string",
                        "description": "Nom du fournisseur (tel que donné par l'utilisateur)",
                    },
                    "description": {
                        "type": "string",
                        "description": "Description de la dépense, utilisée pour affiner "
                                        "la suggestion si aucun historique n'existe",
                    },
                },
                "required": ["fournisseur"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "creer_depense",
            "description": (
                "Crée une nouvelle dépense pour un fournisseur donné. Résout le "
                "fournisseur par nom côté backend (même pattern que relancer_client "
                "et mettre_a_jour_email_client) : transmets le nom du fournisseur "
                "tel que fourni par l'utilisateur, ne le devine jamais. "
                "La catégorie (categorie_nom) est elle aussi transmise par nom : si "
                "elle correspond à une catégorie existante elle est réutilisée, sinon "
                "elle est créée automatiquement côté backend. Si categorie_nom n'est "
                "pas fourni, préfère appeler d'abord suggerer_categorie_depense pour "
                "proposer une catégorie à l'utilisateur et obtenir sa confirmation "
                "avant de créer la dépense. Action à impact réel : nécessite "
                "confirmation avant exécution. Ne jamais annoncer qu'une dépense est "
                "enregistrée sans avoir réellement appelé cet outil avec succès."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "fournisseur": {
                        "type": "string",
                        "description": "Nom du fournisseur (tel que donné par l'utilisateur)",
                    },
                    "description": {
                        "type": "string",
                        "description": "Description de la dépense (ex. 'papier et cartouches d'imprimante')",
                    },
                    "montant": {
                        "type": "number",
                        "description": "Montant de la dépense, donné explicitement par l'utilisateur",
                    },
                    "date": {
                        "type": "string",
                        "description": "Date de la dépense (format JJ/MM/AAAA). Si absente, le backend utilise la date du jour",
                    },
                    "categorie_nom": {
                        "type": "string",
                        "description": "Nom de la catégorie à utiliser ou créer, tel que confirmé par "
                                        "l'utilisateur (ex. via suggerer_categorie_depense). Optionnel : "
                                        "si absent, le backend tente de déduire une catégorie automatiquement.",
                    },
                },
                "required": ["fournisseur", "description", "montant"],
            },
        },
    },    
    {
        "type": "function",
        "function": {
            "name": "relancer_client",
            "description": "Envoie une relance à un client pour un impayé. Action à impact réel : nécessite confirmation.",
            "parameters": {
                "type": "object",
                "properties": {
                    "client": {"type": "string", "description": "Nom du client à relancer"},
                },
                "required": ["client"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "rapprocher_paiement_auto",
            "description": (
                "Analyse le contenu d'un relevé bancaire CSV (déjà importé par "
                "l'utilisateur) et propose automatiquement des correspondances "
                "avec les factures ouvertes (impayées, partiellement payées ou "
                "en retard), en comparant montant (±2%) et date. "
                "NE MODIFIE RIEN : retourne uniquement des propositions à valider "
                "par l'utilisateur. Utilise cet outil quand l'utilisateur demande "
                "d'analyser ou de rapprocher un relevé bancaire qu'il vient "
                "d'importer dans la conversation."
            ),
                "parameters": {
                "type": "object",
                "properties": {},
                "required": [],
            },
        },
    },
        {
        "type": "function",
        "function": {
            "name": "rapprocher_paiement",
            "description": (
                "Enregistre un paiement rapproché sur une facture, après "
                "confirmation de l'utilisateur. À utiliser uniquement après "
                "que l'utilisateur a choisi une proposition retournée par "
                "rapprocher_paiement_auto : facture_id (le champ "
                "document.id de la proposition choisie) et montant doivent "
                "correspondre exactement à cette proposition, ne jamais "
                "les deviner. Action à impact réel : nécessite confirmation."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "facture_id": {
                        "type": "integer",
                        "description": "ID de la facture à rapprocher (champ document.id d'une proposition de rapprocher_paiement_auto)",
                    },
                    "montant": {
                        "type": "number",
                        "description": "Montant du paiement",
                    },
                    "methode": {
                        "type": "string",
                        "description": "Méthode de paiement",
                        "enum": ["CB", "CHEQUE", "VIREMENT", "ESPECES"],
                    },
                    "reference": {
                        "type": "string",
                        "description": "Référence libre du paiement (ex. numéro de virement), optionnelle",
                    },
                },
                "required": ["facture_id", "montant", "methode"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "resumer_finances",
            "description": "Donne un résumé de la situation financière de l'utilisateur sur une période. Lecture seule, pas de confirmation nécessaire.",
            "parameters": {
                "type": "object",
                "properties": {
                    "periode": {"type": "string", "description": "Période concernée (ex. ce mois-ci, le mois dernier)"},
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "mettre_a_jour_email_client",
            "description": (
                "Met à jour l'adresse email d'un client existant. "
                "Résout le client par nom côté backend (même pattern que "
                "relancer_client et creer_facture) : transmets le nom du client "
                "tel que fourni par l'utilisateur, la recherche floue et la "
                "désambiguïsation sont gérées côté backend."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "client": {
                        "type": "string",
                        "description": "Nom du client (personne ou société), tel que donné par l'utilisateur",
                    },
                    "email": {
                        "type": "string",
                        "description": "Nouvelle adresse email du client, donnée explicitement par l'utilisateur",
                    },
                },
                "required": ["client", "email"],
            },
        },
    },
]

# Outils dont l'exécution a un impact réel et nécessite donc une confirmation
# explicite de l'utilisateur avant d'être exécutés (voir main.py).
OUTILS_A_CONFIRMER = {"creer_facture", "relancer_client", "mettre_a_jour_email_client", "rapprocher_paiement","creer_depense"}
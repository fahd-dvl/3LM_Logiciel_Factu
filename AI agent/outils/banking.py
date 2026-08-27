"""
banking.py
------------
Module d'import et de rapprochement bancaire (CSV).

Trois briques, conformes aux sous-tâches du cahier des charges :
  1. parse_csv_bank_statement(file_path)  -> list[Transaction]
  2. matching_engine(transactions, documents) -> list[Matching]
  3. rapprocher_paiement_auto(...)  -> outil exposé à l'agent, PROPOSE
     uniquement (ne modifie jamais rien en base sans confirmation
     explicite de l'utilisateur, gérée dans main.py comme pour les
     autres outils sensibles).

"""

import base64
import csv
import io
import logging
import unicodedata
from dataclasses import dataclass, field
from datetime import date, datetime
from pathlib import Path

from .backend_api import call_backend_api

logger = logging.getLogger("outils.banking")


# ---------------------------------------------------------------------------
# 1. Parsing CSV
# ---------------------------------------------------------------------------

@dataclass
class Transaction:
    date: date
    montant: float
    libelle: str
    reference: str | None = None
    ligne_source: int = 0  # numéro de ligne dans le CSV, pour retrouver l'origine en cas d'erreur


COLONNES_ATTENDUES = {"date", "montant", "libelle"}

# Formats de date acceptés, essayés dans l'ordre.
FORMATS_DATE = ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y")


def _normaliser_entete(nom_colonne: str) -> str:
    """
    Normalise un nom de colonne pour la comparaison : minuscules, sans
    accents, sans espaces superflus. Permet d'accepter "Libellé",
    "LIBELLE", " libellé " etc. comme équivalents de "libelle".
    """
    sans_accents = unicodedata.normalize("NFKD", nom_colonne).encode(
        "ascii", "ignore"
    ).decode("ascii")
    return sans_accents.strip().lower()


def _parser_montant(valeur: str) -> float:
    """
    Parse un montant qui peut être écrit avec une virgule (format FR,
    ex. "1 234,56") ou un point (format international, ex. "1234.56"),
    avec ou sans espaces/symbole monétaire.
    """
    nettoye = valeur.strip().replace(" ", "").replace("€", "").replace("DT", "")
    # Si une virgule ET un point sont présents, la virgule est un séparateur
    # de milliers (format US) -> on la retire. Sinon, une virgule seule est
    # un séparateur décimal (format FR) -> on la convertit en point.
    if "," in nettoye and "." in nettoye:
        nettoye = nettoye.replace(",", "")
    else:
        nettoye = nettoye.replace(",", ".")
    return float(nettoye)


def _parser_date(valeur: str) -> date:
    valeur = valeur.strip()
    for fmt in FORMATS_DATE:
        try:
            return datetime.strptime(valeur, fmt).date()
        except ValueError:
            continue
    raise ValueError(f"Format de date non reconnu : '{valeur}'")


def _parser_csv_depuis_fileobj(f, source_label: str = "fichier") -> list[Transaction]:
    """
    Logique de parsing partagée, indépendante de l'origine des données
    (fichier disque ou contenu en mémoire) : `f` est n'importe quel objet
    texte itérable ligne par ligne (fichier ouvert ou io.StringIO).
    """
    echantillon = f.read(2048)
    f.seek(0)
    try:
        dialecte = csv.Sniffer().sniff(echantillon, delimiters=",;")
    except csv.Error:
        dialecte = csv.excel

    lecteur = csv.DictReader(f, dialect=dialecte)

    if lecteur.fieldnames is None:
        raise ValueError(f"Le {source_label} est vide ou illisible.")

    entetes_normalisees = {
        _normaliser_entete(nom): nom for nom in lecteur.fieldnames
    }

    colonnes_manquantes = COLONNES_ATTENDUES - set(entetes_normalisees.keys())
    if colonnes_manquantes:
        raise ValueError(
            f"Colonnes manquantes dans le CSV : {sorted(colonnes_manquantes)}. "
            f"Colonnes trouvées : {lecteur.fieldnames}"
        )

    col_date = entetes_normalisees["date"]
    col_montant = entetes_normalisees["montant"]
    col_libelle = entetes_normalisees["libelle"]
    col_reference = entetes_normalisees.get("reference") or entetes_normalisees.get("ref")

    transactions: list[Transaction] = []
    lignes_ignorees = 0
    numero_ligne = 1

    for numero_ligne, ligne in enumerate(lecteur, start=2):
        try:
            transactions.append(
                Transaction(
                    date=_parser_date(ligne[col_date]),
                    montant=_parser_montant(ligne[col_montant]),
                    libelle=ligne[col_libelle].strip(),
                    reference=ligne[col_reference].strip() if col_reference else None,
                    ligne_source=numero_ligne,
                )
            )
        except (ValueError, KeyError) as e:
            logger.warning(
                "Ligne %d ignorée (illisible) : %s -- erreur : %s",
                numero_ligne, ligne, e,
            )
            lignes_ignorees += 1
            continue

    if lignes_ignorees:
        logger.info(
            "%d ligne(s) ignorée(s) sur %d lors du parsing du CSV.",
            lignes_ignorees, numero_ligne - 1,
        )

    if not transactions:
        raise ValueError(
            "Aucune transaction valide trouvée dans le CSV "
            f"({lignes_ignorees} ligne(s) ignorée(s) car illisibles)."
        )

    return transactions


def parse_csv_bank_statement(file_path: str) -> list[Transaction]:
    """
    Lit un relevé bancaire CSV DEPUIS LE DISQUE (mode terminal/legacy) et
    retourne une liste de Transaction. Conservé pour le mode CLI.
    """
    chemin = Path(file_path)
    if not chemin.exists():
        raise ValueError(f"Fichier introuvable : {file_path}")

    with chemin.open("r", encoding="utf-8-sig", newline="") as f:
        return _parser_csv_depuis_fileobj(f, source_label="fichier")


def parse_csv_bank_statement_from_text(contenu: str) -> list[Transaction]:
    """
    Lit un relevé bancaire CSV depuis une string déjà en mémoire (mode web :
    le fichier n'existe jamais sur le disque du serveur agent). Utilise
    io.StringIO pour réutiliser exactement la même logique de parsing que
    la version fichier.
    """
    with io.StringIO(contenu) as f:
        return _parser_csv_depuis_fileobj(f, source_label="contenu CSV")


# ---------------------------------------------------------------------------
# 2. Moteur de rapprochement
# ---------------------------------------------------------------------------

@dataclass
class DocumentARapprocher:
    """
    Représente un document financier à rapprocher (facture pour l'instant).

    Utilise une PÉRIODE [date_emission, date_echeance] plutôt qu'une seule
    date de référence : un paiement peut légitimement arriver n'importe
    quand entre l'émission et l'échéance (parfois plusieurs semaines
    d'écart), donc comparer à une seule date avec ±3 jours de tolérance
    ferait manquer des correspondances valides. Voir _ecart_jours_periode().
    """
    id: int
    type: str  # "facture" (seul type supporté actuellement, voir NOTE en tête de fichier)
    montant: float
    date_emission: date
    date_echeance: date
    reference: str  # ex. numéro de facture
    libelle: str  # ex. nom du client, pour affichage humain


@dataclass
class Matching:
    transaction: Transaction
    document: DocumentARapprocher
    score: float  # 0 (aucune confiance) à 100 (correspondance parfaite)
    ecart_montant_pct: float
    ecart_jours: int


SEUIL_ECART_MONTANT_PCT = 2.0  # tolérance : montant ± 2%
SEUIL_ECART_JOURS = 3  # tolérance : date ± 3 jours autour de la période [émission, échéance]

# Poids utilisés pour combiner les deux écarts en un score de confiance
# unique. L'écart de montant pèse plus lourd (x20/point de %) que l'écart
# de jours (x5/jour) : un montant qui ne correspond pas est un signal bien
# plus fort qu'un simple décalage de traitement bancaire.
POIDS_ECART_MONTANT = 20
POIDS_ECART_JOURS = 5


def _calculer_score(ecart_montant_pct: float, ecart_jours: int) -> float:
    """
    Combine les deux écarts en un score de confiance 0-100.
    100 = correspondance exacte (montant et date identiques).
    Décroît linéairement avec chaque écart, borné à 0.
    """
    score = 100 - (ecart_montant_pct * POIDS_ECART_MONTANT) - (ecart_jours * POIDS_ECART_JOURS)
    return round(max(0.0, min(100.0, score)), 1)


def _ecart_jours_periode(date_transaction: date, date_emission: date, date_echeance: date) -> int:
    """
    Écart en jours entre une transaction et la période [date_emission,
    date_echeance] d'un document : 0 si la transaction tombe dans cette
    période (un paiement à n'importe quel moment entre émission et
    échéance est une correspondance parfaite du point de vue de la date),
    sinon la distance à la borne la plus proche.
    """
    if date_emission <= date_transaction <= date_echeance:
        return 0
    if date_transaction < date_emission:
        return (date_emission - date_transaction).days
    return (date_transaction - date_echeance).days


def matching_engine(
    transactions: list[Transaction],
    factures_depenses_backend: list[DocumentARapprocher],
) -> list[Matching]:
    """
    Compare chaque transaction à chaque document (facture/dépense) et
    retourne les correspondances plausibles : écart de montant <= 2% ET
    transaction dans la période [émission, échéance] du document (± 3
    jours de tolérance au-delà de cette période). Le score de confiance
    combine les deux écarts (100 = correspondance exacte, décroissant
    selon les écarts, voir _calculer_score()).

    Ne modifie rien : retourne uniquement des propositions, triées par
    score décroissant. Une même transaction peut apparaître dans
    plusieurs Matching si plusieurs documents sont plausibles -- c'est
    volontaire, pour laisser l'utilisateur choisir en cas d'ambiguïté
    plutôt que de décider silencieusement à sa place.
    """
    resultats: list[Matching] = []

    for t in transactions:
        for d in factures_depenses_backend:
            if d.montant == 0:
                continue  # évite une division par zéro, document sans montant exploitable

            ecart_montant_pct = abs(t.montant - d.montant) / abs(d.montant) * 100
            ecart_jours = _ecart_jours_periode(t.date, d.date_emission, d.date_echeance)

            if ecart_montant_pct > SEUIL_ECART_MONTANT_PCT:
                continue
            if ecart_jours > SEUIL_ECART_JOURS:
                continue

            resultats.append(
                Matching(
                    transaction=t,
                    document=d,
                    score=_calculer_score(ecart_montant_pct, ecart_jours),
                    ecart_montant_pct=round(ecart_montant_pct, 2),
                    ecart_jours=ecart_jours,
                )
            )

    resultats.sort(key=lambda m: m.score, reverse=True)
    return resultats


# ---------------------------------------------------------------------------
# Récupération des documents à rapprocher depuis le backend
# ---------------------------------------------------------------------------

STATUTS_FACTURES_OUVERTES = ("ENVOYEE", "PARTIELLEMENT_PAYEE", "EN_RETARD")


def get_documents_a_rapprocher() -> list[DocumentARapprocher]:
    """
    Récupère les factures encore ouvertes (non totalement payées) depuis
    le backend, pour servir de base au rapprochement.

    NOTE : ne récupère que des factures (voir NOTE en tête de fichier
    sur l'absence de modèle Depense côté backend actuellement).
    """
    documents: list[DocumentARapprocher] = []

    for statut in STATUTS_FACTURES_OUVERTES:
        result = call_backend_api("GET", "/factures", params={"statut": statut})
        if not result["success"]:
            logger.warning(
                "Impossible de récupérer les factures au statut %s : %s",
                statut, result["message"],
            )
            continue

        for f in result["data"] or []:
            try:
                documents.append(
                    DocumentARapprocher(
                        id=f["id"],
                        type="facture",
                        montant=float(f["total_ttc"]),
                        date_emission=datetime.fromisoformat(
                            f["date_emission"].replace("Z", "+00:00")
                        ).date(),
                        date_echeance=datetime.fromisoformat(
                            f["date_echeance"].replace("Z", "+00:00")
                        ).date(),
                        reference=f["numero"],
                        libelle=f"Facture {f['numero']}",
                    )
                )
            except (KeyError, ValueError) as e:
                logger.warning("Facture ignorée (données incomplètes) : %s -- %s", f, e)

    return documents


# ---------------------------------------------------------------------------
# 3. Outil exposé à l'agent : PROPOSE seulement, ne modifie rien
# ---------------------------------------------------------------------------

def rapprocher_paiement_auto(
    contenu_csv_base64: str | None = None,
    chemin_csv: str | None = None,
) -> dict:
    """
    Outil appelé par l'agent : analyse un relevé bancaire CSV et exécute le
    rapprochement automatique contre les factures ouvertes.

    Mode web (nouveau) : `contenu_csv_base64` contient le CSV encodé en
    base64, injecté par main.py depuis la session (jamais fourni par le
    LLM lui-même -- voir tools_schema.py, qui n'expose plus ce paramètre
    au modèle).
    Mode terminal (legacy) : `chemin_csv` pointe vers un fichier sur disque.

    NE MODIFIE JAMAIS RIEN EN BASE. L'application effective d'un
    rapprochement (création du Paiement correspondant) doit passer par
    l'outil existant `rapprocher_paiement`, déjà soumis à confirmation
    dans main.py (voir OUTILS_A_CONFIRMER), une fois que l'utilisateur a
    choisi quelle proposition valider.
    """
    try:
        if contenu_csv_base64:
            try:
                contenu = base64.b64decode(contenu_csv_base64).decode("utf-8-sig")
            except (ValueError, UnicodeDecodeError) as e:
                return {
                    "status": "erreur",
                    "message": f"Fichier CSV illisible (encodage invalide) : {e}",
                    "données": None,
                }
            transactions = parse_csv_bank_statement_from_text(contenu)
        elif chemin_csv:
            transactions = parse_csv_bank_statement(chemin_csv)
        else:
            return {
                "status": "erreur",
                "message": (
                    "Aucun relevé bancaire n'a été importé. Demande à "
                    "l'utilisateur d'importer d'abord son fichier CSV via "
                    "le bouton d'import, puis réessaie."
                ),
                "données": None,
            }
    except ValueError as e:
        return {
            "status": "erreur",
            "message": f"Échec de lecture du relevé bancaire : {e}",
            "données": None,
        }

    documents = get_documents_a_rapprocher()
    if not documents:
        return {
            "status": "succès",
            "message": (
                f"{len(transactions)} transaction(s) lues, mais aucune facture "
                "ouverte trouvée à rapprocher."
            ),
            "données": [],
        }

    matchings = matching_engine(transactions, documents)

    propositions = [
        {
            "transaction": {
                "date": m.transaction.date.isoformat(),
                "montant": m.transaction.montant,
                "libelle": m.transaction.libelle,
                "ligne_source": m.transaction.ligne_source,
            },
            "document": {
                "type": m.document.type,
                "id": m.document.id,
                "reference": m.document.reference,
                "libelle": m.document.libelle,
                "montant": m.document.montant,
                "date_emission": m.document.date_emission.isoformat(),
                "date_echeance": m.document.date_echeance.isoformat(),
            },
            "score_confiance": m.score,
            "ecart_montant_pct": m.ecart_montant_pct,
            "ecart_jours": m.ecart_jours,
        }
        for m in matchings
    ]

    return {
        "status": "succès",
        "message": (
            f"{len(transactions)} transaction(s) lues, {len(propositions)} "
            "correspondance(s) proposée(s). Aucune n'a été appliquée -- "
            "confirmez celle(s) à valider avant toute action."
        ),
        "données": propositions,
    }
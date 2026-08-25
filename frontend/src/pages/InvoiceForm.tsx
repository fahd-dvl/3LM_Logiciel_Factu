import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "../components/ui/card";

import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";

import {
  Plus,
  Trash2,
  Save,
  ArrowLeft,
  Calculator,
  AlertCircle,
} from "lucide-react";

import { formatCurrency } from "../lib/utils";

import {
  invoicesApi,
  clientsApi,
  productsApi,
  Client,
  Product,
  Invoice,
  FactureLignePayload,
} from "../lib/api";

type ModePaiement = "CB" | "CHEQUE" | "VIREMENT" | "ESPECES";

interface FormInvoiceLine {
  id: string;

  isRemise: boolean;

  // Ligne catalogue
  produitId: number | null;
  descriptionOverride: string;

  // Ligne remise
  remiseDescription: string;
  remiseMontant: number;
  remiseTva: number;

  // Commun
  quantity: number;
}

// ============================================
// NOUVELLE LIGNE
// ============================================

const nouvelleLigneCatalogue = (): FormInvoiceLine => ({
  id:
    crypto.randomUUID?.() ?? Date.now().toString() + Math.random().toString(36),

  isRemise: false,

  produitId: null,
  descriptionOverride: "",

  remiseDescription: "",
  remiseMontant: 0,
  remiseTva: 0,

  quantity: 1,
});

// ============================================
// UTILITAIRES
// ============================================

const arrondir2 = (n: number) => Math.round(n * 100) / 100;

const versNombre = (val: unknown): number => {
  if (typeof val === "number") {
    return isNaN(val) ? 0 : val;
  }

  if (typeof val === "string") {
    const n = parseFloat(val.replace(",", "."));

    return isNaN(n) ? 0 : n;
  }

  return 0;
};

// ============================================
// COMPONENT
// ============================================

export default function InvoiceForm() {
  const navigate = useNavigate();

  const { id } = useParams();

  const isEditing = !!id;

  // ==========================================
  // FORM DATA
  // ==========================================

  const [formData, setFormData] = useState({
    client: "",

    dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0],

    modePaiement: "" as ModePaiement | "",
  });

  // ==========================================
  // LIGNES
  // ==========================================

  const [lines, setLines] = useState<FormInvoiceLine[]>([
    nouvelleLigneCatalogue(),
  ]);

  // ==========================================
  // DONNEES
  // ==========================================

  const [clients, setClients] = useState<Client[]>([]);

  const [products, setProducts] = useState<Product[]>([]);

  // ==========================================
  // ETAT
  // ==========================================

  const [loading, setLoading] = useState(isEditing);

  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState<string | null>(null);

  // ==========================================
  // INITIALISATION
  // ==========================================

  useEffect(() => {
    const init = async () => {
      await Promise.all([loadClients(), loadProducts()]);

      if (isEditing && id) {
        await loadInvoice(id);
      }

      setLoading(false);
    };

    init();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isEditing]);

  // ==========================================
  // LOAD CLIENTS
  // ==========================================

  const loadClients = async () => {
    try {
      const data = await clientsApi.getAll();

      setClients(data);
    } catch (err) {
      console.error("Failed to load clients:", err);

      setError("Impossible de charger la liste des clients.");
    }
  };

  // ==========================================
  // LOAD PRODUCTS
  // ==========================================

  const loadProducts = async () => {
    try {
      const data = await productsApi.getAll();

      setProducts(data);
    } catch (err) {
      console.error("Failed to load products:", err);

      setError("Impossible de charger le catalogue de produits/services.");
    }
  };

  // ==========================================
  // LOAD INVOICE
  // ==========================================

  const loadInvoice = async (invoiceId: string) => {
    try {
      const invoice: Invoice = await invoicesApi.getById(parseInt(invoiceId));

      setFormData({
        client: invoice.client_id.toString(),

        dueDate: invoice.date_echeance.split("T")[0],

        modePaiement: invoice.mode_paiement ?? "",
      });

      const lignesExistantes = invoice.facture_ligne ?? [];

      if (lignesExistantes.length > 0) {
        setLines(
          lignesExistantes.map((l) => {
            const estRemise = l.type_ligne === "REMISE";

            return {
              id: l.id.toString(),

              isRemise: estRemise,

              produitId: estRemise ? null : (l.produit_id ?? null),

              descriptionOverride:
                !estRemise && l.produit_id
                  ? ""
                  : !estRemise
                    ? l.description
                    : "",

              remiseDescription: estRemise ? l.description : "",

              remiseMontant: estRemise
                ? Math.abs(Number(l.prix_unitaire_ht))
                : 0,

              remiseTva: estRemise ? Number(l.taux_tva) : 0,

              quantity: Number(l.quantite),
            };
          }),
        );
      }
    } catch (err) {
      console.error("Failed to load invoice:", err);

      setError("Impossible de charger cette facture.");
    }
  };

  // ==========================================
  // CLIENT CHANGE
  // ==========================================

  const handleClientChange = (clientId: string) => {
    /*
     * IMPORTANT :
     *
     * Le client ne détermine PAS :
     * - le pays fiscal
     * - la devise
     * - la TVA
     *
     * Ces éléments sont déterminés
     * côté backend depuis l'entreprise active.
     */

    setFormData({
      ...formData,
      client: clientId,
    });
  };

  // ==========================================
  // ADD LINE
  // ==========================================

  const addLine = () => {
    setLines([...lines, nouvelleLigneCatalogue()]);
  };

  // ==========================================
  // REMOVE LINE
  // ==========================================

  const removeLine = (lineId: string) => {
    if (lines.length === 1) {
      setError("Vous devez avoir au moins une ligne.");

      return;
    }

    setLines(lines.filter((line) => line.id !== lineId));
  };

  // ==========================================
  // UPDATE LINE
  // ==========================================

  const updateLine = (
    lineId: string,
    field: keyof FormInvoiceLine,
    value: string | number | boolean | null,
  ) => {
    setLines(
      lines.map((line) =>
        line.id === lineId
          ? {
              ...line,
              [field]: value,
            }
          : line,
      ),
    );
  };

  // ==========================================
  // TOGGLE REMISE
  // ==========================================

  const toggleRemise = (lineId: string, isRemise: boolean) => {
    setLines(
      lines.map((line) =>
        line.id === lineId
          ? {
              ...line,

              isRemise,

              produitId: isRemise ? null : line.produitId,

              descriptionOverride: isRemise ? "" : line.descriptionOverride,

              remiseDescription: isRemise ? line.remiseDescription : "",

              remiseMontant: isRemise ? line.remiseMontant : 0,

              remiseTva: isRemise ? line.remiseTva : 0,
            }
          : line,
      ),
    );
  };

  // ==========================================
  // GET PRODUCT
  // ==========================================

  const getProduit = (produitId: number | null): Product | undefined => {
    if (!produitId) {
      return undefined;
    }

    return products.find((p) => p.id === produitId);
  };

  // ==========================================
  // CALCULATE LINE
  // ==========================================

  const calculerLigne = (line: FormInvoiceLine) => {
    // ----------------------------------------
    // REMISE
    // ----------------------------------------

    if (line.isRemise) {
      const prixNegatif = -Math.abs(line.remiseMontant);

      const ht = arrondir2(line.quantity * prixNegatif);

      const tva = arrondir2((ht * line.remiseTva) / 100);

      return {
        produit: undefined as Product | undefined,

        prixUnitaire: prixNegatif,

        taux: line.remiseTva,

        ht,

        tva,

        ttc: ht + tva,
      };
    }

    // ----------------------------------------
    // PRODUIT
    // ----------------------------------------

    const produit = getProduit(line.produitId);

    const prixUnitaire = produit ? versNombre(produit.prix_unitaire_ht) : 0;

    /*
     * Le taux de TVA vient du produit.
     *
     * Le frontend ne permet donc pas
     * de modifier le taux pour une ligne
     * catalogue.
     */
    const taux = produit?.taux_tva ? versNombre(produit.taux_tva.taux) : 0;

    const ht = arrondir2(line.quantity * prixUnitaire);

    const tva = arrondir2((ht * taux) / 100);

    return {
      produit,

      prixUnitaire,

      taux,

      ht,

      tva,

      ttc: ht + tva,
    };
  };

  // ==========================================
  // VALIDATE LINE
  // ==========================================

  const ligneInvalide = (line: FormInvoiceLine): string | null => {
    if (line.quantity <= 0) {
      return "La quantité doit être supérieure à 0.";
    }

    // ----------------------------------------
    // REMISE
    // ----------------------------------------

    if (line.isRemise) {
      if (!line.remiseDescription.trim()) {
        return "Une remise doit avoir une description.";
      }

      if (line.remiseMontant <= 0) {
        return "Le montant de la remise doit être supérieur à 0.";
      }

      if (line.remiseTva < 0) {
        return "Le taux de TVA ne peut pas être négatif.";
      }

      return null;
    }

    // ----------------------------------------
    // PRODUIT
    // ----------------------------------------

    if (!line.produitId) {
      return "Sélectionnez un produit ou service pour cette ligne.";
    }

    const product = getProduit(line.produitId);

    if (!product) {
      return "Produit/service introuvable.";
    }

    if (!product.actif) {
      return "Ce produit est inactif. Veuillez en sélectionner un autre.";
    }

    return null;
  };

  // ==========================================
  // TOTALS
  // ==========================================

  const calculateSubtotal = () =>
    arrondir2(lines.reduce((sum, line) => sum + calculerLigne(line).ht, 0));

  const calculateTVA = () =>
    arrondir2(lines.reduce((sum, line) => sum + calculerLigne(line).tva, 0));

  const calculateTotal = () => arrondir2(calculateSubtotal() + calculateTVA());

  // ==========================================
  // SUBMIT
  // ==========================================

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    setError(null);

    // ----------------------------------------
    // CLIENT
    // ----------------------------------------

    if (!formData.client) {
      setError("Veuillez sélectionner un client.");

      return;
    }

    // ----------------------------------------
    // DATE
    // ----------------------------------------

    if (!formData.dueDate) {
      setError("Veuillez sélectionner une date d'échéance.");

      return;
    }

    // ----------------------------------------
    // LIGNES
    // ----------------------------------------

    const invalidLines: string[] = [];

    for (let i = 0; i < lines.length; i++) {
      const messageErreur = ligneInvalide(lines[i]);

      if (messageErreur) {
        invalidLines.push(`Ligne ${i + 1}: ${messageErreur}`);
      }
    }

    if (invalidLines.length > 0) {
      setError(`Erreurs de validation:\n${invalidLines.join("\n")}`);

      return;
    }

    // ========================================
    // CONSTRUCTION DES LIGNES
    // ========================================

    const lignes: FactureLignePayload[] = lines.map((line) => {
      // ------------------------------------
      // REMISE
      // ------------------------------------

      if (line.isRemise) {
        return {
          type_ligne: "REMISE",

          description: line.remiseDescription.trim(),

          quantite: line.quantity,

          /*
           * Le frontend affiche une remise
           * positive à l'utilisateur.
           *
           * Le backend reçoit une valeur négative.
           */
          prix_unitaire_ht: -Math.abs(line.remiseMontant),

          taux_tva: line.remiseTva,
        };
      }

      // ------------------------------------
      // PRODUIT / SERVICE
      // ------------------------------------

      return {
        produit_id: line.produitId as number,

        description: line.descriptionOverride.trim() || undefined,

        quantite: line.quantity,
      };
    });

    // ========================================
    // PAYLOAD FINAL
    // ========================================

    /*
     * IMPORTANT :
     *
     * On n'envoie PAS :
     *
     * - pays_id
     * - devise
     *
     * Le backend doit les déterminer
     * depuis l'entreprise active.
     */

    const payload = {
      client_id: parseInt(formData.client),

      date_echeance: formData.dueDate,

      mode_paiement: formData.modePaiement || undefined,

      lignes,
    };

    console.log("Payload facture envoyé:", payload);

    // ========================================
    // ENVOI
    // ========================================

    setSubmitting(true);

    try {
      if (isEditing && id) {
        await invoicesApi.update(parseInt(id), payload);
      } else {
        await invoicesApi.create(payload);
      }

      navigate("/invoices");
    } catch (err: any) {
      console.error("Failed to save invoice:", err);

      /*
       * On récupère le message du backend
       * lorsqu'il existe.
       *
       * Cela permet de voir la vraie cause
       * du HTTP 400 au lieu d'afficher
       * seulement "Échec..."
       */

      const backendMessage = err?.response?.data?.message;

      if (Array.isArray(backendMessage)) {
        setError(backendMessage.join("\n"));
      } else if (typeof backendMessage === "string") {
        setError(backendMessage);
      } else {
        setError(
          "Échec de l'enregistrement de la facture. Veuillez réessayer.",
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  // ==========================================
  // LOADING
  // ==========================================

  if (loading) {
    return (
      <div className="p-8 text-gray-500 dark:text-gray-400">
        Chargement de la facture...
      </div>
    );
  }

  // ==========================================
  // RENDER
  // ==========================================

  return (
    <div className="space-y-6">
      {/* ======================================
          HEADER
      ====================================== */}

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button
            variant="outline"
            size="icon"
            onClick={() => navigate("/invoices")}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>

          <div>
            <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">
              {isEditing ? "Modifier la facture" : "Nouvelle facture"}
            </h1>

            <p className="text-gray-500 dark:text-gray-400 mt-1">
              {isEditing
                ? "Modifiez les détails de la facture"
                : "Créez une nouvelle facture"}
            </p>
          </div>
        </div>

        <Button onClick={handleSubmit} disabled={submitting}>
          <Save className="h-4 w-4 mr-2" />

          {submitting ? "Enregistrement..." : "Enregistrer"}
        </Button>
      </div>

      {/* ======================================
          ERROR
      ====================================== */}

      {error && (
        <div className="flex items-start gap-2 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg whitespace-pre-line">
          <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-400 mt-0.5 flex-shrink-0" />

          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        </div>
      )}

      {/* ======================================
          FORM
      ====================================== */}

      <form onSubmit={handleSubmit}>
        <div className="grid gap-6 lg:grid-cols-3">
          {/* ==================================
              LEFT
          ================================== */}

          <div className="lg:col-span-2 space-y-6">
            {/* =================================
                GENERAL INFORMATION
            ================================= */}

            <Card className="border-gray-200 dark:border-gray-700">
              <CardHeader>
                <CardTitle className="text-gray-900 dark:text-gray-100">
                  Informations générales
                </CardTitle>
              </CardHeader>

              <CardContent>
                <div className="grid gap-4 md:grid-cols-2">
                  {/* CLIENT */}

                  <div className="space-y-2 md:col-span-2">
                    <Label
                      htmlFor="client"
                      className="text-gray-900 dark:text-gray-100"
                    >
                      Client
                    </Label>

                    <select
                      id="client"
                      value={formData.client}
                      onChange={(e) => handleClientChange(e.target.value)}
                      required
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                    >
                      <option value="">Sélectionner un client</option>

                      {clients.map((client) => (
                        <option key={client.id} value={client.id}>
                          {client.nom}{" "}
                          {client.prenom ? `- ${client.prenom}` : ""}{" "}
                          {client.raison_sociale
                            ? `(${client.raison_sociale})`
                            : ""}
                        </option>
                      ))}
                    </select>

                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Le pays fiscal, la devise et la TVA sont déterminés
                      automatiquement selon l'entreprise.
                    </p>
                  </div>

                  {/* DATE */}

                  <div className="space-y-2">
                    <Label
                      htmlFor="dueDate"
                      className="text-gray-900 dark:text-gray-100"
                    >
                      Date d'échéance
                    </Label>

                    <Input
                      id="dueDate"
                      type="date"
                      value={formData.dueDate}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          dueDate: e.target.value,
                        })
                      }
                      required
                      className="bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100"
                    />
                  </div>

                  {/* MODE PAIEMENT */}

                  <div className="space-y-2">
                    <Label
                      htmlFor="modePaiement"
                      className="text-gray-900 dark:text-gray-100"
                    >
                      Mode de paiement
                    </Label>

                    <select
                      id="modePaiement"
                      value={formData.modePaiement}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          modePaiement: e.target.value as ModePaiement | "",
                        })
                      }
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                    >
                      <option value="">Non défini</option>

                      <option value="CB">Carte bancaire</option>

                      <option value="CHEQUE">Chèque</option>

                      <option value="VIREMENT">Virement</option>

                      <option value="ESPECES">Espèces</option>
                    </select>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* =================================
                LIGNES
            ================================= */}

            <Card className="border-gray-200 dark:border-gray-700">
              <CardHeader>
                <CardTitle className="text-gray-900 dark:text-gray-100">
                  Lignes de facturation
                </CardTitle>
              </CardHeader>

              <CardContent>
                <div className="space-y-4">
                  {lines.map((line) => {
                    const { produit, prixUnitaire, taux, ttc } =
                      calculerLigne(line);

                    const messageErreurLigne = ligneInvalide(line);

                    return (
                      <div
                        key={line.id}
                        className="border border-gray-200 dark:border-gray-700 rounded-lg p-4 space-y-4"
                      >
                        {/* TYPE */}

                        <div className="flex items-center gap-4">
                          <label className="flex items-center gap-2 text-sm text-gray-900 dark:text-gray-100">
                            <input
                              type="radio"
                              checked={!line.isRemise}
                              onChange={() => toggleRemise(line.id, false)}
                            />
                            Produit / Service
                          </label>

                          <label className="flex items-center gap-2 text-sm text-gray-900 dark:text-gray-100">
                            <input
                              type="radio"
                              checked={line.isRemise}
                              onChange={() => toggleRemise(line.id, true)}
                            />
                            Remise
                          </label>
                        </div>

                        <div className="flex items-start justify-between gap-2">
                          {/* ===================
                              PRODUIT
                          =================== */}

                          {!line.isRemise ? (
                            <div className="grid gap-4 flex-1 md:grid-cols-4">
                              {/* PRODUIT */}

                              <div className="space-y-2 md:col-span-2">
                                <Label className="text-gray-900 dark:text-gray-100">
                                  Produit / Service
                                </Label>

                                <select
                                  value={line.produitId ?? ""}
                                  onChange={(e) =>
                                    updateLine(
                                      line.id,
                                      "produitId",
                                      e.target.value
                                        ? parseInt(e.target.value)
                                        : null,
                                    )
                                  }
                                  required
                                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                                >
                                  <option value="">
                                    Sélectionner un produit/service
                                  </option>

                                  {products
                                    .filter(
                                      (p) => p.actif || p.id === line.produitId,
                                    )
                                    .map((p) => (
                                      <option key={p.id} value={p.id}>
                                        {p.nom}

                                        {!p.actif && " (inactif)"}
                                      </option>
                                    ))}
                                </select>
                              </div>

                              {/* QUANTITE */}

                              <div className="space-y-2">
                                <Label className="text-gray-900 dark:text-gray-100">
                                  Quantité
                                </Label>

                                <Input
                                  type="number"
                                  min="1"
                                  step="1"
                                  value={line.quantity}
                                  onChange={(e) =>
                                    updateLine(
                                      line.id,
                                      "quantity",
                                      parseFloat(e.target.value) || 1,
                                    )
                                  }
                                  required
                                  className="bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100"
                                />
                              </div>

                              {/* DESCRIPTION */}

                              <div className="space-y-2">
                                <Label className="text-gray-900 dark:text-gray-100">
                                  Libellé personnalisé
                                </Label>

                                <Input
                                  value={line.descriptionOverride}
                                  onChange={(e) =>
                                    updateLine(
                                      line.id,
                                      "descriptionOverride",
                                      e.target.value,
                                    )
                                  }
                                  placeholder={
                                    produit?.nom ?? "Nom du produit par défaut"
                                  }
                                  className="bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100"
                                />
                              </div>
                            </div>
                          ) : (
                            /* ===================
                               REMISE
                            =================== */

                            <div className="grid gap-4 flex-1 md:grid-cols-4">
                              {/* DESCRIPTION */}

                              <div className="space-y-2 md:col-span-2">
                                <Label className="text-gray-900 dark:text-gray-100">
                                  Description de la remise
                                </Label>

                                <Input
                                  value={line.remiseDescription}
                                  onChange={(e) =>
                                    updateLine(
                                      line.id,
                                      "remiseDescription",
                                      e.target.value,
                                    )
                                  }
                                  placeholder="Ex : Remise commerciale"
                                  required
                                  className="bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100"
                                />
                              </div>

                              {/* QUANTITE */}

                              <div className="space-y-2">
                                <Label className="text-gray-900 dark:text-gray-100">
                                  Quantité
                                </Label>

                                <Input
                                  type="number"
                                  min="1"
                                  step="1"
                                  value={line.quantity}
                                  onChange={(e) =>
                                    updateLine(
                                      line.id,
                                      "quantity",
                                      parseFloat(e.target.value) || 1,
                                    )
                                  }
                                  required
                                  className="bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100"
                                />
                              </div>

                              {/* MONTANT */}

                              <div className="space-y-2">
                                <Label className="text-gray-900 dark:text-gray-100">
                                  Montant de la remise (HT)
                                </Label>

                                <Input
                                  type="number"
                                  step="0.01"
                                  min="0.01"
                                  value={line.remiseMontant}
                                  onChange={(e) =>
                                    updateLine(
                                      line.id,
                                      "remiseMontant",
                                      parseFloat(e.target.value) || 0,
                                    )
                                  }
                                  placeholder="Ex : 50"
                                  required
                                  className="bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100"
                                />

                                <p className="text-xs text-gray-400 dark:text-gray-500">
                                  Déduction :{" "}
                                  {formatCurrency(
                                    -Math.abs(line.remiseMontant),
                                  )}
                                </p>
                              </div>

                              {/* TVA */}

                              <div className="space-y-2">
                                <Label className="text-gray-900 dark:text-gray-100">
                                  TVA (%)
                                </Label>

                                <Input
                                  type="number"
                                  step="0.1"
                                  min="0"
                                  value={line.remiseTva}
                                  onChange={(e) =>
                                    updateLine(
                                      line.id,
                                      "remiseTva",
                                      parseFloat(e.target.value) || 0,
                                    )
                                  }
                                  className="bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100"
                                />
                              </div>
                            </div>
                          )}

                          {/* DELETE */}

                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            onClick={() => removeLine(line.id)}
                            disabled={lines.length === 1}
                          >
                            <Trash2 className="h-4 w-4 text-red-600" />
                          </Button>
                        </div>

                        {/* ERROR */}

                        {messageErreurLigne && (
                          <p className="text-xs text-red-600 dark:text-red-400">
                            {messageErreurLigne}
                          </p>
                        )}

                        {/* PRODUCT INFO */}

                        {!line.isRemise && produit && (
                          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/50 rounded-md px-3 py-2">
                            <span>
                              Prix unitaire HT :{" "}
                              <strong className="text-gray-700 dark:text-gray-300">
                                {formatCurrency(prixUnitaire)}
                              </strong>
                            </span>

                            <span>
                              TVA :{" "}
                              <strong className="text-gray-700 dark:text-gray-300">
                                {taux}%
                              </strong>
                            </span>

                            <span className="text-gray-400 dark:text-gray-500">
                              Prix et TVA gérés depuis la fiche produit
                            </span>
                          </div>
                        )}

                        {/* LINE TOTAL */}

                        <div className="flex items-center justify-between text-sm">
                          <span className="text-gray-500 dark:text-gray-400">
                            HT : {formatCurrency(calculerLigne(line).ht)}
                          </span>

                          <span className="font-semibold text-blue-600 dark:text-blue-400">
                            Total : {formatCurrency(ttc)}
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {/* ADD */}

                  <Button
                    type="button"
                    variant="outline"
                    onClick={addLine}
                    className="w-full"
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Ajouter une ligne
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* ==================================
              RIGHT
          ================================== */}

          <div className="space-y-6">
            {/* =================================
                SUMMARY
            ================================= */}

            <Card className="border-gray-200 dark:border-gray-700">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-gray-900 dark:text-gray-100">
                  <Calculator className="h-5 w-5" />
                  Récapitulatif
                </CardTitle>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="flex justify-between">
                  <span className="text-gray-600 dark:text-gray-400">
                    Sous-total HT
                  </span>

                  <span className="font-medium text-gray-900 dark:text-gray-100">
                    {formatCurrency(calculateSubtotal())}
                  </span>
                </div>

                <div className="flex justify-between">
                  <span className="text-gray-600 dark:text-gray-400">TVA</span>

                  <span className="font-medium text-gray-900 dark:text-gray-100">
                    {formatCurrency(calculateTVA())}
                  </span>
                </div>

                <div className="border-t border-gray-200 dark:border-gray-700 pt-4 flex justify-between">
                  <span className="font-semibold text-lg text-gray-900 dark:text-gray-100">
                    Total TTC
                  </span>

                  <span className="font-bold text-2xl text-blue-600 dark:text-blue-400">
                    {formatCurrency(calculateTotal())}
                  </span>
                </div>
              </CardContent>
            </Card>

            {/* =================================
                ACTIONS
            ================================= */}

            <Card className="border-gray-200 dark:border-gray-700">
              <CardHeader>
                <CardTitle className="text-gray-900 dark:text-gray-100">
                  Actions
                </CardTitle>
              </CardHeader>

              <CardContent className="space-y-2">
                <Button type="submit" className="w-full" disabled={submitting}>
                  <Save className="h-4 w-4 mr-2" />

                  {submitting ? "Enregistrement..." : "Enregistrer la facture"}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => navigate("/invoices")}
                  disabled={submitting}
                >
                  Annuler
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </form>
    </div>
  );
}

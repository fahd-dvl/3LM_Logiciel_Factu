// pages/QuoteForm.tsx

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
import { Plus, Trash2, Save, ArrowLeft, AlertCircle } from "lucide-react";
import { formatCurrency } from "../lib/utils";
import {
  quotesApi,
  clientsApi,
  productsApi,
  paysApi,
  Client,
  Product,
  DevisLignePayload,
} from "../lib/api";

interface FormQuoteLine {
  id: string;
  produitId: number | null;
  descriptionOverride: string;
  quantity: number;
}

const nouvelleLigneVide = (): FormQuoteLine => ({
  id: crypto.randomUUID
    ? crypto.randomUUID()
    : Date.now().toString() + Math.random().toString(36),
  produitId: null,
  descriptionOverride: "",
  quantity: 1,
});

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

export default function QuoteForm() {
  const navigate = useNavigate();
  const { id } = useParams();

  const isEditing = !!id;

  const [formData, setFormData] = useState({
    client: "",
    validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0],
  });

  const [lines, setLines] = useState<FormQuoteLine[]>([nouvelleLigneVide()]);

  const [clients, setClients] = useState<Client[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  // ✅ Seul le paysId est nécessaire pour le backend
  const [paysId, setPaysId] = useState<number | null>(null);
  // ❌ SUPPRIMÉ - setDevise n'est plus nécessaire
  // const [devise, setDevise] = useState<string>("");

  const [loading, setLoading] = useState(isEditing);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const init = async () => {
      await Promise.all([loadClients(), loadProducts()]);

      if (isEditing && id) {
        await loadQuote(id);
      }

      setLoading(false);
    };

    init();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isEditing]);

  const loadClients = async () => {
    try {
      const data = await clientsApi.getAll();
      setClients(data);
    } catch (err) {
      console.error("Failed to load clients:", err);
      setError("Impossible de charger la liste des clients.");
    }
  };

  const loadProducts = async () => {
    try {
      const data = await productsApi.getAll();
      setProducts(data);
    } catch (err) {
      console.error("Failed to load products:", err);
      setError("Impossible de charger le catalogue de produits/services.");
    }
  };

  const loadQuote = async (quoteId: string) => {
    try {
      const quote = await quotesApi.getById(parseInt(quoteId));

      setFormData({
        client: quote.client_id.toString(),
        validUntil: quote.date_validite.split("T")[0],
      });

      setPaysId(quote.pays_id);
      // ❌ SUPPRIMÉ
      // setDevise(quote.devise);

      const lignesExistantes = quote.devis_ligne ?? [];

      if (lignesExistantes.length > 0) {
        setLines(
          lignesExistantes.map((l) => ({
            id: l.id.toString(),
            produitId: l.produit_id ?? null,
            descriptionOverride: l.produit_id ? "" : l.description,
            quantity: Number(l.quantite),
          })),
        );
      }
    } catch (err) {
      console.error("Failed to load quote:", err);
      setError("Impossible de charger ce devis.");
    }
  };

  const handleClientChange = async (clientId: string) => {
    setFormData({
      ...formData,
      client: clientId,
    });

    const client = clients.find((c) => c.id.toString() === clientId);

    if (!client) {
      setPaysId(null);
      // ❌ SUPPRIMÉ
      // setDevise("");
      return;
    }

    setPaysId(client.pays_id);

    // ❌ SUPPRIMÉ - On ne récupère plus la devise
    // try {
    //   const pays = await paysApi.getById(client.pays_id);
    //   setDevise(pays.devise);
    // } catch (err) {
    //   console.error("Failed to load pays for client:", err);
    //   setDevise("");
    //   setError("Impossible de déterminer la devise pour ce client.");
    // }
  };

  const addLine = () => {
    setLines([...lines, nouvelleLigneVide()]);
  };

  const removeLine = (id: string) => {
    if (lines.length === 1) {
      setError("Vous devez avoir au moins une ligne.");
      return;
    }

    setLines(lines.filter((line) => line.id !== id));
  };

  const updateLine = (
    id: string,
    field: keyof FormQuoteLine,
    value: string | number | null,
  ) => {
    setLines(
      lines.map((line) =>
        line.id === id
          ? {
              ...line,
              [field]: value,
            }
          : line,
      ),
    );
  };

  const getProduit = (produitId: number | null): Product | undefined => {
    return produitId ? products.find((p) => p.id === produitId) : undefined;
  };

  const calculerLigne = (line: FormQuoteLine) => {
    const produit = getProduit(line.produitId);

    const prixUnitaire = produit ? versNombre(produit.prix_unitaire_ht) : 0;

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

  const ligneInvalide = (line: FormQuoteLine): string | null => {
    if (!line.produitId) {
      return "Sélectionnez un produit ou service pour cette ligne.";
    }

    const product = getProduit(line.produitId);

    if (product && !product.actif) {
      return "Ce produit est inactif. Veuillez en sélectionner un autre.";
    }

    if (line.quantity <= 0) {
      return "La quantité doit être supérieure à 0.";
    }

    return null;
  };

  const calculateSubtotal = () =>
    lines.reduce((sum, line) => sum + calculerLigne(line).ht, 0);

  const calculateTVA = () =>
    lines.reduce((sum, line) => sum + calculerLigne(line).tva, 0);

  const calculateTotal = () => calculateSubtotal() + calculateTVA();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    setError(null);

    if (!formData.client) {
      setError("Veuillez sélectionner un client.");
      return;
    }

    if (paysId === null) {
      setError("Impossible de déterminer le pays du client sélectionné.");
      return;
    }

    // ❌ SUPPRIMÉ - La devise est gérée par le backend
    // if (!devise) {
    //   setError("Impossible de déterminer la devise à utiliser pour ce client.");
    //   return;
    // }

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

    const lignes: DevisLignePayload[] = lines.map((line) => ({
      produit_id: line.produitId as number,
      description: line.descriptionOverride.trim() || undefined,
      quantite: line.quantity,
    }));

    setSubmitting(true);

    try {
      if (isEditing && id) {
        await quotesApi.update(parseInt(id), {
          client_id: parseInt(formData.client),
          pays_id: paysId,
          date_validite: formData.validUntil,
          // ❌ SUPPRIMÉ
          // devise,
          lignes,
        });
      } else {
        await quotesApi.create({
          client_id: parseInt(formData.client),
          pays_id: paysId,
          date_validite: formData.validUntil,
          // ❌ SUPPRIMÉ
          // devise,
          lignes,
        });
      }

      navigate("/quotes");
    } catch (err) {
      console.error("Failed to save quote:", err);
      setError("Échec de l'enregistrement du devis. Veuillez réessayer.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-gray-500">Chargement du devis...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button
            variant="outline"
            size="icon"
            onClick={() => navigate("/quotes")}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>

          <div>
            <h1 className="text-3xl font-bold text-gray-900">
              {isEditing ? "Modifier le devis" : "Nouveau devis"}
            </h1>

            <p className="text-gray-500 mt-1">
              {isEditing
                ? "Modifiez les détails du devis"
                : "Créez un nouveau devis"}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 whitespace-pre-line">
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 mt-0.5 flex-shrink-0" />
            <span>{error}</span>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Informations générales</CardTitle>
              </CardHeader>

              <CardContent>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2 md:col-span-2">
                    <Label htmlFor="client">Client</Label>

                    <select
                      id="client"
                      value={formData.client}
                      onChange={(e) => handleClientChange(e.target.value)}
                      required
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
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

                    {/* ❌ SUPPRIMÉ - L'affichage de la devise */}
                    {/* {formData.client && devise && (
                      <p className="text-xs text-gray-500">
                        Devise appliquée : {devise}
                      </p>
                    )} */}
                  </div>

                  <div className="space-y-2 md:col-span-2">
                    <Label htmlFor="validUntil">Valide jusqu'au</Label>

                    <Input
                      id="validUntil"
                      type="date"
                      value={formData.validUntil}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          validUntil: e.target.value,
                        })
                      }
                      required
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Lignes du devis</CardTitle>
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
                        className="border rounded-lg p-4 space-y-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="grid gap-4 flex-1 md:grid-cols-4">
                            <div className="space-y-2 md:col-span-2">
                              <Label>Produit / Service</Label>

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
                                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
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

                            <div className="space-y-2">
                              <Label>Quantité</Label>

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
                              />
                            </div>

                            <div className="space-y-2">
                              <Label>Libellé personnalisé (optionnel)</Label>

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
                                  produit?.nom ??
                                  "Nom du produit utilisé par défaut"
                                }
                              />
                            </div>
                          </div>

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

                        {messageErreurLigne && (
                          <p className="text-xs text-red-600">
                            {messageErreurLigne}
                          </p>
                        )}

                        {produit && (
                          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-gray-500 bg-gray-50 rounded-md px-3 py-2">
                            <span>
                              Prix unitaire HT :{" "}
                              <strong className="text-gray-700">
                                {formatCurrency(prixUnitaire)}
                              </strong>
                            </span>

                            <span>
                              TVA :{" "}
                              <strong className="text-gray-700">{taux}%</strong>
                            </span>

                            <span className="text-gray-400">
                              (prix géré depuis la fiche produit)
                            </span>
                          </div>
                        )}

                        <div className="text-right text-sm text-gray-600">
                          Total ligne : {formatCurrency(ttc)}
                        </div>
                      </div>
                    );
                  })}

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

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Récapitulatif</CardTitle>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="flex justify-between">
                  <span className="text-gray-600">Sous-total HT</span>

                  <span className="font-medium">
                    {formatCurrency(calculateSubtotal())}
                  </span>
                </div>

                <div className="flex justify-between">
                  <span className="text-gray-600">TVA</span>

                  <span className="font-medium">
                    {formatCurrency(calculateTVA())}
                  </span>
                </div>

                <div className="border-t pt-4 flex justify-between">
                  <span className="font-semibold text-lg">Total TTC</span>

                  <span className="font-bold text-2xl text-blue-600">
                    {formatCurrency(calculateTotal())}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Actions</CardTitle>
              </CardHeader>

              <CardContent className="space-y-2">
                <Button type="submit" className="w-full" disabled={submitting}>
                  <Save className="h-4 w-4 mr-2" />

                  {submitting ? "Enregistrement..." : "Enregistrer le devis"}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => navigate("/quotes")}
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

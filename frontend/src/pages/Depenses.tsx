// pages/Depenses.tsx
import { useState, useEffect } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Select } from "../components/ui/select";
import { Label } from "../components/ui/label";
import {
  Plus,
  Search,
  Edit,
  Trash2,
  FileText,
  Filter,
  X,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  AlertCircle,
  Loader2,
  CheckCircle,
  Clock,
} from "lucide-react";
import { formatCurrency, formatDate } from "../lib/utils";
import {
  depensesApi,
  fournisseursApi,
  categoriesApi,
  tauxTvaApi,
  type Depense,
  type Fournisseur,
  type Categorie,
  type TauxTva,
} from "../lib/api";

type StatutDepense = "A_PAYER" | "PAYEE" | "EN_RETARD";
type ModePaiement = "CB" | "CHEQUE" | "VIREMENT" | "ESPECES";

// ✅ Fonction pour extraire un nombre de manière robuste
const getMontant = (val: any): number => {
  if (typeof val === "number" && !isNaN(val)) return val;
  if (typeof val === "string") {
    const parsed = parseFloat(val.replace(",", "."));
    return isNaN(parsed) ? 0 : parsed;
  }
  return 0;
};

export default function Depenses() {
  // ============================================================
  // STATE
  // ============================================================

  const [depenses, setDepenses] = useState<Depense[]>([]);
  const [fournisseurs, setFournisseurs] = useState<Fournisseur[]>([]);
  const [categories, setCategories] = useState<Categorie[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [fournisseurFilter, setFournisseurFilter] = useState("all");
  const [categorieFilter, setCategorieFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editingDepense, setEditingDepense] = useState<Depense | null>(null);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [sortBy, setSortBy] = useState("date");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [actionLoading, setActionLoading] = useState<number | null>(null);

  // ============================================================
  // CHARGEMENT
  // ============================================================

  useEffect(() => {
    loadDepenses();
    loadFournisseurs();
    loadCategories();
  }, []);

  const loadDepenses = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await depensesApi.getAll();
      setDepenses(data);
    } catch (error) {
      console.error("Failed to load depenses:", error);
      setError("Impossible de charger les dépenses.");
      setDepenses([]);
    } finally {
      setLoading(false);
    }
  };

  const loadFournisseurs = async () => {
    try {
      const data = await fournisseursApi.getAll();
      setFournisseurs(data);
    } catch (error) {
      console.error("Failed to load fournisseurs:", error);
      setFournisseurs([]);
    }
  };

  const loadCategories = async () => {
    try {
      const data = await categoriesApi.getAll();
      setCategories(data);
    } catch (error) {
      console.error("Failed to load categories:", error);
      setCategories([]);
    }
  };

  const handleRefresh = async () => {
    try {
      setRefreshing(true);
      await loadDepenses();
    } finally {
      setRefreshing(false);
    }
  };

  // ============================================================
  // FILTRES ET TRI
  // ============================================================

  const filteredDepenses = depenses
    .filter((depense) => {
      const search = searchTerm.toLowerCase();
      const matchesSearch =
        depense.description.toLowerCase().includes(search) ||
        depense.fournisseur?.nom?.toLowerCase().includes(search) ||
        depense.reference_facture?.toLowerCase().includes(search) ||
        depense.numero?.toLowerCase().includes(search);

      const matchesStatus =
        statusFilter === "all" || depense.statut === statusFilter;

      const matchesFournisseur =
        fournisseurFilter === "all" ||
        depense.fournisseur_id === parseInt(fournisseurFilter);

      const matchesCategorie =
        categorieFilter === "all" ||
        depense.categorie_id === parseInt(categorieFilter);

      const matchesDateFrom =
        !dateFrom || new Date(depense.date_depense) >= new Date(dateFrom);

      const matchesDateTo =
        !dateTo || new Date(depense.date_depense) <= new Date(dateTo);

      return (
        matchesSearch &&
        matchesStatus &&
        matchesFournisseur &&
        matchesCategorie &&
        matchesDateFrom &&
        matchesDateTo
      );
    })
    .sort((a, b) => {
      let comparison = 0;
      switch (sortBy) {
        case "date":
          comparison =
            new Date(a.date_depense).getTime() -
            new Date(b.date_depense).getTime();
          break;
        case "montant":
          comparison = getMontant(a.montant_ttc) - getMontant(b.montant_ttc);
          break;
        case "fournisseur":
          comparison = (a.fournisseur?.nom || "").localeCompare(
            b.fournisseur?.nom || "",
          );
          break;
        case "statut":
          comparison = a.statut.localeCompare(b.statut);
          break;
        default:
          comparison = 0;
      }
      return sortOrder === "asc" ? comparison : -comparison;
    });

  const handleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortBy(field);
      setSortOrder("asc");
    }
  };

  const getSortIcon = (field: string) => {
    if (sortBy !== field) return <ArrowUpDown className="h-4 w-4" />;
    return sortOrder === "asc" ? (
      <ArrowUp className="h-4 w-4" />
    ) : (
      <ArrowDown className="h-4 w-4" />
    );
  };

  const clearFilters = () => {
    setSearchTerm("");
    setStatusFilter("all");
    setFournisseurFilter("all");
    setCategorieFilter("all");
    setDateFrom("");
    setDateTo("");
  };

  // ============================================================
  // STATUTS
  // ============================================================

  const getStatusLabel = (status: string) => {
    switch (status) {
      case "A_PAYER":
        return "À payer";
      case "PAYEE":
        return "Payée";
      case "EN_RETARD":
        return "En retard";
      default:
        return status;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "A_PAYER":
        return "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400";
      case "PAYEE":
        return "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400";
      case "EN_RETARD":
        return "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400";
      default:
        return "bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300";
    }
  };

  const getAvailableActions = (statut: string) => {
    switch (statut) {
      case "A_PAYER":
        return {
          canEdit: true,
          canDelete: true,
          canPay: true,
        };
      case "EN_RETARD":
        return {
          canEdit: false,
          canDelete: false,
          canPay: true,
        };
      case "PAYEE":
        return {
          canEdit: false,
          canDelete: false,
          canPay: false,
        };
      default:
        return {
          canEdit: false,
          canDelete: false,
          canPay: false,
        };
    }
  };

  const handleChangeStatus = async (
    id: number,
    newStatus: StatutDepense,
    actionLabel: string,
  ) => {
    const confirmMessage = `Êtes-vous sûr de vouloir ${actionLabel} cette dépense ?`;
    if (!confirm(confirmMessage)) return;

    setActionLoading(id);
    try {
      await depensesApi.changeStatus(id, newStatus);
      await loadDepenses();
    } catch (error: any) {
      console.error("Failed to change status:", error);
      alert(
        error?.response?.data?.message || "Erreur lors du changement de statut",
      );
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Êtes-vous sûr de vouloir supprimer cette dépense ?")) return;

    try {
      await depensesApi.delete(id);
      setDepenses(depenses.filter((d) => d.id !== id));
    } catch (error: any) {
      console.error("Failed to delete:", error);
      alert(
        error?.response?.data?.message || "Impossible de supprimer la dépense",
      );
    }
  };

  const handleSave = async (data: any) => {
    try {
      if (editingDepense) {
        const updated = await depensesApi.update(editingDepense.id, data);
        setDepenses(
          depenses.map((d) => (d.id === editingDepense.id ? updated : d)),
        );
      } else {
        const created = await depensesApi.create(data);
        setDepenses([created, ...depenses]);
      }
      setShowForm(false);
      setEditingDepense(null);
    } catch (error: any) {
      console.error("Failed to save:", error);
      alert(
        error?.response?.data?.message || "Erreur lors de l'enregistrement",
      );
    }
  };

  // ============================================================
  // STATISTIQUES - AVEC GESTION ROBUSTE DES MONTANTS
  // ============================================================

  const totalTTC = depenses.reduce(
    (sum, d) => sum + getMontant(d.montant_ttc),
    0,
  );
  const totalAPayer = depenses
    .filter((d) => d.statut === "A_PAYER" || d.statut === "EN_RETARD")
    .reduce((sum, d) => sum + getMontant(d.montant_ttc), 0);
  const totalEnRetard = depenses
    .filter((d) => d.statut === "EN_RETARD")
    .reduce((sum, d) => sum + getMontant(d.montant_ttc), 0);
  const nbPayees = depenses.filter((d) => d.statut === "PAYEE").length;
  const nbEnRetard = depenses.filter((d) => d.statut === "EN_RETARD").length;

  // ============================================================
  // RENDER
  // ============================================================

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">
            Dépenses
          </h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            Gérez vos dépenses
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={handleRefresh}
            disabled={refreshing || loading}
          >
            {refreshing ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4 mr-2" />
            )}
            Actualiser
          </Button>
          <Button
            onClick={() => {
              setEditingDepense(null);
              setShowForm(true);
            }}
          >
            <Plus className="h-4 w-4 mr-2" />
            Nouvelle dépense
          </Button>
        </div>
      </div>

      {/* STATISTIQUES */}
      <div className="grid gap-6 md:grid-cols-4">
        {/* Total des dépenses */}
        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-gray-900 dark:text-gray-100">
              Total des dépenses
            </CardTitle>
            <FileText className="h-4 w-4 text-gray-600 dark:text-gray-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">
              {formatCurrency(totalTTC)}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              {depenses.length} dépense{depenses.length !== 1 ? "s" : ""}
            </p>
          </CardContent>
        </Card>

        {/* À payer */}
        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-gray-900 dark:text-gray-100">
              À payer
            </CardTitle>
            <Clock className="h-4 w-4 text-yellow-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-yellow-600 dark:text-yellow-400">
              {formatCurrency(totalAPayer)}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              En attente de paiement
            </p>
          </CardContent>
        </Card>

        {/* En retard */}
        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-gray-900 dark:text-gray-100">
              En retard
            </CardTitle>
            <AlertCircle className="h-4 w-4 text-red-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600 dark:text-red-400">
              {formatCurrency(totalEnRetard)}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              {nbEnRetard} dépense{nbEnRetard !== 1 ? "s" : ""} en retard
            </p>
          </CardContent>
        </Card>

        {/* Payées */}
        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-gray-900 dark:text-gray-100">
              Payées
            </CardTitle>
            <CheckCircle className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600 dark:text-green-400">
              {nbPayees}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Dépenses payées
            </p>
          </CardContent>
        </Card>
      </div>

      {/* ERREUR */}
      {error && (
        <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
          <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-400" />
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            onClick={() => setError(null)}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* FILTRES ACTIFS */}
      {(searchTerm ||
        statusFilter !== "all" ||
        fournisseurFilter !== "all" ||
        categorieFilter !== "all" ||
        dateFrom ||
        dateTo) && (
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500 dark:text-gray-400">
            Filtres actifs
          </span>
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            <X className="h-4 w-4 mr-1" />
            Effacer tout
          </Button>
        </div>
      )}

      {/* FORMULAIRE */}
      {showForm && (
        <DepenseForm
          depense={editingDepense}
          fournisseurs={fournisseurs}
          categories={categories}
          onSave={handleSave}
          onCancel={() => {
            setShowForm(false);
            setEditingDepense(null);
          }}
        />
      )}

      {/* CARD LISTE */}
      <Card>
        <CardHeader>
          <CardTitle>Liste des dépenses</CardTitle>
          <CardDescription>
            {filteredDepenses.length} dépense
            {filteredDepenses.length !== 1 ? "s" : ""}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {/* TRI */}
          <div className="mb-4 flex items-center gap-2 flex-wrap">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleSort("date")}
              className={
                sortBy === "date" ? "bg-gray-100 dark:bg-gray-800" : ""
              }
            >
              Date {getSortIcon("date")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleSort("montant")}
              className={
                sortBy === "montant" ? "bg-gray-100 dark:bg-gray-800" : ""
              }
            >
              Montant {getSortIcon("montant")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleSort("fournisseur")}
              className={
                sortBy === "fournisseur" ? "bg-gray-100 dark:bg-gray-800" : ""
              }
            >
              Fournisseur {getSortIcon("fournisseur")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleSort("statut")}
              className={
                sortBy === "statut" ? "bg-gray-100 dark:bg-gray-800" : ""
              }
            >
              Statut {getSortIcon("statut")}
            </Button>
          </div>

          {/* FILTRES */}
          <div className="mb-4">
            <div className="flex items-center gap-2 mb-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
              >
                <Filter className="h-4 w-4 mr-2" />
                Filtres avancés
              </Button>
            </div>

            <div className="grid gap-4 md:grid-cols-4">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                <Input
                  placeholder="Rechercher..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>

              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">Tous les statuts</option>
                <option value="A_PAYER">À payer</option>
                <option value="PAYEE">Payée</option>
                <option value="EN_RETARD">En retard</option>
              </Select>

              <Select
                value={fournisseurFilter}
                onChange={(e) => setFournisseurFilter(e.target.value)}
              >
                <option value="all">Tous les fournisseurs</option>
                {fournisseurs.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nom}
                  </option>
                ))}
              </Select>

              <Select
                value={categorieFilter}
                onChange={(e) => setCategorieFilter(e.target.value)}
              >
                <option value="all">Toutes les catégories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nom}
                  </option>
                ))}
              </Select>
            </div>

            {showAdvancedFilters && (
              <div className="mt-4 grid gap-4 md:grid-cols-2 p-4 bg-gray-50 dark:bg-gray-800 rounded-lg">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Date de début</label>
                  <Input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Date de fin</label>
                  <Input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          {/* LISTE */}
          {loading ? (
            <div className="text-center py-8 text-gray-500">
              <Loader2 className="h-6 w-6 mx-auto mb-2 animate-spin" />
              Chargement...
            </div>
          ) : filteredDepenses.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              Aucune dépense trouvée
            </div>
          ) : (
            <div className="space-y-4">
              {filteredDepenses.map((depense) => {
                const actions = getAvailableActions(depense.statut);
                const isLoading = actionLoading === depense.id;

                return (
                  <div
                    key={depense.id}
                    className="border border-gray-200 dark:border-gray-700 rounded-lg p-4 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-4">
                      {/* INFORMATIONS */}
                      <div className="flex items-center gap-4 flex-1">
                        <div className="h-10 w-10 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center flex-shrink-0">
                          <FileText className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="font-semibold text-gray-900 dark:text-gray-100 truncate">
                            {depense.description}
                          </h3>
                          <p className="text-sm text-gray-500 dark:text-gray-400">
                            {depense.fournisseur?.nom || "Fournisseur inconnu"}
                            {depense.reference_facture &&
                              ` • Réf: ${depense.reference_facture}`}
                          </p>
                          <p className="text-xs text-gray-400">
                            {formatDate(depense.date_depense)}
                            {depense.date_echeance &&
                              ` • Échéance: ${formatDate(depense.date_echeance)}`}
                          </p>
                        </div>
                      </div>

                      {/* MONTANT + STATUT + ACTIONS */}
                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <p className="font-semibold text-lg text-gray-900 dark:text-gray-100">
                            {formatCurrency(getMontant(depense.montant_ttc))}
                          </p>
                          <span
                            className={`text-xs px-2 py-1 rounded-full ${getStatusColor(depense.statut)}`}
                          >
                            {getStatusLabel(depense.statut)}
                          </span>
                        </div>

                        {/* ACTIONS */}
                        <div className="flex gap-1 flex-wrap">
                          {/* MODIFIER */}
                          {actions.canEdit && (
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() => {
                                setEditingDepense(depense);
                                setShowForm(true);
                              }}
                              title="Modifier"
                              disabled={isLoading}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                          )}

                          {/* PAYER */}
                          {actions.canPay && (
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() =>
                                handleChangeStatus(depense.id, "PAYEE", "payer")
                              }
                              title="Marquer comme payée"
                              disabled={isLoading}
                              className="text-green-600 hover:text-green-700"
                            >
                              {isLoading ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <CheckCircle className="h-4 w-4" />
                              )}
                            </Button>
                          )}

                          {/* SUPPRIMER */}
                          {actions.canDelete && (
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() => handleDelete(depense.id)}
                              title="Supprimer"
                              disabled={isLoading}
                              className="text-red-600 hover:text-red-700"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ============================================================
// DEPENSE FORM - AVEC TAUX DE TVA DYNAMIQUES
// ============================================================

function DepenseForm({
  depense,
  fournisseurs,
  categories,
  onSave,
  onCancel,
}: {
  depense: Depense | null;
  fournisseurs: Fournisseur[];
  categories: Categorie[];
  onSave: (data: any) => void;
  onCancel: () => void;
}) {
  const [tauxTvaList, setTauxTvaList] = useState<TauxTva[]>([]);
  const [loadingTaux, setLoadingTaux] = useState(true);

  const [formData, setFormData] = useState<any>({
    fournisseur_id: depense?.fournisseur_id || "",
    categorie_id: depense?.categorie_id || "",
    description: depense?.description || "",
    date_depense:
      depense?.date_depense?.split("T")[0] ||
      new Date().toISOString().split("T")[0],
    date_echeance: depense?.date_echeance?.split("T")[0] || "",
    reference_facture: depense?.reference_facture || "",
    montant_ht: depense?.montant_ht || "",
    taux_tva: depense?.taux_tva || 20,
    tva_recuperable: depense?.tva_recuperable ?? true,
    mode_paiement: depense?.mode_paiement || "",
    justificatif_url: depense?.justificatif_url || "",
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  const loadTauxTva = async () => {
    try {
      setLoadingTaux(true);
      const data = await tauxTvaApi.getByEntreprise();
      setTauxTvaList(data);

      if (!depense && data.length > 0) {
        setFormData((prev) => ({
          ...prev,
          taux_tva: data[0].taux,
        }));
      }
    } catch (error) {
      console.error("Failed to load taux TVA:", error);
      setTauxTvaList([]);
    } finally {
      setLoadingTaux(false);
    }
  };

  useEffect(() => {
    loadTauxTva();
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    const newErrors: Record<string, string> = {};
    if (!formData.fournisseur_id)
      newErrors.fournisseur_id = "Le fournisseur est obligatoire";
    if (!formData.description.trim())
      newErrors.description = "La description est obligatoire";
    if (!formData.date_depense)
      newErrors.date_depense = "La date est obligatoire";
    if (!formData.montant_ht || parseFloat(formData.montant_ht) <= 0) {
      newErrors.montant_ht = "Le montant HT est obligatoire";
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    const dataToSend = {
      ...formData,
      montant_ht: parseFloat(formData.montant_ht),
      taux_tva: parseFloat(formData.taux_tva),
      tva_recuperable: formData.tva_recuperable,
    };

    onSave(dataToSend);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {depense ? "Modifier la dépense" : "Nouvelle dépense"}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            {/* Fournisseur */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">
                Fournisseur <span className="text-red-500">*</span>
              </Label>
              <Select
                value={formData.fournisseur_id}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    fournisseur_id: parseInt(e.target.value),
                  })
                }
                className={errors.fournisseur_id ? "border-red-500" : ""}
              >
                <option value="">Sélectionner un fournisseur</option>
                {fournisseurs.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nom}
                  </option>
                ))}
              </Select>
              {errors.fournisseur_id && (
                <p className="text-xs text-red-500">{errors.fournisseur_id}</p>
              )}
            </div>

            {/* Catégorie */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">Catégorie</Label>
              <Select
                value={formData.categorie_id}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    categorie_id: parseInt(e.target.value) || undefined,
                  })
                }
              >
                <option value="">Sélectionner une catégorie</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nom}
                  </option>
                ))}
              </Select>
            </div>

            {/* Description */}
            <div className="space-y-2 md:col-span-2">
              <Label className="text-sm font-medium">
                Description <span className="text-red-500">*</span>
              </Label>
              <Input
                value={formData.description}
                onChange={(e) =>
                  setFormData({ ...formData, description: e.target.value })
                }
                className={errors.description ? "border-red-500" : ""}
              />
              {errors.description && (
                <p className="text-xs text-red-500">{errors.description}</p>
              )}
            </div>

            {/* Date dépense */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">
                Date de la dépense <span className="text-red-500">*</span>
              </Label>
              <Input
                type="date"
                value={formData.date_depense}
                onChange={(e) =>
                  setFormData({ ...formData, date_depense: e.target.value })
                }
                className={errors.date_depense ? "border-red-500" : ""}
              />
              {errors.date_depense && (
                <p className="text-xs text-red-500">{errors.date_depense}</p>
              )}
            </div>

            {/* Date échéance */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">Date d'échéance</Label>
              <Input
                type="date"
                value={formData.date_echeance}
                onChange={(e) =>
                  setFormData({ ...formData, date_echeance: e.target.value })
                }
              />
            </div>

            {/* Référence facture */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">Référence facture</Label>
              <Input
                value={formData.reference_facture}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    reference_facture: e.target.value,
                  })
                }
              />
            </div>

            {/* Montant HT */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">
                Montant HT <span className="text-red-500">*</span>
              </Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={formData.montant_ht}
                onChange={(e) =>
                  setFormData({ ...formData, montant_ht: e.target.value })
                }
                className={errors.montant_ht ? "border-red-500" : ""}
              />
              {errors.montant_ht && (
                <p className="text-xs text-red-500">{errors.montant_ht}</p>
              )}
            </div>

            {/* Taux TVA - DYNAMIQUE */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">
                Taux TVA (%) <span className="text-red-500">*</span>
              </Label>
              <Select
                value={formData.taux_tva}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    taux_tva: parseFloat(e.target.value),
                  })
                }
                disabled={loadingTaux}
              >
                {loadingTaux ? (
                  <option value="">Chargement...</option>
                ) : tauxTvaList.length > 0 ? (
                  tauxTvaList.map((taux) => (
                    <option key={taux.id} value={taux.taux}>
                      {taux.taux}% - {taux.libelle}
                    </option>
                  ))
                ) : (
                  <>
                    <option value="0">0%</option>
                    <option value="7">7%</option>
                    <option value="10">10%</option>
                    <option value="14">14%</option>
                    <option value="20">20%</option>
                  </>
                )}
              </Select>
              <p className="text-xs text-gray-400">
                💡 TVA appliquée selon le pays de votre entreprise
              </p>
            </div>

            {/* TVA récupérable */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">TVA récupérable</Label>
              <Select
                value={String(formData.tva_recuperable)}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    tva_recuperable: e.target.value === "true",
                  })
                }
              >
                <option value="true">Oui</option>
                <option value="false">Non</option>
              </Select>
            </div>

            {/* Mode paiement */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">Mode de paiement</Label>
              <Select
                value={formData.mode_paiement}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    mode_paiement: e.target.value || undefined,
                  })
                }
              >
                <option value="">Non défini</option>
                <option value="CB">Carte bancaire</option>
                <option value="CHEQUE">Chèque</option>
                <option value="VIREMENT">Virement</option>
                <option value="ESPECES">Espèces</option>
              </Select>
            </div>

            {/* Justificatif URL */}
            <div className="space-y-2 md:col-span-2">
              <Label className="text-sm font-medium">
                Lien du justificatif
              </Label>
              <Input
                value={formData.justificatif_url || ""}
                onChange={(e) =>
                  setFormData({ ...formData, justificatif_url: e.target.value })
                }
                placeholder="https://..."
              />
            </div>
          </div>

          <div className="flex gap-2 justify-end">
            <Button type="button" variant="outline" onClick={onCancel}>
              Annuler
            </Button>
            <Button type="submit" disabled={loadingTaux}>
              {depense ? "Modifier" : "Créer"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

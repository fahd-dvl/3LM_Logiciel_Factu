// pages/Fournisseurs.tsx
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
import {
  Plus,
  Search,
  Edit,
  Trash2,
  Mail,
  Phone,
  MapPin,
  Filter,
  X,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Grid,
  List,
  Users,
  Building2,
  FilterX,
  Building,
} from "lucide-react";
import {
  fournisseursApi,
  paysApi,
  type Fournisseur,
  type Pays,
} from "../lib/api";

export default function Fournisseurs() {
  const [fournisseurs, setFournisseurs] = useState<Fournisseur[]>([]);
  const [paysList, setPaysList] = useState<Pays[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingFournisseur, setEditingFournisseur] =
    useState<Fournisseur | null>(null);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [paysFilter, setPaysFilter] = useState("all");
  const [sortBy, setSortBy] = useState("name");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");

  useEffect(() => {
    loadFournisseurs();
    loadPays();
  }, []);

  const loadFournisseurs = async () => {
    try {
      setLoading(true);
      const data = await fournisseursApi.getAll();
      setFournisseurs(data);
    } catch (error) {
      console.error("Failed to load fournisseurs:", error);
    } finally {
      setLoading(false);
    }
  };

  const loadPays = async () => {
    try {
      const data = await paysApi.getAll();
      setPaysList(data);
    } catch (error) {
      console.error("Failed to load pays:", error);
    }
  };

  const filteredFournisseurs = fournisseurs
    .filter((fournisseur) => {
      const matchesSearch =
        fournisseur.nom.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (fournisseur.email &&
          fournisseur.email.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (fournisseur.telephone &&
          fournisseur.telephone
            .toLowerCase()
            .includes(searchTerm.toLowerCase()));

      const matchesPays =
        paysFilter === "all" || fournisseur.pays_id === parseInt(paysFilter);

      return matchesSearch && matchesPays;
    })
    .sort((a, b) => {
      let comparison = 0;
      switch (sortBy) {
        case "name":
          comparison = a.nom.localeCompare(b.nom);
          break;
        case "email":
          comparison = (a.email || "").localeCompare(b.email || "");
          break;
        case "telephone":
          comparison = (a.telephone || "").localeCompare(b.telephone || "");
          break;
        default:
          comparison = 0;
      }
      return sortOrder === "asc" ? comparison : -comparison;
    });

  const paysOptions = [...new Set(fournisseurs.map((f) => f.pays_id))];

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
    setPaysFilter("all");
  };

  const handleDelete = async (id: number) => {
    if (confirm("Êtes-vous sûr de vouloir supprimer ce fournisseur ?")) {
      try {
        await fournisseursApi.delete(id);
        setFournisseurs(fournisseurs.filter((f) => f.id !== id));
      } catch (error) {
        console.error("Failed to delete fournisseur:", error);
        alert(
          "Impossible de supprimer ce fournisseur. Il est peut-être lié à des dépenses.",
        );
      }
    }
  };

  const handleEdit = (fournisseur: Fournisseur) => {
    setEditingFournisseur(fournisseur);
    setShowForm(true);
  };

  const handleSave = async (
    fournisseurData: Omit<Fournisseur, "id" | "date_creation">,
  ) => {
    console.log(
      "🟢 Données envoyées:",
      JSON.stringify(fournisseurData, null, 2),
    );

    try {
      if (editingFournisseur) {
        const updated = await fournisseursApi.update(
          editingFournisseur.id,
          fournisseurData,
        );
        setFournisseurs(
          fournisseurs.map((f) =>
            f.id === editingFournisseur.id ? updated : f,
          ),
        );
      } else {
        const created = await fournisseursApi.create(fournisseurData);
        setFournisseurs([...fournisseurs, created]);
      }
      setShowForm(false);
      setEditingFournisseur(null);
    } catch (error: any) {
      console.error("Failed to save fournisseur:", error);
      console.log("🔴 Response data:", error.response?.data);
      console.log("🔴 Status:", error.response?.status);

      const errorMessage = error.response?.data?.message;
      if (Array.isArray(errorMessage)) {
        alert("Erreur: " + errorMessage.join(", "));
      } else if (errorMessage) {
        alert("Erreur: " + errorMessage);
      } else {
        alert("Erreur lors de la sauvegarde du fournisseur");
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">
            Fournisseurs
          </h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            Gérez vos fournisseurs
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            onClick={() => {
              setEditingFournisseur(null);
              setShowForm(true);
            }}
          >
            <Plus className="h-4 w-4 mr-2" />
            Nouveau fournisseur
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={() => setViewMode(viewMode === "list" ? "grid" : "list")}
            title={viewMode === "list" ? "Vue grille" : "Vue liste"}
          >
            {viewMode === "list" ? (
              <Grid className="h-4 w-4" />
            ) : (
              <List className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {/* Total fournisseurs */}
        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-gray-900 dark:text-gray-100">
              Total fournisseurs
            </CardTitle>
            <Users className="h-4 w-4 text-gray-600 dark:text-gray-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">
              {fournisseurs.length}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Fournisseurs enregistrés
            </p>
          </CardContent>
        </Card>

        {/* Pays */}
        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-gray-900 dark:text-gray-100">
              Pays
            </CardTitle>
            <Building2 className="h-4 w-4 text-gray-600 dark:text-gray-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">
              {paysOptions.length}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Pays des fournisseurs
            </p>
          </CardContent>
        </Card>

        {/* Résultats */}
        <Card className="hover:shadow-lg transition-shadow">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-gray-900 dark:text-gray-100">
              Résultats
            </CardTitle>
            <FilterX className="h-4 w-4 text-gray-600 dark:text-gray-400" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">
              {filteredFournisseurs.length}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              {searchTerm || paysFilter !== "all"
                ? `Filtrés${searchTerm ? ` : "${searchTerm}"` : ""}`
                : "Tous les fournisseurs"}
            </p>
          </CardContent>
        </Card>
      </div>

      {(searchTerm || paysFilter !== "all") && (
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

      {showForm && (
        <FournisseurForm
          fournisseur={editingFournisseur}
          paysList={paysList}
          onSave={handleSave}
          onCancel={() => {
            setShowForm(false);
            setEditingFournisseur(null);
          }}
        />
      )}

      <Card>
        <CardHeader>
          <CardTitle>Liste des fournisseurs</CardTitle>
          <CardDescription>
            {filteredFournisseurs.length} fournisseur
            {filteredFournisseurs.length !== 1 ? "s" : ""}
            {searchTerm && ` - Recherche : "${searchTerm}"`}
          </CardDescription>
        </CardHeader>
        <CardContent>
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
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleSort("name")}
                  className={
                    sortBy === "name" ? "bg-gray-100 dark:bg-gray-800" : ""
                  }
                >
                  Nom {getSortIcon("name")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleSort("email")}
                  className={
                    sortBy === "email" ? "bg-gray-100 dark:bg-gray-800" : ""
                  }
                >
                  Email {getSortIcon("email")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleSort("telephone")}
                  className={
                    sortBy === "telephone" ? "bg-gray-100 dark:bg-gray-800" : ""
                  }
                >
                  Téléphone {getSortIcon("telephone")}
                </Button>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400 dark:text-gray-500" />
                <Input
                  placeholder="Rechercher un fournisseur..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
              <Select
                value={paysFilter}
                onChange={(e) => setPaysFilter(e.target.value)}
              >
                <option value="all">Tous les pays</option>
                {paysList.map((pays) => (
                  <option key={pays.id} value={pays.id}>
                    {pays.nom}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {loading ? (
            <div className="text-center py-8 text-gray-500 dark:text-gray-400">
              Chargement...
            </div>
          ) : filteredFournisseurs.length === 0 ? (
            <div className="text-center py-8 text-gray-500 dark:text-gray-400">
              Aucun fournisseur trouvé
            </div>
          ) : (
            <div
              className={
                viewMode === "grid"
                  ? "grid gap-4 md:grid-cols-2 lg:grid-cols-3"
                  : "space-y-4"
              }
            >
              {filteredFournisseurs.map((fournisseur) => (
                <div
                  key={fournisseur.id}
                  className="border border-gray-200 dark:border-gray-700 rounded-lg p-4 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <h3 className="font-semibold text-lg text-gray-900 dark:text-gray-100">
                        {fournisseur.nom}
                      </h3>
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        {fournisseur.pays?.nom || ""}
                      </p>
                      <div className="mt-2 space-y-1 text-sm text-gray-600 dark:text-gray-400">
                        {fournisseur.email && (
                          <div className="flex items-center gap-2">
                            <Mail className="h-4 w-4" />
                            {fournisseur.email}
                          </div>
                        )}
                        {fournisseur.telephone && (
                          <div className="flex items-center gap-2">
                            <Phone className="h-4 w-4" />
                            {fournisseur.telephone}
                          </div>
                        )}
                        {fournisseur.adresse && (
                          <div className="flex items-center gap-2">
                            <MapPin className="h-4 w-4" />
                            {fournisseur.adresse}
                          </div>
                        )}
                        {fournisseur.matricule_fiscal && (
                          <div className="flex items-center gap-2 text-xs text-gray-400">
                            <Building className="h-3 w-3" />
                            Matricule: {fournisseur.matricule_fiscal}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={() => handleEdit(fournisseur)}
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={() => handleDelete(fournisseur.id)}
                      >
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ============================================
// FOURNISSEUR FORM
// ============================================

function FournisseurForm({
  fournisseur,
  paysList,
  onSave,
  onCancel,
}: {
  fournisseur: Fournisseur | null;
  paysList: Pays[];
  onSave: (data: Omit<Fournisseur, "id" | "date_creation">) => void;
  onCancel: () => void;
}) {
  const [formData, setFormData] = useState<
    Omit<Fournisseur, "id" | "date_creation">
  >({
    nom: fournisseur?.nom || "",
    email: fournisseur?.email || "",
    telephone: fournisseur?.telephone || "",
    adresse: fournisseur?.adresse || "",
    matricule_fiscal: fournisseur?.matricule_fiscal || "",
    siret: fournisseur?.siret || "",
    pays_id: fournisseur?.pays_id || 1,
    note: fournisseur?.note || "",
  });

  const sanitizeForApi = (
    data: Omit<Fournisseur, "id" | "date_creation">,
  ): Omit<Fournisseur, "id" | "date_creation"> => {
    const optionalStringFields: (keyof typeof data)[] = [
      "email",
      "telephone",
      "adresse",
      "matricule_fiscal",
      "siret",
      "note",
    ];

    const cleaned: any = { ...data };
    for (const field of optionalStringFields) {
      if (cleaned[field] === "") {
        cleaned[field] = undefined;
      }
    }
    return cleaned;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sanitizedData = sanitizeForApi(formData);
    console.log(
      "🟢 Données nettoyées envoyées:",
      JSON.stringify(sanitizedData, null, 2),
    );
    onSave(sanitizedData);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {fournisseur ? "Modifier le fournisseur" : "Nouveau fournisseur"}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            {/* Nom */}
            <div className="space-y-2 md:col-span-2">
              <label className="text-sm font-medium text-gray-900 dark:text-gray-100">
                Nom
              </label>
              <Input
                value={formData.nom}
                onChange={(e) =>
                  setFormData({ ...formData, nom: e.target.value })
                }
                required
              />
            </div>

            {/* Email */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-900 dark:text-gray-100">
                Email
              </label>
              <Input
                type="email"
                value={formData.email || ""}
                onChange={(e) =>
                  setFormData({ ...formData, email: e.target.value })
                }
                required
              />
            </div>

            {/* Téléphone */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-900 dark:text-gray-100">
                Téléphone
              </label>
              <Input
                value={formData.telephone || ""}
                onChange={(e) =>
                  setFormData({ ...formData, telephone: e.target.value })
                }
                required
              />
            </div>

            {/* Adresse */}
            <div className="space-y-2 md:col-span-2">
              <label className="text-sm font-medium text-gray-900 dark:text-gray-100">
                Adresse
              </label>
              <Input
                value={formData.adresse || ""}
                onChange={(e) =>
                  setFormData({ ...formData, adresse: e.target.value })
                }
                required
              />
            </div>

            {/* Matricule fiscal */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-900 dark:text-gray-100">
                Matricule fiscal
              </label>
              <Input
                value={formData.matricule_fiscal || ""}
                onChange={(e) =>
                  setFormData({ ...formData, matricule_fiscal: e.target.value })
                }
                required
              />
            </div>

            {/* SIRET */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-900 dark:text-gray-100">
                SIRET
              </label>
              <Input
                value={formData.siret || ""}
                onChange={(e) =>
                  setFormData({ ...formData, siret: e.target.value })
                }
                maxLength={14}
              />
            </div>

            {/* Pays */}
            <div className="space-y-2 md:col-span-2">
              <label className="text-sm font-medium text-gray-900 dark:text-gray-100">
                Pays <span className="text-red-500">*</span>
              </label>
              <Select
                value={formData.pays_id}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    pays_id: parseInt(e.target.value),
                  })
                }
                required
              >
                {paysList.map((pays) => (
                  <option key={pays.id} value={pays.id}>
                    {pays.nom}
                  </option>
                ))}
              </Select>
            </div>

            {/* Note */}
            <div className="space-y-2 md:col-span-2">
              <label className="text-sm font-medium text-gray-900 dark:text-gray-100">
                Note
              </label>
              <Input
                value={formData.note || ""}
                onChange={(e) =>
                  setFormData({ ...formData, note: e.target.value })
                }
              />
            </div>
          </div>

          <div className="flex gap-2 justify-end">
            <Button type="button" variant="outline" onClick={onCancel}>
              Annuler
            </Button>
            <Button type="submit">{fournisseur ? "Modifier" : "Créer"}</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

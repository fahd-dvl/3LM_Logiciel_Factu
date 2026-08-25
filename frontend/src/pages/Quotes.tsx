// pages/Quotes.tsx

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
  FileText,
  Download,
  Eye,
  CheckCircle,
  Calendar,
  Filter,
  X,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  X as XIcon,
  Send,
  Check,
  Ban,
  RefreshCw,
  AlertCircle,
  Loader2,
} from "lucide-react";

import { formatCurrency, formatDate } from "../lib/utils";

import { useNavigate } from "react-router-dom";

import { quotesApi, type Quote } from "../lib/api";

export default function Quotes() {
  const navigate = useNavigate();

  // ============================================================
  // STATE
  // ============================================================

  const [quotes, setQuotes] = useState<Quote[]>([]);

  const [loading, setLoading] = useState(true);

  const [refreshing, setRefreshing] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState("");

  const [statusFilter, setStatusFilter] = useState("all");

  const [clientFilter, setClientFilter] = useState("all");

  const [dateFrom, setDateFrom] = useState("");

  const [dateTo, setDateTo] = useState("");

  const [amountMin, setAmountMin] = useState("");

  const [amountMax, setAmountMax] = useState("");

  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  const [sortBy, setSortBy] = useState("date");

  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  const [selectedQuote, setSelectedQuote] = useState<Quote | null>(null);

  const [showViewModal, setShowViewModal] = useState(false);

  const [actionLoading, setActionLoading] = useState<number | null>(null);

  // ============================================================
  // CHARGEMENT INITIAL
  // ============================================================

  useEffect(() => {
    loadQuotes();
  }, []);

  // ============================================================
  // CHARGER LES DEVIS
  // ============================================================

  const loadQuotes = async () => {
    try {
      setLoading(true);
      setError(null);

      const data = await quotesApi.getAll();

      setQuotes(data);
    } catch (error) {
      console.error("Failed to load quotes:", error);

      setError(
        "Impossible de charger les devis. Veuillez réessayer plus tard.",
      );

      setQuotes([]);
    } finally {
      setLoading(false);
    }
  };

  // ============================================================
  // ACTUALISER
  // ============================================================

  const handleRefresh = async () => {
    try {
      setRefreshing(true);
      setError(null);

      const data = await quotesApi.getAll();

      setQuotes(data);
    } catch (error) {
      console.error("Failed to refresh quotes:", error);

      setError("Impossible d'actualiser les devis.");
    } finally {
      setRefreshing(false);
    }
  };

  // ============================================================
  // CHANGEMENT DE STATUT
  // ============================================================

  const handleChangeStatus = async (
    id: number,
    newStatus: Quote["statut"],
    actionLabel: string,
  ) => {
    const confirmMessage = `Êtes-vous sûr de vouloir ${actionLabel} ce devis ?`;

    if (!confirm(confirmMessage)) {
      return;
    }

    setActionLoading(id);

    try {
      await quotesApi.changeStatus(id, newStatus);

      await loadQuotes();
    } catch (error: any) {
      console.error("Failed to change quote status:", error);

      const errorMessage =
        error?.response?.data?.message ||
        "Erreur lors du changement de statut.";

      alert(errorMessage);
    } finally {
      setActionLoading(null);
    }
  };

  // ============================================================
  // CONVERSION DEVIS -> FACTURE
  // ============================================================

  const handleConvertToInvoice = async (id: number) => {
    if (!confirm("Voulez-vous convertir ce devis en facture ?")) {
      return;
    }

    setActionLoading(id);

    try {
      await quotesApi.convertToInvoice(id);

      await loadQuotes();

      alert("Devis converti en facture avec succès !");
    } catch (error: any) {
      console.error("Failed to convert quote:", error);

      const errorMessage =
        error?.response?.data?.message || "Erreur lors de la conversion.";

      alert(errorMessage);
    } finally {
      setActionLoading(null);
    }
  };

  // ============================================================
  // TELECHARGER PDF
  // ============================================================

  const handleDownload = async (quote: Quote) => {
    try {
      setActionLoading(quote.id);

      const pdfBlob = await quotesApi.downloadPdf(quote.id);

      const url = window.URL.createObjectURL(pdfBlob);

      const link = document.createElement("a");

      link.href = url;

      link.download = `devis_${quote.numero}.pdf`;

      document.body.appendChild(link);

      link.click();

      link.remove();

      window.URL.revokeObjectURL(url);
    } catch (error: any) {
      console.error("Failed to download quote PDF:", error);

      const errorMessage =
        error?.response?.data?.message ||
        "Impossible de télécharger le PDF du devis.";

      alert(errorMessage);
    } finally {
      setActionLoading(null);
    }
  };

  // ============================================================
  // FILTRAGE + TRI
  // ============================================================

  const filteredQuotes = quotes
    .filter((quote) => {
      const search = searchTerm.toLowerCase();

      const matchesSearch =
        quote.numero.toLowerCase().includes(search) ||
        (quote.client?.nom || "").toLowerCase().includes(search);

      const matchesStatus =
        statusFilter === "all" || quote.statut === statusFilter;

      const matchesClient =
        clientFilter === "all" || quote.client?.nom === clientFilter;

      const matchesDateFrom =
        !dateFrom || new Date(quote.date_creation) >= new Date(dateFrom);

      const matchesDateTo =
        !dateTo || new Date(quote.date_creation) <= new Date(dateTo);

      const matchesAmountMin =
        !amountMin || quote.total_ttc >= parseFloat(amountMin);

      const matchesAmountMax =
        !amountMax || quote.total_ttc <= parseFloat(amountMax);

      return (
        matchesSearch &&
        matchesStatus &&
        matchesClient &&
        matchesDateFrom &&
        matchesDateTo &&
        matchesAmountMin &&
        matchesAmountMax
      );
    })
    .sort((a, b) => {
      let comparison = 0;

      switch (sortBy) {
        case "date":
          comparison =
            new Date(a.date_creation).getTime() -
            new Date(b.date_creation).getTime();

          break;

        case "amount":
          comparison = a.total_ttc - b.total_ttc;

          break;

        case "client":
          comparison = (a.client?.nom || "").localeCompare(b.client?.nom || "");

          break;

        case "status":
          comparison = a.statut.localeCompare(b.statut);

          break;

        default:
          comparison = 0;
      }

      return sortOrder === "asc" ? comparison : -comparison;
    });

  // ============================================================
  // CLIENTS
  // ============================================================

  const clients = [
    ...new Set(quotes.map((q) => q.client?.nom).filter(Boolean)),
  ];

  // ============================================================
  // VOIR
  // ============================================================

  const handleView = (quote: Quote) => {
    setSelectedQuote(quote);
    setShowViewModal(true);
  };

  // ============================================================
  // SUPPRIMER
  // ============================================================

  const handleDelete = async (id: number) => {
    if (!confirm("Êtes-vous sûr de vouloir supprimer ce devis ?")) {
      return;
    }

    try {
      await quotesApi.delete(id);

      setQuotes((currentQuotes) => currentQuotes.filter((q) => q.id !== id));
    } catch (error: any) {
      console.error("Failed to delete quote:", error);

      const errorMessage =
        error?.response?.data?.message || "Impossible de supprimer le devis.";

      alert(errorMessage);
    }
  };

  // ============================================================
  // TRI
  // ============================================================

  const handleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortBy(field);
      setSortOrder("asc");
    }
  };

  const getSortIcon = (field: string) => {
    if (sortBy !== field) {
      return <ArrowUpDown className="h-4 w-4" />;
    }

    return sortOrder === "asc" ? (
      <ArrowUp className="h-4 w-4" />
    ) : (
      <ArrowDown className="h-4 w-4" />
    );
  };

  // ============================================================
  // RESET FILTRES
  // ============================================================

  const clearFilters = () => {
    setSearchTerm("");
    setStatusFilter("all");
    setClientFilter("all");
    setDateFrom("");
    setDateTo("");
    setAmountMin("");
    setAmountMax("");
  };

  // ============================================================
  // LABELS STATUT
  // ============================================================

  const getStatusLabel = (status: string) => {
    switch (status) {
      case "BROUILLON":
        return "Brouillon";

      case "ENVOYE":
        return "Envoyé";

      case "ACCEPTE":
        return "Accepté";

      case "REFUSE":
        return "Refusé";

      case "EXPIRE":
        return "Expiré";

      case "CONVERTI":
        return "Converti";

      default:
        return status;
    }
  };

  // ============================================================
  // COULEUR STATUT
  // ============================================================

  const getStatusColor = (status: string) => {
    switch (status) {
      case "ACCEPTE":
        return "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400";

      case "ENVOYE":
        return "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400";

      case "REFUSE":
        return "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400";

      case "EXPIRE":
        return "bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300";

      case "CONVERTI":
        return "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400";

      case "BROUILLON":
        return "bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300";

      default:
        return "bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300";
    }
  };

  // ============================================================
  // ACTIONS DISPONIBLES
  // ============================================================

  const getAvailableActions = (statut: string) => {
    switch (statut) {
      case "BROUILLON":
        return {
          canEdit: true,
          canDelete: true,
          canSend: true,
          canAccept: false,
          canRefuse: false,
          canConvert: false,
        };

      case "ENVOYE":
        return {
          canEdit: false,
          canDelete: false,
          canSend: false,
          canAccept: true,
          canRefuse: true,
          canConvert: false,
        };

      case "ACCEPTE":
        return {
          canEdit: false,
          canDelete: false,
          canSend: false,
          canAccept: false,
          canRefuse: false,
          canConvert: true,
        };

      case "REFUSE":
      case "EXPIRE":
      case "CONVERTI":
        return {
          canEdit: false,
          canDelete: false,
          canSend: false,
          canAccept: false,
          canRefuse: false,
          canConvert: false,
        };

      default:
        return {
          canEdit: false,
          canDelete: false,
          canSend: false,
          canAccept: false,
          canRefuse: false,
          canConvert: false,
        };
    }
  };

  // ============================================================
  // RENDER
  // ============================================================

  return (
    <div className="space-y-6">
      {/* HEADER */}

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">
            Devis
          </h1>

          <p className="text-gray-500 dark:text-gray-400 mt-1">
            Gérez vos devis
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

          <Button onClick={() => navigate("/quotes/new")}>
            <Plus className="h-4 w-4 mr-2" />
            Nouveau devis
          </Button>

          {/* ❌ EXPORT CSV SUPPRIMÉ */}
        </div>
      </div>

      {/* INFO EXPIRATION */}

      <div
        className="
        flex items-start gap-3
        p-4
        bg-blue-50
        dark:bg-blue-900/20
        border
        border-blue-200
        dark:border-blue-800
        rounded-lg
      "
      >
        <RefreshCw
          className="
          h-5 w-5
          text-blue-600
          dark:text-blue-400
          mt-0.5
        "
        />

        <div>
          <p className="font-medium text-blue-800 dark:text-blue-300">
            Mise à jour automatique des devis
          </p>

          <p className="text-sm text-blue-700 dark:text-blue-400 mt-1">
            Les devis dont la date de validité est dépassée sont automatiquement
            marqués comme
            <strong> expirés </strong>
            par le backend. Cliquez sur Actualiser pour récupérer immédiatement
            leur nouveau statut.
          </p>
        </div>
      </div>

      {/* ERREUR */}

      {error && (
        <div
          className="
          flex items-center gap-2
          p-3
          bg-red-50
          dark:bg-red-900/20
          border
          border-red-200
          dark:border-red-800
          rounded-lg
        "
        >
          <AlertCircle
            className="
            h-4 w-4
            text-red-600
            dark:text-red-400
          "
          />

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
        clientFilter !== "all" ||
        dateFrom ||
        dateTo ||
        amountMin ||
        amountMax) && (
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

      {/* CARD */}

      <Card>
        <CardHeader>
          <CardTitle>Liste des devis</CardTitle>

          <CardDescription>{filteredQuotes.length} devis</CardDescription>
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
              Date
              {getSortIcon("date")}
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleSort("amount")}
              className={
                sortBy === "amount" ? "bg-gray-100 dark:bg-gray-800" : ""
              }
            >
              Montant
              {getSortIcon("amount")}
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleSort("client")}
              className={
                sortBy === "client" ? "bg-gray-100 dark:bg-gray-800" : ""
              }
            >
              Client
              {getSortIcon("client")}
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() => handleSort("status")}
              className={
                sortBy === "status" ? "bg-gray-100 dark:bg-gray-800" : ""
              }
            >
              Statut
              {getSortIcon("status")}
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

            <div className="grid gap-4 md:grid-cols-3">
              {/* SEARCH */}

              <div className="relative">
                <Search
                  className="
                  absolute
                  left-3
                  top-1/2
                  transform
                  -translate-y-1/2
                  h-4 w-4
                  text-gray-400
                "
                />

                <Input
                  placeholder="Rechercher..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>

              {/* STATUS */}

              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">Tous les statuts</option>

                <option value="BROUILLON">Brouillon</option>

                <option value="ENVOYE">Envoyé</option>

                <option value="ACCEPTE">Accepté</option>

                <option value="REFUSE">Refusé</option>

                <option value="EXPIRE">Expiré</option>

                <option value="CONVERTI">Converti</option>
              </Select>

              {/* CLIENT */}

              <Select
                value={clientFilter}
                onChange={(e) => setClientFilter(e.target.value)}
              >
                <option value="all">Tous les clients</option>

                {clients.map((client) => (
                  <option key={client} value={client}>
                    {client}
                  </option>
                ))}
              </Select>
            </div>

            {/* FILTRES AVANCES */}

            {showAdvancedFilters && (
              <div
                className="
                mt-4
                grid
                gap-4
                md:grid-cols-4
                p-4
                bg-gray-50
                dark:bg-gray-800
                rounded-lg
              "
              >
                <div className="space-y-2">
                  <label className="text-sm font-medium">Date de début</label>

                  <div className="relative">
                    <Calendar
                      className="
                      absolute
                      left-3
                      top-1/2
                      transform
                      -translate-y-1/2
                      h-4 w-4
                      text-gray-400
                    "
                    />

                    <Input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Date de fin</label>

                  <div className="relative">
                    <Calendar
                      className="
                      absolute
                      left-3
                      top-1/2
                      transform
                      -translate-y-1/2
                      h-4 w-4
                      text-gray-400
                    "
                    />

                    <Input
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Montant min</label>

                  <Input
                    type="number"
                    placeholder="Min"
                    value={amountMin}
                    onChange={(e) => setAmountMin(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Montant max</label>

                  <Input
                    type="number"
                    placeholder="Max"
                    value={amountMax}
                    onChange={(e) => setAmountMax(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          {/* LISTE */}

          {loading ? (
            <div className="text-center py-8 text-gray-500">
              <Loader2
                className="
                h-6 w-6
                mx-auto
                mb-2
                animate-spin
              "
              />
              Chargement...
            </div>
          ) : filteredQuotes.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              Aucun devis trouvé
            </div>
          ) : (
            <div className="space-y-4">
              {filteredQuotes.map((quote) => {
                const actions = getAvailableActions(quote.statut);

                const isLoading = actionLoading === quote.id;

                return (
                  <div
                    key={quote.id}
                    className="
                        border
                        border-gray-200
                        dark:border-gray-700
                        rounded-lg
                        p-4
                        hover:bg-gray-50
                        dark:hover:bg-gray-800
                        transition-colors
                      "
                  >
                    <div className="flex items-center justify-between gap-4">
                      {/* INFORMATIONS */}

                      <div className="flex items-center gap-4">
                        <div
                          className="
                            h-10
                            w-10
                            rounded-full
                            bg-blue-100
                            dark:bg-blue-900/30
                            flex
                            items-center
                            justify-center
                          "
                        >
                          <FileText
                            className="
                              h-5
                              w-5
                              text-blue-600
                              dark:text-blue-400
                            "
                          />
                        </div>

                        <div>
                          <h3 className="font-semibold">{quote.numero}</h3>

                          <p className="text-sm text-gray-500">
                            {quote.client?.nom || ""}
                          </p>

                          <p className="text-xs text-gray-400">
                            {formatDate(quote.date_creation)}
                            {" • "}
                            Valide jusqu'au : {formatDate(quote.date_validite)}
                          </p>
                        </div>
                      </div>

                      {/* MONTANT + STATUT */}

                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <p className="font-semibold text-lg">
                            {formatCurrency(quote.total_ttc)}
                          </p>

                          <span
                            className={`
                                text-xs
                                px-2
                                py-1
                                rounded-full
                                ${getStatusColor(quote.statut)}
                              `}
                          >
                            {getStatusLabel(quote.statut)}
                          </span>
                        </div>

                        {/* ACTIONS */}

                        <div
                          className="
                            flex
                            gap-1
                            flex-wrap
                            justify-end
                          "
                        >
                          {/* VOIR */}

                          <Button
                            variant="outline"
                            size="icon"
                            onClick={() => handleView(quote)}
                            title="Voir"
                            disabled={isLoading}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>

                          {/* TELECHARGER PDF */}

                          <Button
                            variant="outline"
                            size="icon"
                            onClick={() => handleDownload(quote)}
                            title="Télécharger le PDF"
                            disabled={isLoading}
                          >
                            {isLoading ? (
                              <Loader2
                                className="
                                  h-4
                                  w-4
                                  animate-spin
                                "
                              />
                            ) : (
                              <Download className="h-4 w-4" />
                            )}
                          </Button>

                          {/* MODIFIER */}

                          {actions.canEdit && (
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() =>
                                navigate(`/quotes/${quote.id}/edit`)
                              }
                              title="Modifier"
                              disabled={isLoading}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                          )}

                          {/* ENVOYER */}

                          {actions.canSend && (
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() =>
                                handleChangeStatus(
                                  quote.id,
                                  "ENVOYE",
                                  "envoyer",
                                )
                              }
                              title="Envoyer"
                              disabled={isLoading}
                              className="
                                  text-blue-600
                                  hover:text-blue-700
                                "
                            >
                              {isLoading ? (
                                <Loader2
                                  className="
                                    h-4
                                    w-4
                                    animate-spin
                                  "
                                />
                              ) : (
                                <Send className="h-4 w-4" />
                              )}
                            </Button>
                          )}

                          {/* ACCEPTER */}

                          {actions.canAccept && (
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() =>
                                handleChangeStatus(
                                  quote.id,
                                  "ACCEPTE",
                                  "accepter",
                                )
                              }
                              title="Accepter"
                              disabled={isLoading}
                              className="
                                  text-green-600
                                  hover:text-green-700
                                "
                            >
                              {isLoading ? (
                                <Loader2
                                  className="
                                    h-4
                                    w-4
                                    animate-spin
                                  "
                                />
                              ) : (
                                <Check className="h-4 w-4" />
                              )}
                            </Button>
                          )}

                          {/* REFUSER */}

                          {actions.canRefuse && (
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() =>
                                handleChangeStatus(
                                  quote.id,
                                  "REFUSE",
                                  "refuser",
                                )
                              }
                              title="Refuser"
                              disabled={isLoading}
                              className="
                                  text-red-600
                                  hover:text-red-700
                                "
                            >
                              {isLoading ? (
                                <Loader2
                                  className="
                                    h-4
                                    w-4
                                    animate-spin
                                  "
                                />
                              ) : (
                                <Ban className="h-4 w-4" />
                              )}
                            </Button>
                          )}

                          {/* CONVERTIR */}

                          {actions.canConvert && (
                            <Button
                              variant="default"
                              size="sm"
                              onClick={() => handleConvertToInvoice(quote.id)}
                              disabled={isLoading}
                              className="
                                  bg-blue-600
                                  hover:bg-blue-700
                                "
                            >
                              {isLoading ? (
                                <Loader2
                                  className="
                                    h-4
                                    w-4
                                    mr-2
                                    animate-spin
                                  "
                                />
                              ) : (
                                <CheckCircle
                                  className="
                                    h-4
                                    w-4
                                    mr-2
                                  "
                                />
                              )}
                              Convertir
                            </Button>
                          )}

                          {/* SUPPRIMER */}

                          {actions.canDelete && (
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() => handleDelete(quote.id)}
                              title="Supprimer"
                              disabled={isLoading}
                              className="
                                  text-red-600
                                  hover:text-red-700
                                "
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

      {/* MODALE DETAILS */}

      {showViewModal && selectedQuote && (
        <div
          className="
            fixed
            inset-0
            bg-black
            bg-opacity-50
            flex
            items-center
            justify-center
            z-50
            p-4
          "
        >
          <div
            className="
              bg-white
              dark:bg-gray-800
              rounded-lg
              max-w-2xl
              w-full
              max-h-[90vh]
              overflow-y-auto
            "
          >
            <div className="p-6">
              <div
                className="
                  flex
                  items-center
                  justify-between
                  mb-6
                "
              >
                <h2 className="text-2xl font-bold">
                  Devis {selectedQuote.numero}
                </h2>

                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setShowViewModal(false)}
                >
                  <XIcon className="h-5 w-5" />
                </Button>
              </div>

              <div className="space-y-6">
                {/* INFORMATIONS */}

                <div
                  className="
                    grid
                    grid-cols-2
                    gap-4
                  "
                >
                  <div
                    className="
                      bg-blue-50
                      dark:bg-blue-900/20
                      p-4
                      rounded-lg
                    "
                  >
                    <p className="text-sm text-gray-500 mb-1">Client</p>

                    <p className="font-semibold">
                      {selectedQuote.client?.nom || ""}
                    </p>
                  </div>

                  <div
                    className="
                      bg-green-50
                      dark:bg-green-900/20
                      p-4
                      rounded-lg
                    "
                  >
                    <p className="text-sm text-gray-500 mb-1">Date</p>

                    <p className="font-semibold">
                      {formatDate(selectedQuote.date_creation)}
                    </p>
                  </div>

                  <div
                    className="
                      bg-yellow-50
                      dark:bg-yellow-900/20
                      p-4
                      rounded-lg
                    "
                  >
                    <p className="text-sm text-gray-500 mb-1">Validité</p>

                    <p className="font-semibold">
                      {formatDate(selectedQuote.date_validite)}
                    </p>
                  </div>

                  <div
                    className="
                      bg-purple-50
                      dark:bg-purple-900/20
                      p-4
                      rounded-lg
                    "
                  >
                    <p className="text-sm text-gray-500 mb-1">Statut</p>

                    <span
                      className={`
                          inline-block
                          px-3
                          py-1
                          rounded-full
                          text-sm
                          font-medium
                          ${getStatusColor(selectedQuote.statut)}
                        `}
                    >
                      {getStatusLabel(selectedQuote.statut)}
                    </span>
                  </div>
                </div>

                {/* EXPIRATION */}

                {selectedQuote.statut === "EXPIRE" && (
                  <div
                    className="
                      p-4
                      bg-gray-50
                      dark:bg-gray-700
                      rounded-lg
                    "
                  >
                    <p className="font-medium">Ce devis a expiré.</p>

                    <p className="text-sm text-gray-500 mt-1">
                      Sa date de validité est dépassée. Le changement vers
                      EXPIRE a été effectué automatiquement par le backend.
                    </p>
                  </div>
                )}

                {/* MONTANT */}

                <div
                  className="
                    bg-gray-50
                    dark:bg-gray-700
                    p-6
                    rounded-lg
                  "
                >
                  <div
                    className="
                      flex
                      justify-between
                      items-center
                    "
                  >
                    <span>Montant total</span>

                    <span
                      className="
                        text-3xl
                        font-bold
                        text-blue-600
                        dark:text-blue-400
                      "
                    >
                      {formatCurrency(selectedQuote.total_ttc)}
                    </span>
                  </div>
                </div>

                {/* ACTIONS MODALE */}

                <div
                  className="
                    flex
                    gap-2
                    justify-end
                    flex-wrap
                  "
                >
                  {/* TELECHARGER PDF */}

                  <Button
                    variant="outline"
                    onClick={async () => {
                      await handleDownload(selectedQuote);

                      setShowViewModal(false);
                    }}
                  >
                    <Download
                      className="
                        h-4
                        w-4
                        mr-2
                      "
                    />
                    Télécharger PDF
                  </Button>

                  {/* BROUILLON */}

                  {selectedQuote.statut === "BROUILLON" && (
                    <>
                      <Button
                        onClick={() => {
                          setShowViewModal(false);

                          navigate(`/quotes/${selectedQuote.id}/edit`);
                        }}
                      >
                        <Edit
                          className="
                            h-4
                            w-4
                            mr-2
                          "
                        />
                        Modifier
                      </Button>

                      <Button
                        onClick={() => {
                          setShowViewModal(false);

                          handleChangeStatus(
                            selectedQuote.id,
                            "ENVOYE",
                            "envoyer",
                          );
                        }}
                        className="
                            bg-blue-600
                            hover:bg-blue-700
                          "
                      >
                        <Send
                          className="
                            h-4
                            w-4
                            mr-2
                          "
                        />
                        Envoyer
                      </Button>
                    </>
                  )}

                  {/* ENVOYE */}

                  {selectedQuote.statut === "ENVOYE" && (
                    <>
                      <Button
                        onClick={() => {
                          setShowViewModal(false);

                          handleChangeStatus(
                            selectedQuote.id,
                            "ACCEPTE",
                            "accepter",
                          );
                        }}
                        className="
                            bg-green-600
                            hover:bg-green-700
                          "
                      >
                        <Check
                          className="
                            h-4
                            w-4
                            mr-2
                          "
                        />
                        Accepter
                      </Button>

                      <Button
                        variant="destructive"
                        onClick={() => {
                          setShowViewModal(false);

                          handleChangeStatus(
                            selectedQuote.id,
                            "REFUSE",
                            "refuser",
                          );
                        }}
                      >
                        <Ban
                          className="
                            h-4
                            w-4
                            mr-2
                          "
                        />
                        Refuser
                      </Button>
                    </>
                  )}

                  {/* ACCEPTE */}

                  {selectedQuote.statut === "ACCEPTE" && (
                    <Button
                      onClick={() => {
                        setShowViewModal(false);

                        handleConvertToInvoice(selectedQuote.id);
                      }}
                      className="
                          bg-blue-600
                          hover:bg-blue-700
                        "
                    >
                      <CheckCircle
                        className="
                          h-4
                          w-4
                          mr-2
                        "
                      />
                      Convertir en facture
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

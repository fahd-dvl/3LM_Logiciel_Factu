// pages/Invoices.tsx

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
  Clock,
} from "lucide-react";

import { formatCurrency, formatDate } from "../lib/utils";

import { useNavigate } from "react-router-dom";

import { invoicesApi, type Invoice } from "../lib/api";

export default function Invoices() {
  const navigate = useNavigate();

  // ============================================================
  // STATE
  // ============================================================

  const [invoices, setInvoices] = useState<Invoice[]>([]);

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

  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);

  const [showViewModal, setShowViewModal] = useState(false);

  const [actionLoading, setActionLoading] = useState<number | null>(null);

  // ============================================================
  // CHARGEMENT INITIAL
  // ============================================================

  useEffect(() => {
    loadInvoices();
  }, []);

  // ============================================================
  // CHARGER LES FACTURES
  // ============================================================

  const loadInvoices = async () => {
    try {
      setLoading(true);
      setError(null);

      const data = await invoicesApi.getAll();

      setInvoices(data);
    } catch (error) {
      console.error("Failed to load invoices:", error);

      setError(
        "Impossible de charger les factures. Veuillez réessayer plus tard.",
      );

      setInvoices([]);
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

      const data = await invoicesApi.getAll();

      setInvoices(data);
    } catch (error) {
      console.error("Failed to refresh invoices:", error);

      setError("Impossible d'actualiser les factures.");
    } finally {
      setRefreshing(false);
    }
  };

  // ============================================================
  // TELECHARGER PDF
  // ============================================================

  const handleDownload = async (invoice: Invoice) => {
    try {
      setActionLoading(invoice.id);

      const pdfBlob = await invoicesApi.downloadPdf(invoice.id);

      const url = window.URL.createObjectURL(pdfBlob);

      const link = document.createElement("a");

      link.href = url;

      link.download = `facture_${invoice.numero}.pdf`;

      document.body.appendChild(link);

      link.click();

      link.remove();

      window.URL.revokeObjectURL(url);
    } catch (error: any) {
      console.error("Failed to download invoice PDF:", error);

      const errorMessage =
        error?.response?.data?.message ||
        "Impossible de télécharger le PDF de la facture.";

      alert(errorMessage);
    } finally {
      setActionLoading(null);
    }
  };

  // ============================================================
  // CHANGEMENT DE STATUT
  // ============================================================

  const handleChangeStatus = async (
    id: number,
    newStatus: Invoice["statut"],
    actionLabel: string,
  ) => {
    const confirmMessage = `Êtes-vous sûr de vouloir ${actionLabel} cette facture ?`;

    if (!confirm(confirmMessage)) {
      return;
    }

    setActionLoading(id);

    try {
      await invoicesApi.changeStatus(id, newStatus);

      await loadInvoices();
    } catch (error: any) {
      console.error("Failed to change invoice status:", error);

      const errorMessage =
        error?.response?.data?.message ||
        "Erreur lors du changement de statut.";

      alert(errorMessage);
    } finally {
      setActionLoading(null);
    }
  };

  // ============================================================
  // FILTRAGE + TRI
  // ============================================================

  const filteredInvoices = invoices
    .filter((invoice) => {
      const search = searchTerm.toLowerCase();

      const matchesSearch =
        invoice.numero.toLowerCase().includes(search) ||
        (invoice.client?.nom || "").toLowerCase().includes(search);

      const matchesStatus =
        statusFilter === "all" || invoice.statut === statusFilter;

      const matchesClient =
        clientFilter === "all" || invoice.client?.nom === clientFilter;

      const matchesDateFrom =
        !dateFrom || new Date(invoice.date_emission) >= new Date(dateFrom);

      const matchesDateTo =
        !dateTo || new Date(invoice.date_emission) <= new Date(dateTo);

      const matchesAmountMin =
        !amountMin || invoice.total_ttc >= parseFloat(amountMin);

      const matchesAmountMax =
        !amountMax || invoice.total_ttc <= parseFloat(amountMax);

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
            new Date(a.date_emission).getTime() -
            new Date(b.date_emission).getTime();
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
    ...new Set(invoices.map((invoice) => invoice.client?.nom).filter(Boolean)),
  ];

  // ============================================================
  // VOIR
  // ============================================================

  const handleView = (invoice: Invoice) => {
    setSelectedInvoice(invoice);
    setShowViewModal(true);
  };

  // ============================================================
  // SUPPRIMER
  // ============================================================

  const handleDelete = async (id: number) => {
    if (!confirm("Êtes-vous sûr de vouloir supprimer cette facture ?")) {
      return;
    }

    try {
      await invoicesApi.delete(id);

      setInvoices((currentInvoices) =>
        currentInvoices.filter((invoice) => invoice.id !== id),
      );
    } catch (error: any) {
      console.error("Failed to delete invoice:", error);

      const errorMessage =
        error?.response?.data?.message || "Impossible de supprimer la facture.";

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

      case "ENVOYEE":
        return "Envoyée";

      case "PARTIELLEMENT_PAYEE":
        return "Partiellement payée";

      case "PAYEE":
        return "Payée";

      case "EN_RETARD":
        return "En retard";

      case "ANNULEE":
        return "Annulée";

      default:
        return status;
    }
  };

  // ============================================================
  // COULEURS STATUT
  // ============================================================

  const getStatusColor = (status: string) => {
    switch (status) {
      case "BROUILLON":
        return "bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300";

      case "ENVOYEE":
        return "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400";

      case "PARTIELLEMENT_PAYEE":
        return "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400";

      case "PAYEE":
        return "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400";

      case "EN_RETARD":
        return "bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400";

      case "ANNULEE":
        return "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400";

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
          canPartialPayment: false,
          canPay: false,
          canLate: false,
          canCancel: true,
        };

      case "ENVOYEE":
        return {
          canEdit: false,
          canDelete: false,
          canSend: false,
          canPartialPayment: true,
          canPay: true,
          canLate: true,
          canCancel: true,
        };

      case "PARTIELLEMENT_PAYEE":
        return {
          canEdit: false,
          canDelete: false,
          canSend: false,
          canPartialPayment: false,
          canPay: true,
          canLate: true,
          canCancel: true,
        };

      case "EN_RETARD":
        return {
          canEdit: false,
          canDelete: false,
          canSend: false,
          canPartialPayment: true,
          canPay: true,
          canLate: false,
          canCancel: true,
        };

      case "PAYEE":
      case "ANNULEE":
        return {
          canEdit: false,
          canDelete: false,
          canSend: false,
          canPartialPayment: false,
          canPay: false,
          canLate: false,
          canCancel: false,
        };

      default:
        return {
          canEdit: false,
          canDelete: false,
          canSend: false,
          canPartialPayment: false,
          canPay: false,
          canLate: false,
          canCancel: false,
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
            Factures
          </h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            Gérez vos factures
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
          <Button onClick={() => navigate("/invoices/new")}>
            <Plus className="h-4 w-4 mr-2" />
            Nouvelle facture
          </Button>
          {/* ❌ EXPORT CSV SUPPRIMÉ */}
        </div>
      </div>

      {/* INFO STATUTS */}
      <div
        className="
          flex items-start gap-3 p-4
          bg-blue-50 dark:bg-blue-900/20
          border border-blue-200 dark:border-blue-800 rounded-lg
        "
      >
        <RefreshCw className="h-5 w-5 text-blue-600 dark:text-blue-400 mt-0.5" />
        <div>
          <p className="font-medium text-blue-800 dark:text-blue-300">
            Gestion du cycle de vie des factures
          </p>
          <p className="text-sm text-blue-700 dark:text-blue-400 mt-1">
            Les factures suivent un cycle de statut contrôlé par le backend. Les
            transitions invalides sont automatiquement refusées.
          </p>
        </div>
      </div>

      {/* ERREUR */}
      {error && (
        <div
          className="
            flex items-center gap-2 p-3
            bg-red-50 dark:bg-red-900/20
            border border-red-200 dark:border-red-800 rounded-lg
          "
        >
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
          <CardTitle>Liste des factures</CardTitle>
          <CardDescription>
            {filteredInvoices.length} facture
            {filteredInvoices.length !== 1 ? "s" : ""}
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
                <option value="BROUILLON">Brouillon</option>
                <option value="ENVOYEE">Envoyée</option>
                <option value="PARTIELLEMENT_PAYEE">Partiellement payée</option>
                <option value="PAYEE">Payée</option>
                <option value="EN_RETARD">En retard</option>
                <option value="ANNULEE">Annulée</option>
              </Select>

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
              <div className="mt-4 grid gap-4 md:grid-cols-4 p-4 bg-gray-50 dark:bg-gray-800 rounded-lg">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Date de début</label>
                  <div className="relative">
                    <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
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
                    <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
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
              <Loader2 className="h-6 w-6 mx-auto mb-2 animate-spin" />
              Chargement...
            </div>
          ) : filteredInvoices.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              Aucune facture trouvée
            </div>
          ) : (
            <div className="space-y-4">
              {filteredInvoices.map((invoice) => {
                const actions = getAvailableActions(invoice.statut);
                const isLoading = actionLoading === invoice.id;

                return (
                  <div
                    key={invoice.id}
                    className="
                      border border-gray-200 dark:border-gray-700 rounded-lg p-4
                      hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors
                    "
                  >
                    <div className="flex items-center justify-between gap-4">
                      {/* INFORMATIONS */}
                      <div className="flex items-center gap-4">
                        <div className="h-10 w-10 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center">
                          <FileText className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                        </div>
                        <div>
                          <h3 className="font-semibold">{invoice.numero}</h3>
                          <p className="text-sm text-gray-500">
                            {invoice.client?.nom || ""}
                          </p>
                          <p className="text-xs text-gray-400">
                            {formatDate(invoice.date_emission)}
                            {" • "}
                            Échéance : {formatDate(invoice.date_echeance)}
                          </p>
                        </div>
                      </div>

                      {/* MONTANT + STATUT + ACTIONS */}
                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <p className="font-semibold text-lg">
                            {formatCurrency(invoice.total_ttc)}
                          </p>
                          <span
                            className={`text-xs px-2 py-1 rounded-full ${getStatusColor(invoice.statut)}`}
                          >
                            {getStatusLabel(invoice.statut)}
                          </span>
                        </div>

                        {/* ACTIONS */}
                        <div className="flex gap-1 flex-wrap justify-end">
                          <Button
                            variant="outline"
                            size="icon"
                            onClick={() => handleView(invoice)}
                            title="Voir"
                            disabled={isLoading}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>

                          <Button
                            variant="outline"
                            size="icon"
                            onClick={() => handleDownload(invoice)}
                            title="Télécharger le PDF"
                            disabled={isLoading}
                          >
                            {isLoading ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Download className="h-4 w-4" />
                            )}
                          </Button>

                          {actions.canEdit && (
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() =>
                                navigate(`/invoices/${invoice.id}/edit`)
                              }
                              title="Modifier"
                              disabled={isLoading}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                          )}

                          {actions.canSend && (
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() =>
                                handleChangeStatus(
                                  invoice.id,
                                  "ENVOYEE",
                                  "envoyer",
                                )
                              }
                              title="Envoyer"
                              disabled={isLoading}
                              className="text-blue-600 hover:text-blue-700"
                            >
                              {isLoading ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Send className="h-4 w-4" />
                              )}
                            </Button>
                          )}

                          {actions.canPartialPayment && (
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() =>
                                handleChangeStatus(
                                  invoice.id,
                                  "PARTIELLEMENT_PAYEE",
                                  "marquer comme partiellement payée",
                                )
                              }
                              title="Partiellement payée"
                              disabled={isLoading}
                              className="text-blue-600 hover:text-blue-700"
                            >
                              {isLoading ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Clock className="h-4 w-4" />
                              )}
                            </Button>
                          )}

                          {actions.canPay && (
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() =>
                                handleChangeStatus(
                                  invoice.id,
                                  "PAYEE",
                                  "marquer comme payée",
                                )
                              }
                              title="Marquer comme payée"
                              disabled={isLoading}
                              className="text-green-600 hover:text-green-700"
                            >
                              {isLoading ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Check className="h-4 w-4" />
                              )}
                            </Button>
                          )}

                          {actions.canLate && (
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() =>
                                handleChangeStatus(
                                  invoice.id,
                                  "EN_RETARD",
                                  "marquer comme en retard",
                                )
                              }
                              title="En retard"
                              disabled={isLoading}
                              className="text-orange-600 hover:text-orange-700"
                            >
                              {isLoading ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Clock className="h-4 w-4" />
                              )}
                            </Button>
                          )}

                          {actions.canCancel && (
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() =>
                                handleChangeStatus(
                                  invoice.id,
                                  "ANNULEE",
                                  "annuler",
                                )
                              }
                              title="Annuler"
                              disabled={isLoading}
                              className="text-red-600 hover:text-red-700"
                            >
                              {isLoading ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Ban className="h-4 w-4" />
                              )}
                            </Button>
                          )}

                          {actions.canDelete && (
                            <Button
                              variant="outline"
                              size="icon"
                              onClick={() => handleDelete(invoice.id)}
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

      {/* MODALE DETAILS */}
      {showViewModal && selectedInvoice && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-gray-800 rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-2xl font-bold">
                  Facture {selectedInvoice.numero}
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
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg">
                    <p className="text-sm text-gray-500 mb-1">Client</p>
                    <p className="font-semibold">
                      {selectedInvoice.client?.nom || ""}
                    </p>
                  </div>
                  <div className="bg-green-50 dark:bg-green-900/20 p-4 rounded-lg">
                    <p className="text-sm text-gray-500 mb-1">Date</p>
                    <p className="font-semibold">
                      {formatDate(selectedInvoice.date_emission)}
                    </p>
                  </div>
                  <div className="bg-yellow-50 dark:bg-yellow-900/20 p-4 rounded-lg">
                    <p className="text-sm text-gray-500 mb-1">Échéance</p>
                    <p className="font-semibold">
                      {formatDate(selectedInvoice.date_echeance)}
                    </p>
                  </div>
                  <div className="bg-purple-50 dark:bg-purple-900/20 p-4 rounded-lg">
                    <p className="text-sm text-gray-500 mb-1">Statut</p>
                    <span
                      className={`inline-block px-3 py-1 rounded-full text-sm font-medium ${getStatusColor(selectedInvoice.statut)}`}
                    >
                      {getStatusLabel(selectedInvoice.statut)}
                    </span>
                  </div>
                </div>

                {/* MESSAGES STATUT */}
                {selectedInvoice.statut === "BROUILLON" && (
                  <div className="p-4 bg-gray-50 dark:bg-gray-700 rounded-lg">
                    <p className="font-medium">
                      Cette facture est un brouillon.
                    </p>
                    <p className="text-sm text-gray-500 mt-1">
                      Elle peut encore être modifiée, envoyée ou annulée.
                    </p>
                  </div>
                )}

                {selectedInvoice.statut === "PAYEE" && (
                  <div className="p-4 bg-green-50 dark:bg-green-900/20 rounded-lg">
                    <p className="font-medium text-green-700 dark:text-green-400">
                      Cette facture est entièrement payée.
                    </p>
                  </div>
                )}

                {selectedInvoice.statut === "ANNULEE" && (
                  <div className="p-4 bg-red-50 dark:bg-red-900/20 rounded-lg">
                    <p className="font-medium text-red-700 dark:text-red-400">
                      Cette facture a été annulée.
                    </p>
                    <p className="text-sm text-gray-500 mt-1">
                      Aucune transition supplémentaire n'est autorisée.
                    </p>
                  </div>
                )}

                {selectedInvoice.statut === "PARTIELLEMENT_PAYEE" && (
                  <div className="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                    <p className="font-medium text-blue-700 dark:text-blue-400">
                      Cette facture est partiellement payée.
                    </p>
                  </div>
                )}

                {selectedInvoice.statut === "EN_RETARD" && (
                  <div className="p-4 bg-orange-50 dark:bg-orange-900/20 rounded-lg">
                    <p className="font-medium text-orange-700 dark:text-orange-400">
                      Cette facture est en retard.
                    </p>
                  </div>
                )}

                {/* MONTANT */}
                <div className="bg-gray-50 dark:bg-gray-700 p-6 rounded-lg">
                  <div className="flex justify-between items-center">
                    <span>Montant total</span>
                    <span className="text-3xl font-bold text-blue-600 dark:text-blue-400">
                      {formatCurrency(selectedInvoice.total_ttc)}
                    </span>
                  </div>
                </div>

                {/* ACTIONS MODALE */}
                <div className="flex gap-2 justify-end flex-wrap">
                  <Button
                    variant="outline"
                    onClick={async () => {
                      await handleDownload(selectedInvoice);
                      setShowViewModal(false);
                    }}
                  >
                    <Download className="h-4 w-4 mr-2" />
                    Télécharger PDF
                  </Button>

                  {selectedInvoice.statut === "BROUILLON" && (
                    <>
                      <Button
                        onClick={() => {
                          setShowViewModal(false);
                          navigate(`/invoices/${selectedInvoice.id}/edit`);
                        }}
                      >
                        <Edit className="h-4 w-4 mr-2" />
                        Modifier
                      </Button>
                      <Button
                        onClick={() => {
                          setShowViewModal(false);
                          handleChangeStatus(
                            selectedInvoice.id,
                            "ENVOYEE",
                            "envoyer",
                          );
                        }}
                        className="bg-blue-600 hover:bg-blue-700"
                      >
                        <Send className="h-4 w-4 mr-2" />
                        Envoyer
                      </Button>
                      <Button
                        variant="destructive"
                        onClick={() => {
                          setShowViewModal(false);
                          handleChangeStatus(
                            selectedInvoice.id,
                            "ANNULEE",
                            "annuler",
                          );
                        }}
                      >
                        <Ban className="h-4 w-4 mr-2" />
                        Annuler
                      </Button>
                    </>
                  )}

                  {selectedInvoice.statut === "ENVOYEE" && (
                    <>
                      <Button
                        onClick={() => {
                          setShowViewModal(false);
                          handleChangeStatus(
                            selectedInvoice.id,
                            "PARTIELLEMENT_PAYEE",
                            "marquer comme partiellement payée",
                          );
                        }}
                      >
                        <Clock className="h-4 w-4 mr-2" />
                        Paiement partiel
                      </Button>
                      <Button
                        onClick={() => {
                          setShowViewModal(false);
                          handleChangeStatus(
                            selectedInvoice.id,
                            "PAYEE",
                            "marquer comme payée",
                          );
                        }}
                        className="bg-green-600 hover:bg-green-700"
                      >
                        <Check className="h-4 w-4 mr-2" />
                        Payée
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => {
                          setShowViewModal(false);
                          handleChangeStatus(
                            selectedInvoice.id,
                            "EN_RETARD",
                            "marquer comme en retard",
                          );
                        }}
                        className="text-orange-600 hover:text-orange-700"
                      >
                        <Clock className="h-4 w-4 mr-2" />
                        En retard
                      </Button>
                      <Button
                        variant="destructive"
                        onClick={() => {
                          setShowViewModal(false);
                          handleChangeStatus(
                            selectedInvoice.id,
                            "ANNULEE",
                            "annuler",
                          );
                        }}
                      >
                        <Ban className="h-4 w-4 mr-2" />
                        Annuler
                      </Button>
                    </>
                  )}

                  {selectedInvoice.statut === "PARTIELLEMENT_PAYEE" && (
                    <>
                      <Button
                        onClick={() => {
                          setShowViewModal(false);
                          handleChangeStatus(
                            selectedInvoice.id,
                            "PAYEE",
                            "marquer comme payée",
                          );
                        }}
                        className="bg-green-600 hover:bg-green-700"
                      >
                        <Check className="h-4 w-4 mr-2" />
                        Payée
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => {
                          setShowViewModal(false);
                          handleChangeStatus(
                            selectedInvoice.id,
                            "EN_RETARD",
                            "marquer comme en retard",
                          );
                        }}
                        className="text-orange-600 hover:text-orange-700"
                      >
                        <Clock className="h-4 w-4 mr-2" />
                        En retard
                      </Button>
                      <Button
                        variant="destructive"
                        onClick={() => {
                          setShowViewModal(false);
                          handleChangeStatus(
                            selectedInvoice.id,
                            "ANNULEE",
                            "annuler",
                          );
                        }}
                      >
                        <Ban className="h-4 w-4 mr-2" />
                        Annuler
                      </Button>
                    </>
                  )}

                  {selectedInvoice.statut === "EN_RETARD" && (
                    <>
                      <Button
                        onClick={() => {
                          setShowViewModal(false);
                          handleChangeStatus(
                            selectedInvoice.id,
                            "PARTIELLEMENT_PAYEE",
                            "marquer comme partiellement payée",
                          );
                        }}
                      >
                        <Clock className="h-4 w-4 mr-2" />
                        Paiement partiel
                      </Button>
                      <Button
                        onClick={() => {
                          setShowViewModal(false);
                          handleChangeStatus(
                            selectedInvoice.id,
                            "PAYEE",
                            "marquer comme payée",
                          );
                        }}
                        className="bg-green-600 hover:bg-green-700"
                      >
                        <Check className="h-4 w-4 mr-2" />
                        Payée
                      </Button>
                      <Button
                        variant="destructive"
                        onClick={() => {
                          setShowViewModal(false);
                          handleChangeStatus(
                            selectedInvoice.id,
                            "ANNULEE",
                            "annuler",
                          );
                        }}
                      >
                        <Ban className="h-4 w-4 mr-2" />
                        Annuler
                      </Button>
                    </>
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

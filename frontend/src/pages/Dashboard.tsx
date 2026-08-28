import { useState, useEffect } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Select } from "../components/ui/select";

import {
  DollarSign,
  FileText,
  Users,
  TrendingUp,
  ArrowUpRight,
  ArrowDownRight,
  RefreshCw,
  AlertTriangle,
  Wallet,
} from "lucide-react";

import { formatCurrency, formatDate } from "../lib/utils";

import {
  dashboardApi,
  DashboardStats,
  RevenueEvolution,
  InvoiceStatusDistribution,
  DashboardTopClient,
  DashboardRecentInvoice,
  DashboardOverdueInvoice,
} from "../lib/api";

import {
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

export default function Dashboard() {
  // ============================================================
  // STATE
  // ============================================================

  const [selectedPeriod, setSelectedPeriod] = useState("month");

  const [loading, setLoading] = useState(false);

  const [statsData, setStatsData] = useState<DashboardStats | null>(null);

  const [revenueData, setRevenueData] = useState<RevenueEvolution[]>([]);

  const [invoiceStatusData, setInvoiceStatusData] = useState<
    InvoiceStatusDistribution[]
  >([]);

  const [topClients, setTopClients] = useState<DashboardTopClient[]>([]);

  const [recentInvoices, setRecentInvoices] = useState<
    DashboardRecentInvoice[]
  >([]);

  const [overdueInvoices, setOverdueInvoices] = useState<
    DashboardOverdueInvoice[]
  >([]);

  // ============================================================
  // PERIOD LABEL
  // ============================================================

  const getPeriodLabel = () => {
    switch (selectedPeriod) {
      case "week":
        return "Cette semaine";

      case "month":
        return "Ce mois";

      case "quarter":
        return "Ce trimestre";

      case "year":
        return "Cette année";

      default:
        return "Cette période";
    }
  };

  // ============================================================
  // STATUS LABEL
  // ============================================================

  const getInvoiceStatusLabel = (statut: string) => {
    switch (statut) {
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
        return statut;
    }
  };

  // ============================================================
  // STATUS COLOR
  // ============================================================

  const getInvoiceStatusColor = (statut: string) => {
    switch (statut) {
      case "BROUILLON":
        return "#94a3b8";

      case "ENVOYEE":
        return "#3b82f6";

      case "PARTIELLEMENT_PAYEE":
        return "#eab308";

      case "PAYEE":
        return "#22c55e";

      case "EN_RETARD":
        return "#ef4444";

      case "ANNULEE":
        return "#6b7280";

      default:
        return "#94a3b8";
    }
  };

  // ============================================================
  // LOAD DASHBOARD
  // ============================================================

  const loadDashboardData = async () => {
    try {
      setLoading(true);

      const [
        statsResponse,
        revenueResponse,
        statusResponse,
        clientsResponse,
        recentInvoicesResponse,
        overdueResponse,
      ] = await Promise.all([
        dashboardApi.getStats(),
        dashboardApi.getRevenueEvolution(),
        dashboardApi.getInvoiceStatus(),
        dashboardApi.getTopClients(),
        dashboardApi.getRecentInvoices(),
        dashboardApi.getOverdueInvoices(),
      ]);

      setStatsData(statsResponse);

      setRevenueData(revenueResponse);

      setInvoiceStatusData(statusResponse);

      setTopClients(clientsResponse);

      setRecentInvoices(recentInvoicesResponse);

      setOverdueInvoices(overdueResponse);
    } catch (error) {
      console.error("Erreur lors du chargement du dashboard :", error);
    } finally {
      setLoading(false);
    }
  };

  // ============================================================
  // INITIAL LOAD
  // ============================================================

  useEffect(() => {
    loadDashboardData();
  }, [selectedPeriod]);

  // ============================================================
  // REFRESH
  // ============================================================

  const refreshData = async () => {
    await loadDashboardData();
  };

  // ============================================================
  // RECHARTS DATA
  // ============================================================

  const formattedRevenueData = revenueData.map((item) => ({
    ...item,
    month: formatRevenuePeriod(item.period),
  }));

  const formattedStatusData = invoiceStatusData.map((item) => ({
    name: getInvoiceStatusLabel(item.statut),
    value: item.count,
    color: getInvoiceStatusColor(item.statut),
    statut: item.statut,
  }));

  // ============================================================
  // RENDER
  // ============================================================

  return (
    <div className="space-y-8">
      {/* ====================================================== */}
      {/* HEADER */}
      {/* ====================================================== */}

      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">
            Tableau de bord
          </h1>

          <p className="text-gray-500 dark:text-gray-400 mt-1">
            Vue d'ensemble de votre activité
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Select
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(e.target.value)}
          >
            <option value="week">Cette semaine</option>
            <option value="month">Ce mois</option>
            <option value="quarter">Ce trimestre</option>
            <option value="year">Cette année</option>
          </Select>

          <Button
            variant="outline"
            size="sm"
            onClick={refreshData}
            disabled={loading}
          >
            <RefreshCw
              className={`h-4 w-4 mr-2 ${loading ? "animate-spin" : ""}`}
            />
            Actualiser
          </Button>

          {/* ❌ EXPORT SUPPRIMÉ */}
        </div>
      </div>

      {/* ====================================================== */}
      {/* KPI */}
      {/* ====================================================== */}

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Chiffre d'affaires"
          value={statsData ? formatCurrency(statsData.revenue) : "—"}
          change={statsData ? statsData.revenueChange : 0}
          description={getPeriodLabel()}
          icon={DollarSign}
        />

        <StatCard
          title="À recevoir"
          value={statsData ? formatCurrency(statsData.outstanding) : "—"}
          change={0}
          description="Montant en attente"
          icon={Wallet}
          hideChange
        />

        <StatCard
          title="Factures impayées"
          value={statsData ? statsData.unpaidInvoices.toString() : "—"}
          change={0}
          description={
            statsData
              ? `${statsData.overdueInvoices} en retard`
              : "Factures en attente"
          }
          icon={FileText}
          hideChange
        />

        <StatCard
          title="Clients actifs"
          value={statsData ? statsData.activeClients.toString() : "—"}
          change={statsData ? statsData.clientChange : 0}
          description="Sur les 3 derniers mois"
          icon={Users}
        />
      </div>

      {/* ====================================================== */}
      {/* SECONDARY KPI */}
      {/* ====================================================== */}

      <div className="grid gap-6 md:grid-cols-3">
        <SmallStatCard
          title="Taux de paiement"
          value={statsData ? `${statsData.paymentRate}%` : "—"}
          icon={TrendingUp}
        />

        <SmallStatCard
          title="Montant en retard"
          value={statsData ? formatCurrency(statsData.overdueAmount) : "—"}
          icon={AlertTriangle}
        />

        <SmallStatCard
          title="Total factures"
          value={statsData ? statsData.totalInvoices.toString() : "—"}
          icon={FileText}
        />
      </div>

      {/* ====================================================== */}
      {/* REVENUE + STATUS */}
      {/* ====================================================== */}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* ================================================== */}
        {/* REVENUE */}
        {/* ================================================== */}

        <Card className="lg:col-span-2 border-gray-200 dark:border-gray-700">
          <CardHeader>
            <CardTitle className="text-gray-900 dark:text-gray-100">
              Évolution du chiffre d'affaires
            </CardTitle>

            <CardDescription className="text-gray-500 dark:text-gray-400">
              Revenus mensuels sur les 12 derniers mois
            </CardDescription>
          </CardHeader>

          <CardContent>
            <ResponsiveContainer width="100%" height={320}>
              <LineChart data={formattedRevenueData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />

                <XAxis dataKey="month" stroke="#6b7280" />

                <YAxis stroke="#6b7280" />

                <Tooltip formatter={(value) => formatCurrency(Number(value))} />

                <Legend />

                <Line
                  type="monotone"
                  dataKey="revenue"
                  name="Chiffre d'affaires"
                  stroke="#3b82f6"
                  strokeWidth={3}
                  dot={{
                    r: 3,
                  }}
                  activeDot={{
                    r: 6,
                  }}
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* ================================================== */}
        {/* INVOICE STATUS - Version avec légende en bas */}
        {/* ================================================== */}

        <Card className="border-gray-200 dark:border-gray-700">
          <CardHeader>
            <CardTitle className="text-gray-900 dark:text-gray-100">
              Statut des factures
            </CardTitle>

            <CardDescription className="text-gray-500 dark:text-gray-400">
              Répartition des factures
            </CardDescription>
          </CardHeader>

          <CardContent>
            {formattedStatusData.length === 0 ? (
              <div className="h-[320px] flex items-center justify-center text-gray-500">
                Aucune facture
              </div>
            ) : (
              <div>
                {/* ============================== */}
                {/* PIE CHART */}
                {/* ============================== */}

                <ResponsiveContainer width="100%" height={230}>
                  <PieChart>
                    <Pie
                      data={formattedStatusData}
                      cx="50%"
                      cy="50%"
                      labelLine={false}
                      label={false}
                      outerRadius={85}
                      dataKey="value"
                    >
                      {formattedStatusData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>

                    <Tooltip
                      formatter={(value, _name, props) => [
                        `${value} facture${Number(value) !== 1 ? "s" : ""}`,
                        props?.payload?.name || "Statut",
                      ]}
                    />
                  </PieChart>
                </ResponsiveContainer>

                {/* ============================== */}
                {/* LEGEND BELOW GRAPH - EN FORMAT CLÉ */}
                {/* ============================== */}

                <div className="mt-4 border-t border-gray-200 dark:border-gray-700 pt-4">
                  <div className="flex flex-wrap justify-center gap-x-6 gap-y-2">
                    {formattedStatusData.map((entry) => (
                      <div
                        key={entry.statut}
                        className="flex items-center gap-2"
                      >
                        {/* COLOR INDICATOR */}
                        <span
                          className="h-3 w-3 rounded-full flex-shrink-0"
                          style={{
                            backgroundColor: entry.color,
                          }}
                        />

                        {/* STATUS NAME */}
                        <span className="text-sm text-gray-700 dark:text-gray-300">
                          {entry.name}
                        </span>

                        {/* NUMBER */}
                        <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                          {entry.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ====================================================== */}
      {/* TOP CLIENTS + RECENT INVOICES */}
      {/* ====================================================== */}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* ================================================== */}
        {/* TOP CLIENTS */}
        {/* ================================================== */}

        <Card className="border-gray-200 dark:border-gray-700">
          <CardHeader>
            <CardTitle className="text-gray-900 dark:text-gray-100">
              Top clients
            </CardTitle>

            <CardDescription className="text-gray-500 dark:text-gray-400">
              Clients générant le plus de chiffre d'affaires
            </CardDescription>
          </CardHeader>

          <CardContent>
            {topClients.length === 0 ? (
              <EmptyState text="Aucun client disponible" />
            ) : (
              <div className="space-y-4">
                {topClients.map((client, index) => (
                  <div
                    key={`${client.nom}-${index}`}
                    className="flex items-center justify-between p-3 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center font-semibold text-blue-600 dark:text-blue-400">
                        {index + 1}
                      </div>

                      <div>
                        <p className="font-medium text-gray-900 dark:text-gray-100">
                          {client.nom}
                        </p>

                        <p className="text-sm text-gray-500 dark:text-gray-400">
                          {client.nombre_factures} facture
                          {client.nombre_factures !== 1 ? "s" : ""}
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <p className="font-semibold text-gray-900 dark:text-gray-100">
                        {formatCurrency(client.montant)}
                      </p>

                      {client.montant_impaye > 0 && (
                        <p className="text-xs text-red-500">
                          {formatCurrency(client.montant_impaye)} impayé
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* ================================================== */}
        {/* RECENT INVOICES */}
        {/* ================================================== */}

        <Card className="border-gray-200 dark:border-gray-700">
          <CardHeader>
            <CardTitle className="text-gray-900 dark:text-gray-100">
              Factures récentes
            </CardTitle>

            <CardDescription className="text-gray-500 dark:text-gray-400">
              Dernières factures émises
            </CardDescription>
          </CardHeader>

          <CardContent>
            {recentInvoices.length === 0 ? (
              <EmptyState text="Aucune facture récente" />
            ) : (
              <div className="space-y-4">
                {recentInvoices.map((invoice) => (
                  <div
                    key={invoice.numero}
                    className="flex items-center justify-between p-3 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center">
                        <FileText className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                      </div>

                      <div>
                        <p className="font-medium text-gray-900 dark:text-gray-100">
                          {invoice.client}
                        </p>

                        <p className="text-sm text-gray-500 dark:text-gray-400">
                          {invoice.numero} • {formatDate(invoice.date_emission)}
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <p className="font-semibold text-gray-900 dark:text-gray-100">
                        {formatCurrency(invoice.montant)}
                      </p>

                      <StatusBadge status={invoice.statut} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ====================================================== */}
      {/* OVERDUE INVOICES */}
      {/* ====================================================== */}

      <Card className="border-gray-200 dark:border-gray-700">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-gray-900 dark:text-gray-100">
            <AlertTriangle className="h-5 w-5 text-red-500" />
            Factures en retard
          </CardTitle>

          <CardDescription className="text-gray-500 dark:text-gray-400">
            Factures nécessitant une attention
          </CardDescription>
        </CardHeader>

        <CardContent>
          {overdueInvoices.length === 0 ? (
            <div className="flex items-center justify-center py-8 text-green-600 dark:text-green-400">
              Aucune facture en retard
            </div>
          ) : (
            <div className="space-y-3">
              {overdueInvoices.map((invoice) => (
                <div
                  key={invoice.numero}
                  className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between p-4 rounded-lg bg-red-50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/30"
                >
                  <div>
                    <p className="font-semibold text-gray-900 dark:text-gray-100">
                      {invoice.numero}
                    </p>

                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      {invoice.client}
                    </p>
                  </div>

                  <div className="text-left md:text-right">
                    <p className="font-semibold text-gray-900 dark:text-gray-100">
                      {formatCurrency(invoice.montant)}
                    </p>

                    <p className="text-sm text-red-600 dark:text-red-400">
                      {invoice.jours_retard} jour
                      {invoice.jours_retard !== 1 ? "s" : ""} de retard
                    </p>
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

// ============================================================
// STAT CARD
// ============================================================

interface StatCardProps {
  title: string;
  value: string;
  change: number;
  description: string;
  icon: React.ElementType;
  hideChange?: boolean;
}

function StatCard({
  title,
  value,
  change,
  description,
  icon: Icon,
  hideChange = false,
}: StatCardProps) {
  const isPositive = change >= 0;

  return (
    <Card className="hover:shadow-lg transition-shadow border-gray-200 dark:border-gray-700">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-gray-900 dark:text-gray-100">
          {title}
        </CardTitle>

        <Icon className="h-4 w-4 text-gray-600 dark:text-gray-400" />
      </CardHeader>

      <CardContent>
        <div className="text-2xl font-bold text-gray-900 dark:text-gray-100">
          {value}
        </div>

        <div className="mt-1 flex items-center gap-1 text-xs">
          {!hideChange && change !== 0 && (
            <>
              {isPositive ? (
                <ArrowUpRight className="h-3 w-3 text-green-600 dark:text-green-400" />
              ) : (
                <ArrowDownRight className="h-3 w-3 text-red-600 dark:text-red-400" />
              )}

              <span
                className={
                  isPositive
                    ? "text-green-600 dark:text-green-400"
                    : "text-red-600 dark:text-red-400"
                }
              >
                {isPositive ? "+" : ""}
                {change}%
              </span>
            </>
          )}

          <span className="text-gray-500 dark:text-gray-400">
            {description}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

// ============================================================
// SMALL STAT CARD
// ============================================================

interface SmallStatCardProps {
  title: string;
  value: string;
  icon: React.ElementType;
}

function SmallStatCard({ title, value, icon: Icon }: SmallStatCardProps) {
  return (
    <Card className="border-gray-200 dark:border-gray-700">
      <CardContent className="flex items-center justify-between p-6">
        <div>
          <p className="text-sm text-gray-500 dark:text-gray-400">{title}</p>

          <p className="text-2xl font-bold mt-1 text-gray-900 dark:text-gray-100">
            {value}
          </p>
        </div>

        <div className="h-10 w-10 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center">
          <Icon className="h-5 w-5 text-blue-600 dark:text-blue-400" />
        </div>
      </CardContent>
    </Card>
  );
}

// ============================================================
// STATUS BADGE
// ============================================================

function StatusBadge({ status }: { status: string }) {
  const label = getStatusLabel(status);

  const classes = getStatusClasses(status);

  return (
    <span className={`inline-flex text-xs px-2 py-1 rounded-full ${classes}`}>
      {label}
    </span>
  );
}

function getStatusLabel(status: string) {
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
}

function getStatusClasses(status: string) {
  switch (status) {
    case "PAYEE":
      return "bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400";

    case "PARTIELLEMENT_PAYEE":
      return "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400";

    case "ENVOYEE":
      return "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400";

    case "EN_RETARD":
      return "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400";

    case "BROUILLON":
      return "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-400";

    case "ANNULEE":
      return "bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300";

    default:
      return "bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-400";
  }
}

// ============================================================
// EMPTY STATE
// ============================================================

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex items-center justify-center py-8 text-gray-500 dark:text-gray-400">
      {text}
    </div>
  );
}

// ============================================================
// FORMAT REVENUE PERIOD
// ============================================================

function formatRevenuePeriod(period: string) {
  const [year, month] = period.split("-");

  const date = new Date(Number(year), Number(month) - 1, 1);

  return date.toLocaleDateString("fr-FR", {
    month: "short",
  });
}

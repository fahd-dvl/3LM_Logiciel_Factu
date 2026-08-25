export class DashboardStatsDto {
  // KPI principaux
  revenue: number;
  collected: number;
  outstanding: number;
  overdueAmount: number;

  // Volumes
  totalInvoices: number;
  unpaidInvoices: number;
  overdueInvoices: number;
  activeClients: number;

  // Performance
  paymentRate: number;

  // Comparaison avec la période précédente
  revenueChange: number;
  invoiceChange: number;
  clientChange: number;
}

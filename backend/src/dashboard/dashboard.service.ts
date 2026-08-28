import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

import { DashboardStatsDto } from './dto/dashboard-stats.dto';
import { TopClientDto } from './dto/top-client.dto';
import { RecentInvoiceDto } from './dto/recent-invoice.dto';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  // ============================================================
  // HELPERS
  // ============================================================

  private toNumber(value: any): number {
    if (value === null || value === undefined) {
      return 0;
    }

    if (typeof value === 'number') {
      return value;
    }

    if (typeof value.toNumber === 'function') {
      return value.toNumber();
    }

    return Number(value);
  }

  private getMonthRange(date: Date) {
    const start = new Date(date.getFullYear(), date.getMonth(), 1);

    const end = new Date(date.getFullYear(), date.getMonth() + 1, 1);

    return {
      start,
      end,
    };
  }

  // ============================================================
  // DASHBOARD STATS
  // ============================================================

  async getStats(entrepriseId: number): Promise<DashboardStatsDto> {
    const now = new Date();

    // ==========================================================
    // CURRENT MONTH
    // ==========================================================

    const currentMonth = this.getMonthRange(now);

    // ==========================================================
    // PREVIOUS MONTH
    // ==========================================================

    const previousMonthDate = new Date(
      now.getFullYear(),
      now.getMonth() - 1,
      1,
    );

    const previousMonth = this.getMonthRange(previousMonthDate);

    // ==========================================================
    // CURRENT MONTH REVENUE
    // ==========================================================

    const currentRevenue = await this.prisma.facture.aggregate({
      where: {
        entreprise_id: entrepriseId,
        statut: 'PAYEE',
        date_emission: {
          gte: currentMonth.start,
          lt: currentMonth.end,
        },
      },
      _sum: {
        total_ttc: true,
      },
    });

    // ==========================================================
    // PREVIOUS MONTH REVENUE
    // ==========================================================

    const previousRevenue = await this.prisma.facture.aggregate({
      where: {
        entreprise_id: entrepriseId,
        statut: 'PAYEE',
        date_emission: {
          gte: previousMonth.start,
          lt: previousMonth.end,
        },
      },
      _sum: {
        total_ttc: true,
      },
    });

    const revenue = this.toNumber(currentRevenue._sum.total_ttc);

    const previousRevenueValue = this.toNumber(previousRevenue._sum.total_ttc);

    // ==========================================================
    // OUTSTANDING / UNPAID AMOUNT
    // ==========================================================

    const outstandingInvoices = await this.prisma.facture.aggregate({
      where: {
        entreprise_id: entrepriseId,
        statut: {
          in: ['ENVOYEE', 'PARTIELLEMENT_PAYEE', 'EN_RETARD'],
        },
      },
      _sum: {
        total_ttc: true,
      },
    });

    const outstanding = this.toNumber(outstandingInvoices._sum.total_ttc);

    // ==========================================================
    // OVERDUE AMOUNT
    // ==========================================================

    const overdueInvoicesData = await this.prisma.facture.aggregate({
      where: {
        entreprise_id: entrepriseId,
        statut: 'EN_RETARD',
      },
      _sum: {
        total_ttc: true,
      },
    });

    const overdueAmount = this.toNumber(overdueInvoicesData._sum.total_ttc);

    // ==========================================================
    // UNPAID INVOICES
    // ==========================================================

    const unpaidInvoices = await this.prisma.facture.count({
      where: {
        entreprise_id: entrepriseId,
        statut: {
          in: ['ENVOYEE', 'PARTIELLEMENT_PAYEE', 'EN_RETARD'],
        },
      },
    });

    // ==========================================================
    // OVERDUE INVOICES
    // ==========================================================

    const overdueInvoices = await this.prisma.facture.count({
      where: {
        entreprise_id: entrepriseId,
        statut: 'EN_RETARD',
      },
    });

    // ==========================================================
    // TOTAL INVOICES
    // ==========================================================

    const totalInvoices = await this.prisma.facture.count({
      where: {
        entreprise_id: entrepriseId,
      },
    });

    // ==========================================================
    // PAID INVOICES
    // ==========================================================

    const paidInvoicesCount = await this.prisma.facture.count({
      where: {
        entreprise_id: entrepriseId,
        statut: 'PAYEE',
      },
    });

    // ==========================================================
    // PAYMENT RATE
    // ==========================================================

    const paymentRate =
      totalInvoices > 0
        ? Math.round((paidInvoicesCount / totalInvoices) * 100)
        : 0;

    // ==========================================================
    // ACTIVE CLIENTS
    // Last 3 months
    // ==========================================================

    const threeMonthsAgo = new Date();

    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);

    const activeClients = await this.prisma.client.count({
      where: {
        entreprise_id: entrepriseId,

        facture: {
          some: {
            date_emission: {
              gte: threeMonthsAgo,
            },
          },
        },
      },
    });

    // ==========================================================
    // PREVIOUS ACTIVE CLIENTS
    // ==========================================================

    const previousThreeMonthsStart = new Date(
      previousMonthDate.getFullYear(),
      previousMonthDate.getMonth() - 2,
      1,
    );

    const previousActiveClients = await this.prisma.client.count({
      where: {
        entreprise_id: entrepriseId,

        facture: {
          some: {
            date_emission: {
              gte: previousThreeMonthsStart,
              lt: currentMonth.start,
            },
          },
        },
      },
    });

    // ==========================================================
    // CURRENT MONTH INVOICE COUNT
    // ==========================================================

    const currentInvoiceCount = await this.prisma.facture.count({
      where: {
        entreprise_id: entrepriseId,

        date_emission: {
          gte: currentMonth.start,
          lt: currentMonth.end,
        },
      },
    });

    // ==========================================================
    // PREVIOUS MONTH INVOICE COUNT
    // ==========================================================

    const previousInvoiceCount = await this.prisma.facture.count({
      where: {
        entreprise_id: entrepriseId,

        date_emission: {
          gte: previousMonth.start,
          lt: previousMonth.end,
        },
      },
    });

    // ==========================================================
    // REVENUE CHANGE
    // ==========================================================

    const revenueChange =
      previousRevenueValue > 0
        ? Math.round(
            ((revenue - previousRevenueValue) / previousRevenueValue) * 100,
          )
        : revenue > 0
          ? 100
          : 0;

    // ==========================================================
    // INVOICE CHANGE
    // ==========================================================

    const invoiceChange =
      previousInvoiceCount > 0
        ? Math.round(
            ((currentInvoiceCount - previousInvoiceCount) /
              previousInvoiceCount) *
              100,
          )
        : currentInvoiceCount > 0
          ? 100
          : 0;

    // ==========================================================
    // CLIENT CHANGE
    // ==========================================================

    const clientChange =
      previousActiveClients > 0
        ? Math.round(
            ((activeClients - previousActiveClients) / previousActiveClients) *
              100,
          )
        : activeClients > 0
          ? 100
          : 0;

    // ==========================================================
    // RETURN
    // ==========================================================

    return {
      revenue,

      collected: revenue,

      outstanding,

      overdueAmount,

      totalInvoices,

      unpaidInvoices,

      overdueInvoices,

      activeClients,

      paymentRate,

      revenueChange,

      invoiceChange,

      clientChange,
    };
  }

  // ============================================================
  // REVENUE EVOLUTION - LAST 12 MONTHS
  // ============================================================

  async getRevenueEvolution(entrepriseId: number) {
    const result: {
      period: string;
      revenue: number;
      invoices: number;
    }[] = [];

    const now = new Date();

    for (let i = 11; i >= 0; i--) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);

      const start = new Date(date.getFullYear(), date.getMonth(), 1);

      const end = new Date(date.getFullYear(), date.getMonth() + 1, 1);

      const [revenueData, invoiceCount] = await Promise.all([
        this.prisma.facture.aggregate({
          where: {
            entreprise_id: entrepriseId,

            statut: 'PAYEE',

            date_emission: {
              gte: start,
              lt: end,
            },
          },

          _sum: {
            total_ttc: true,
          },
        }),

        this.prisma.facture.count({
          where: {
            entreprise_id: entrepriseId,

            date_emission: {
              gte: start,
              lt: end,
            },
          },
        }),
      ]);

      result.push({
        period: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
          2,
          '0',
        )}`,

        revenue: this.toNumber(revenueData._sum.total_ttc),

        invoices: invoiceCount,
      });
    }

    return result;
  }

  // ============================================================
  // INVOICE STATUS DISTRIBUTION
  // ============================================================

  async getInvoiceStatusDistribution(entrepriseId: number) {
    const statuses = [
      'BROUILLON',
      'ENVOYEE',
      'PARTIELLEMENT_PAYEE',
      'PAYEE',
      'EN_RETARD',
      'ANNULEE',
    ] as const;

    // IMPORTANT:
    // Explicit type prevents TypeScript from inferring
    // the array as never[].
    const result: {
      statut: string;
      count: number;
    }[] = [];

    for (const statut of statuses) {
      const count = await this.prisma.facture.count({
        where: {
          entreprise_id: entrepriseId,
          statut,
        },
      });

      result.push({
        statut,
        count,
      });
    }

    return result;
  }

  // ============================================================
  // TOP CLIENTS
  // ============================================================

  async getTopClients(entrepriseId: number): Promise<TopClientDto[]> {
    const topClientsRaw = await this.prisma.facture.groupBy({
      by: ['client_id'],

      where: {
        entreprise_id: entrepriseId,
        statut: 'PAYEE',
      },

      _sum: {
        total_ttc: true,
      },

      _count: {
        id: true,
      },

      orderBy: {
        _sum: {
          total_ttc: 'desc',
        },
      },

      take: 5,
    });

    if (topClientsRaw.length === 0) {
      return [];
    }

    const clientIds = topClientsRaw.map((item) => item.client_id);

    const clients = await this.prisma.client.findMany({
      where: {
        id: {
          in: clientIds,
        },

        entreprise_id: entrepriseId,
      },

      select: {
        id: true,
        nom: true,
      },
    });

    const clientMap = new Map(clients.map((client) => [client.id, client.nom]));

    const result: TopClientDto[] = [];

    for (const item of topClientsRaw) {
      const unpaid = await this.prisma.facture.aggregate({
        where: {
          entreprise_id: entrepriseId,

          client_id: item.client_id,

          statut: {
            in: ['ENVOYEE', 'PARTIELLEMENT_PAYEE', 'EN_RETARD'],
          },
        },

        _sum: {
          total_ttc: true,
        },
      });

      result.push({
        nom: clientMap.get(item.client_id) || 'Client inconnu',

        montant: this.toNumber(item._sum.total_ttc),

        nombre_factures: item._count.id,

        montant_impaye: this.toNumber(unpaid._sum.total_ttc),
      });
    }

    return result;
  }

  // ============================================================
  // RECENT INVOICES
  // ============================================================

  async getRecentInvoices(entrepriseId: number): Promise<RecentInvoiceDto[]> {
    const invoices = await this.prisma.facture.findMany({
      where: {
        entreprise_id: entrepriseId,
      },

      include: {
        client: {
          select: {
            nom: true,
          },
        },
      },

      orderBy: {
        date_emission: 'desc',
      },

      take: 5,
    });

    return invoices.map((invoice) => ({
      numero: invoice.numero,

      client: invoice.client?.nom || 'Client inconnu',

      montant: this.toNumber(invoice.total_ttc),

      statut: invoice.statut,

      date_emission: invoice.date_emission,
    }));
  }

  // ============================================================
  // OVERDUE INVOICES
  // ============================================================

  async getOverdueInvoices(entrepriseId: number) {
    const invoices = await this.prisma.facture.findMany({
      where: {
        entreprise_id: entrepriseId,

        statut: 'EN_RETARD',
      },

      include: {
        client: {
          select: {
            nom: true,
          },
        },
      },

      orderBy: {
        date_echeance: 'asc',
      },

      take: 10,
    });

    const now = new Date();

    return invoices.map((invoice) => {
      const difference =
        now.getTime() - new Date(invoice.date_echeance).getTime();

      const joursRetard = Math.max(
        0,
        Math.floor(difference / (1000 * 60 * 60 * 24)),
      );

      return {
        numero: invoice.numero,

        client: invoice.client?.nom || 'Client inconnu',

        montant: this.toNumber(invoice.total_ttc),

        date_echeance: invoice.date_echeance,

        jours_retard: joursRetard,
      };
    });
  }

  // ============================================================
  // FINANCIAL SUMMARY (with optional date range)
  // ============================================================

  async resumeFinancier(entrepriseId: number, dateDebut?: string, dateFin?: string) {
    const debut = dateDebut ? new Date(dateDebut) : undefined;
    const fin = dateFin ? new Date(dateFin) : undefined;
    const filtrePeriode = <K extends string>(champ: K) =>
      (debut || fin
        ? { [champ]: { ...(debut && { gte: debut }), ...(fin && { lte: fin }) } }
        : {}) as Record<K, { gte?: Date; lte?: Date }>;

    const facturesPeriode = await this.prisma.facture.findMany({
      where: { entreprise_id: entrepriseId, ...filtrePeriode('date_emission') },
    });
    const facturesEnRetard = facturesPeriode.filter((f) => f.statut === 'EN_RETARD');
    const totalFactureTtc = facturesPeriode.reduce((s, f) => s + Number(f.total_ttc), 0);
    const totalEnRetard = facturesEnRetard.reduce((s, f) => s + Number(f.total_ttc), 0);

    const paiements = await this.prisma.paiement.findMany({
      where: {
        facture: { entreprise_id: entrepriseId },
        ...filtrePeriode('date_paiement'),
      },
    });
    const totalEncaisse = paiements.reduce((s, p) => s + Number(p.montant), 0);

    const depensesPeriode = await this.prisma.depense.findMany({
      where: { entreprise_id: entrepriseId, ...filtrePeriode('date_depense') },
    });
    const depensesEnRetard = depensesPeriode.filter((d) => d.statut === 'EN_RETARD');
    const totalDepensesTtc = depensesPeriode.reduce((s, d) => s + Number(d.montant_ttc), 0);
    const totalDepensesEnRetard = depensesEnRetard.reduce((s, d) => s + Number(d.montant_ttc), 0);

    return {
      periode: { date_debut: dateDebut ?? null, date_fin: dateFin ?? null },
      factures: {
        nombre: facturesPeriode.length,
        total_ttc: totalFactureTtc,
        total_encaisse: totalEncaisse,
        nombre_en_retard: facturesEnRetard.length,
        total_en_retard: totalEnRetard,
      },
      depenses: {
        nombre: depensesPeriode.length,
        total_ttc: totalDepensesTtc,
        nombre_en_retard: depensesEnRetard.length,
        total_en_retard: totalDepensesEnRetard,
      },
      solde_periode: totalEncaisse - totalDepensesTtc,
    };
  }
}
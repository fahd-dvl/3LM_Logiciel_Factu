import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DashboardStatsDto } from './dto/dashboard-stats.dto';
import { TopClientDto } from './dto/top-client.dto';
import { RecentInvoiceDto } from './dto/recent-invoice.dto';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getStats(entrepriseId: number): Promise<DashboardStatsDto> {
    const paidInvoices = await this.prisma.facture.aggregate({
      where: {
        entreprise_id: entrepriseId,
        statut: 'PAYEE',
      },
      _sum: {
        total_ttc: true,
      },
    });

    const unpaidInvoices = await this.prisma.facture.count({
      where: {
        entreprise_id: entrepriseId,
        statut: {
          in: ['ENVOYEE', 'PARTIELLEMENT_PAYEE'],
        },
      },
    });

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

    const totalInvoices = await this.prisma.facture.count({
      where: {
        entreprise_id: entrepriseId,
      },
    });

    const paidInvoicesCount = await this.prisma.facture.count({
      where: {
        entreprise_id: entrepriseId,
        statut: 'PAYEE',
      },
    });

    const paymentRate =
      totalInvoices > 0
        ? Math.round((paidInvoicesCount / totalInvoices) * 100)
        : 0;

    return {
      revenue: paidInvoices._sum.total_ttc?.toNumber() ?? 0,
      unpaidInvoices,
      activeClients,
      paymentRate,
    };
  }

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
      },
      select: {
        id: true,
        nom: true,
      },
    });

    const clientMap = new Map(clients.map((client) => [client.id, client.nom]));

    return topClientsRaw.map((item) => ({
      nom: clientMap.get(item.client_id) || 'Client inconnu',
      montant: item._sum.total_ttc?.toNumber() ?? 0,
      nombre_factures: item._count.id,
    }));
  }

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

    if (invoices.length === 0) {
      return [];
    }

    return invoices.map((invoice) => ({
      numero: invoice.numero,
      client: invoice.client.nom,
      montant: invoice.total_ttc.toNumber(),
      statut: invoice.statut,
      date_emission: invoice.date_emission,
    }));
  }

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

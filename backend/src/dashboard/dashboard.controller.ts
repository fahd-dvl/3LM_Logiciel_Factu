import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { DashboardService } from './dashboard.service';

import { EntrepriseActiveGuard } from '../auth/guards/entreprise-active.guard';
import { CurrentEntreprise } from '../auth/decorators/current-entreprise.decorator';

@Controller('dashboard')
@UseGuards(AuthGuard('jwt'), EntrepriseActiveGuard)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  // ============================================================
  // DASHBOARD STATS / KPI
  // ============================================================

  @Get('stats')
  async getStats(
    @CurrentEntreprise()
    entrepriseId: number,
  ) {
    return this.dashboardService.getStats(entrepriseId);
  }

  // ============================================================
  // REVENUE EVOLUTION - LAST 12 MONTHS
  // ============================================================

  @Get('revenue-evolution')
  async getRevenueEvolution(
    @CurrentEntreprise()
    entrepriseId: number,
  ) {
    return this.dashboardService.getRevenueEvolution(entrepriseId);
  }

  // ============================================================
  // INVOICE STATUS DISTRIBUTION
  // ============================================================

  @Get('invoice-status')
  async getInvoiceStatus(
    @CurrentEntreprise()
    entrepriseId: number,
  ) {
    return this.dashboardService.getInvoiceStatusDistribution(entrepriseId);
  }

  // ============================================================
  // TOP 5 CLIENTS
  // ============================================================

  @Get('top-clients')
  async getTopClients(
    @CurrentEntreprise()
    entrepriseId: number,
  ) {
    return this.dashboardService.getTopClients(entrepriseId);
  }

  // ============================================================
  // RECENT INVOICES
  // ============================================================

  @Get('recent-invoices')
  async getRecentInvoices(
    @CurrentEntreprise()
    entrepriseId: number,
  ) {
    return this.dashboardService.getRecentInvoices(entrepriseId);
  }

  // ============================================================
  // OVERDUE INVOICES
  // ============================================================

  @Get('overdue-invoices')
  async getOverdueInvoices(
    @CurrentEntreprise()
    entrepriseId: number,
  ) {
    return this.dashboardService.getOverdueInvoices(entrepriseId);
  }

  // ============================================================
  // FINANCIAL SUMMARY
  // ============================================================

  @Get('resume-financier')
  async getResumeFinancier(
    @CurrentEntreprise() entrepriseId: number,
    @Query('date_debut') dateDebut?: string,
    @Query('date_fin') dateFin?: string,
  ) {
    return this.dashboardService.resumeFinancier(entrepriseId, dateDebut, dateFin);
  }
}
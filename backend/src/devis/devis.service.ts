// devis.service.ts
import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CalculService } from '../common/services/calcul.service';
import { NumerotationService } from '../common/services/numerotation.service';
import { TypeDocument } from '../common/enums/type-document.enum';
import { CreateDevisDto } from './dto/create-devis.dto';
import { CreateDevisLigneDto } from './dto/create-devis-ligne.dto';
import { UpdateDevisDto } from './dto/update-devis.dto';
import { verifierTransition, estModifiable } from './devis-statut.machine';
import { StatutDevis } from 'generated/prisma/client';

@Injectable()
export class DevisService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calculService: CalculService,
    private readonly numerotationService: NumerotationService,
  ) {}

  /**
   * Résout chaque ligne de devis à partir de son produit/service catalogué :
   * le prix unitaire HT et le taux de TVA viennent TOUJOURS du produit en
   * base, jamais de ce que le client a pu envoyer dans le DTO. Ça empêche
   * toute falsification de prix côté frontend/API.
   */
  private async resoudreLignes(
    entrepriseId: number,
    lignes: CreateDevisLigneDto[],
  ) {
    return Promise.all(
      lignes.map(async (ligne) => {
        const produit = await this.prisma.produitService.findFirst({
          where: { id: ligne.produit_id, entreprise_id: entrepriseId },
          include: { taux_tva: true },
        });

        if (!produit) {
          throw new NotFoundException(
            `Produit/service ${ligne.produit_id} introuvable pour cette entreprise`,
          );
        }

        if (!produit.actif) {
          throw new BadRequestException(
            `Le produit/service "${produit.nom}" est inactif et ne peut pas être ajouté à un devis`,
          );
        }

        return {
          produit_id: produit.id,
          description: ligne.description?.trim() || produit.nom,
          quantite: ligne.quantite,
          prix_unitaire_ht: produit.prix_unitaire_ht,
          taux_tva: produit.taux_tva.taux,
          type_ligne: produit.type as 'PRODUIT' | 'SERVICE',
        };
      }),
    );
  }

  async creer(entrepriseId: number, dto: CreateDevisDto) {
    const numero = await this.numerotationService.genererNumero(
      entrepriseId,
      TypeDocument.DEVIS,
    );

    // ✅ Récupérer la devise de l'ENTREPRISE
    const entreprise = await this.prisma.entreprise.findUnique({
      where: { id: entrepriseId },
      include: { pays: true },
    });

    if (!entreprise) {
      throw new NotFoundException('Entreprise introuvable');
    }

    const devise = entreprise.pays.devise; // MAD

    const lignesResolues = await this.resoudreLignes(entrepriseId, dto.lignes);
    const lignesCalculees = this.calculService.preparerLignes(lignesResolues);
    const totaux = this.calculService.calculerTotaux(lignesCalculees);

    return this.prisma.devis.create({
      data: {
        entreprise_id: entrepriseId,
        client_id: dto.client_id,
        pays_id: dto.pays_id,
        numero,
        date_validite: new Date(dto.date_validite),
        devise, // ✅ Devise de l'entreprise
        statut: 'BROUILLON',
        ...totaux,
        devis_ligne: {
          create: lignesCalculees,
        },
      },
      include: { devis_ligne: true, client: true },
    });
  }

  // ✅ AJOUTER include: { client: true }
  async findAll(entrepriseId: number, statut?: StatutDevis) {
    return this.prisma.devis.findMany({
      where: {
        entreprise_id: entrepriseId,
        ...(statut ? { statut } : {}),
      },
      include: {
        client: true, // ✅ Inclure le client
      },
      orderBy: { date_creation: 'desc' },
    });
  }

  async findOne(entrepriseId: number, id: number) {
    const devis = await this.prisma.devis.findFirst({
      where: { id, entreprise_id: entrepriseId },
      include: {
        devis_ligne: true,
        client: { include: { pays: true } },
        entreprise: { include: { pays: true } },
        pays: true,
      },
    });

    if (!devis) {
      throw new NotFoundException('Devis introuvable');
    }

    return devis;
  }

  async update(entrepriseId: number, id: number, dto: UpdateDevisDto) {
    const devis = await this.findOne(entrepriseId, id);

    if (!estModifiable(devis.statut)) {
      throw new BadRequestException(
        `Impossible de modifier un devis au statut ${devis.statut}`,
      );
    }

    // ✅ Récupérer la devise de l'entreprise
    const entreprise = await this.prisma.entreprise.findUnique({
      where: { id: entrepriseId },
      include: { pays: true },
    });

    if (!entreprise) {
      throw new NotFoundException('Entreprise introuvable');
    }

    const devise = entreprise.pays.devise;

    if (dto.lignes) {
      const lignesResolues = await this.resoudreLignes(
        entrepriseId,
        dto.lignes,
      );
      const lignesCalculees = this.calculService.preparerLignes(lignesResolues);
      const totaux = this.calculService.calculerTotaux(lignesCalculees);

      return this.prisma.devis.update({
        where: { id },
        data: {
          ...(dto.client_id && { client_id: dto.client_id }),
          ...(dto.date_validite && {
            date_validite: new Date(dto.date_validite),
          }),
          devise, // ✅ Devise de l'entreprise
          ...totaux,
          devis_ligne: {
            deleteMany: {},
            create: lignesCalculees,
          },
        },
        include: { devis_ligne: true, client: true },
      });
    }

    return this.prisma.devis.update({
      where: { id },
      data: {
        ...(dto.client_id && { client_id: dto.client_id }),
        ...(dto.date_validite && {
          date_validite: new Date(dto.date_validite),
        }),
        devise, // ✅ Devise de l'entreprise
      },
      include: { devis_ligne: true, client: true },
    });
  }

  async changerStatut(
    entrepriseId: number,
    id: number,
    nouveauStatut: StatutDevis,
  ) {
    const devis = await this.findOne(entrepriseId, id);

    verifierTransition(devis.statut, nouveauStatut);

    return this.prisma.devis.update({
      where: { id },
      data: { statut: nouveauStatut },
    });
  }

  async remove(entrepriseId: number, id: number) {
    const devis = await this.findOne(entrepriseId, id);

    if (devis.statut !== 'BROUILLON') {
      throw new BadRequestException(
        'Seul un devis en brouillon peut être supprimé',
      );
    }

    return this.prisma.devis.delete({ where: { id } });
  }

  async verifierExpirations() {
    return this.prisma.devis.updateMany({
      where: {
        date_validite: { lt: new Date() },
        statut: { in: ['BROUILLON', 'ENVOYE'] },
      },
      data: { statut: 'EXPIRE' },
    });
  }
}

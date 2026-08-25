// facture.service.ts

import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { CalculService } from '../common/services/calcul.service';
import { NumerotationService } from '../common/services/numerotation.service';
import { TypeDocument } from '../common/enums/type-document.enum';

import { CreateFactureDto } from './dto/create-facture.dto';
import { CreateFactureLigneDto } from './dto/create-facture-ligne.dto';
import { UpdateFactureDto } from './dto/update-facture.dto';

import {
  verifierTransitionFacture,
  estModifiableFacture,
  estSupprimableFacture,
} from './facture-statut.machine';

import { StatutFacture, Prisma } from 'generated/prisma/client';

import { TypeLigne } from 'generated/prisma/enums';
import { Decimal } from '@prisma/client/runtime/library';

const DELAI_PAIEMENT_DEFAUT_JOURS = 30;

interface LigneFactureResolue {
  produit_id: number | null;
  description: string;
  quantite: number;
  prix_unitaire_ht: Decimal.Value;
  taux_tva: Decimal.Value;
  type_ligne: TypeLigne;
}

@Injectable()
export class FactureService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calculService: CalculService,
    private readonly numerotationService: NumerotationService,
  ) {}

  /**
   * Résout les lignes de facture.
   *
   * PRODUIT / SERVICE :
   * - produit_id obligatoire
   * - prix récupéré depuis le catalogue
   * - TVA récupérée depuis le catalogue
   *
   * REMISE :
   * - pas de produit
   * - prix saisi manuellement
   */
  private async resoudreLignes(
    entrepriseId: number,
    lignes: CreateFactureLigneDto[],
  ): Promise<LigneFactureResolue[]> {
    return Promise.all(
      lignes.map(async (ligne): Promise<LigneFactureResolue> => {
        /**
         * REMISE
         */
        if (ligne.type_ligne === 'REMISE') {
          return {
            produit_id: null,
            description: ligne.description?.trim() || 'Remise',
            quantite: ligne.quantite ?? 1,
            prix_unitaire_ht: ligne.prix_unitaire_ht as number,
            taux_tva: ligne.taux_tva ?? 0,
            type_ligne: TypeLigne.REMISE,
          };
        }

        /**
         * PRODUIT / SERVICE
         */
        if (!ligne.produit_id) {
          throw new BadRequestException(
            'produit_id est requis pour une ligne de type PRODUIT ou SERVICE',
          );
        }

        const produit = await this.prisma.produitService.findFirst({
          where: {
            id: ligne.produit_id,
            entreprise_id: entrepriseId,
          },
          include: {
            taux_tva: true,
          },
        });

        if (!produit) {
          throw new NotFoundException(
            `Produit/service ${ligne.produit_id} introuvable pour cette entreprise`,
          );
        }

        if (!produit.actif) {
          throw new BadRequestException(
            `Le produit/service "${produit.nom}" est inactif et ne peut pas être ajouté à une facture`,
          );
        }

        return {
          produit_id: produit.id,

          description: ligne.description?.trim() || produit.nom,

          quantite: ligne.quantite ?? 1,

          // IMPORTANT :
          // prix venant de la base, jamais du frontend
          prix_unitaire_ht: produit.prix_unitaire_ht,

          // IMPORTANT :
          // TVA venant du produit
          taux_tva: produit.taux_tva.taux,

          type_ligne:
            produit.type === 'SERVICE' ? TypeLigne.SERVICE : TypeLigne.PRODUIT,
        };
      }),
    );
  }

  /**
   * Récupère les informations de l'entreprise.
   *
   * La devise et le pays sont déterminés par l'entreprise,
   * jamais par le frontend.
   */
  private async getEntrepriseFacturation(entrepriseId: number) {
    const entreprise = await this.prisma.entreprise.findUnique({
      where: {
        id: entrepriseId,
      },
      include: {
        pays: true,
      },
    });

    if (!entreprise) {
      throw new NotFoundException('Entreprise introuvable');
    }

    return entreprise;
  }

  /**
   * Création d'une facture.
   */
  async creer(entrepriseId: number, dto: CreateFactureDto) {
    /**
     * L'entreprise vient du contexte authentifié.
     */
    const entreprise = await this.getEntrepriseFacturation(entrepriseId);

    /**
     * Le pays et la devise viennent de l'entreprise.
     */
    const paysId = entreprise.pays_id;
    const devise = entreprise.pays.devise;

    /**
     * Numéro de facture.
     */
    const numero = await this.numerotationService.genererNumero(
      entrepriseId,
      TypeDocument.FACTURE,
    );

    /**
     * Résolution des lignes.
     */
    const lignesResolues = await this.resoudreLignes(entrepriseId, dto.lignes);

    /**
     * Calcul des montants.
     */
    const lignesCalculees = this.calculService.preparerLignes(lignesResolues);

    const totaux = this.calculService.calculerTotaux(lignesCalculees);

    /**
     * Création.
     */
    return this.prisma.facture.create({
      data: {
        entreprise_id: entrepriseId,

        client_id: dto.client_id,

        /**
         * Pays de l'entreprise.
         * Pas celui envoyé par le frontend.
         */
        pays_id: paysId,

        numero,

        date_echeance: new Date(dto.date_echeance),

        /**
         * Devise de l'entreprise.
         */
        devise,

        mode_paiement: dto.mode_paiement,

        statut: 'BROUILLON',

        ...totaux,

        facture_ligne: {
          create: lignesCalculees,
        },
      },

      include: {
        facture_ligne: true,
      },
    });
  }

  /**
   * Conversion d'un devis accepté en facture.
   */
  async creerDepuisDevis(
    entrepriseId: number,
    devisId: number,
    delaiPaiementJours?: number,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const devis = await tx.devis.findFirst({
        where: {
          id: devisId,
          entreprise_id: entrepriseId,
        },
        include: {
          devis_ligne: true,
          client: true,
        },
      });

      if (!devis) {
        throw new NotFoundException('Devis introuvable');
      }

      if (devis.statut !== 'ACCEPTE') {
        throw new BadRequestException(
          `Seul un devis ACCEPTE peut être converti en facture (statut actuel : ${devis.statut})`,
        );
      }

      const numero = await this.numerotationService.genererNumero(
        entrepriseId,
        TypeDocument.FACTURE,
      );

      const entreprise = await tx.entreprise.findUnique({
        where: {
          id: entrepriseId,
        },
        include: {
          pays: true,
        },
      });

      if (!entreprise) {
        throw new NotFoundException('Entreprise introuvable');
      }

      const paysId = entreprise.pays_id;

      const devise = entreprise.pays.devise;

      const delai = delaiPaiementJours ?? DELAI_PAIEMENT_DEFAUT_JOURS;

      const dateEcheance = new Date();

      dateEcheance.setDate(dateEcheance.getDate() + delai);

      const facture = await tx.facture.create({
        data: {
          entreprise_id: entrepriseId,

          client_id: devis.client_id,

          pays_id: paysId,

          devis_id: devis.id,

          numero,

          date_echeance: dateEcheance,

          devise,

          mode_paiement: null,

          statut: 'BROUILLON',

          total_ht: devis.total_ht,

          total_tva: devis.total_tva,

          total_ttc: devis.total_ttc,

          facture_ligne: {
            create: devis.devis_ligne.map((ligne) => ({
              produit_id: ligne.produit_id,

              description: ligne.description,

              quantite: ligne.quantite,

              prix_unitaire_ht: ligne.prix_unitaire_ht,

              taux_tva: ligne.taux_tva,

              type_ligne: ligne.type_ligne,

              montant_ht: ligne.montant_ht,

              montant_tva: ligne.montant_tva,

              montant_ttc: ligne.montant_ttc,
            })),
          },
        },

        include: {
          facture_ligne: true,
        },
      });

      await tx.devis.update({
        where: {
          id: devis.id,
        },

        data: {
          statut: 'CONVERTI',
          date_conversion_devis: new Date(),
        },
      });

      return facture;
    });
  }

  async findAll(entrepriseId: number, statut?: StatutFacture) {
    return this.prisma.facture.findMany({
      where: {
        entreprise_id: entrepriseId,

        ...(statut ? { statut } : {}),
      },

      orderBy: {
        date_emission: 'desc',
      },
    });
  }

  async findOne(entrepriseId: number, id: number) {
    const facture = await this.prisma.facture.findFirst({
      where: {
        id,
        entreprise_id: entrepriseId,
      },

      include: {
        facture_ligne: true,

        client: {
          include: {
            pays: true,
          },
        },

        paiement: true,

        entreprise: {
          include: {
            pays: true,
          },
        },

        pays: true,
      },
    });

    if (!facture) {
      throw new NotFoundException('Facture introuvable');
    }

    return facture;
  }

  async update(entrepriseId: number, id: number, dto: UpdateFactureDto) {
    const facture = await this.findOne(entrepriseId, id);

    if (!estModifiableFacture(facture.statut)) {
      throw new BadRequestException(
        `Impossible de modifier une facture au statut ${facture.statut}`,
      );
    }

    /**
     * Pays et devise de l'entreprise.
     */
    const entreprise = await this.getEntrepriseFacturation(entrepriseId);

    const paysId = entreprise.pays_id;

    const devise = entreprise.pays.devise;

    /**
     * Si les lignes sont modifiées,
     * on les résout à nouveau.
     */
    if (dto.lignes) {
      const lignesResolues = await this.resoudreLignes(
        entrepriseId,
        dto.lignes,
      );

      const lignesCalculees = this.calculService.preparerLignes(lignesResolues);

      const totaux = this.calculService.calculerTotaux(lignesCalculees);

      return this.prisma.facture.update({
        where: {
          id,
        },

        data: {
          ...(dto.client_id !== undefined && {
            client_id: dto.client_id,
          }),

          ...(dto.date_echeance && {
            date_echeance: new Date(dto.date_echeance),
          }),

          /**
           * Toujours déterminé côté serveur.
           */
          pays_id: paysId,

          devise,

          ...(dto.mode_paiement !== undefined && {
            mode_paiement: dto.mode_paiement,
          }),

          ...totaux,

          facture_ligne: {
            deleteMany: {},

            create: lignesCalculees,
          },
        },

        include: {
          facture_ligne: true,
        },
      });
    }

    return this.prisma.facture.update({
      where: {
        id,
      },

      data: {
        ...(dto.client_id !== undefined && {
          client_id: dto.client_id,
        }),

        ...(dto.date_echeance && {
          date_echeance: new Date(dto.date_echeance),
        }),

        pays_id: paysId,

        devise,

        ...(dto.mode_paiement !== undefined && {
          mode_paiement: dto.mode_paiement,
        }),
      },

      include: {
        facture_ligne: true,
      },
    });
  }

  async changerStatut(
    entrepriseId: number,
    id: number,
    nouveauStatut: StatutFacture,
  ) {
    const facture = await this.findOne(entrepriseId, id);

    verifierTransitionFacture(facture.statut, nouveauStatut);

    return this.prisma.facture.update({
      where: {
        id,
      },

      data: {
        statut: nouveauStatut,
      },
    });
  }

  async remove(entrepriseId: number, id: number) {
    const facture = await this.findOne(entrepriseId, id);

    if (!estSupprimableFacture(facture.statut)) {
      throw new BadRequestException(
        'Seule une facture en brouillon peut être supprimée',
      );
    }

    return this.prisma.facture.delete({
      where: {
        id,
      },
    });
  }

  async verifierRetards() {
    return this.prisma.facture.updateMany({
      where: {
        date_echeance: {
          lt: new Date(),
        },

        statut: {
          in: ['ENVOYEE', 'PARTIELLEMENT_PAYEE'],
        },
      },

      data: {
        statut: 'EN_RETARD',
      },
    });
  }

  async recalculerStatutPaiement(
    id: number,
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    const facture = await client.facture.findUnique({
      where: {
        id,
      },

      include: {
        paiement: true,
      },
    });

    if (!facture) {
      throw new NotFoundException('Facture introuvable');
    }

    if (['ANNULEE', 'PAYEE'].includes(facture.statut)) {
      return facture;
    }

    const totalPaye = facture.paiement.reduce(
      (acc, p) => acc.plus(p.montant),
      new Decimal(0),
    );

    let nouveauStatut: StatutFacture = facture.statut;

    if (totalPaye.gte(facture.total_ttc)) {
      nouveauStatut = 'PAYEE';
    } else if (totalPaye.gt(0)) {
      nouveauStatut = 'PARTIELLEMENT_PAYEE';
    } else {
      nouveauStatut =
        facture.statut === 'PARTIELLEMENT_PAYEE' ? 'ENVOYEE' : facture.statut;
    }

    if (nouveauStatut !== facture.statut) {
      return client.facture.update({
        where: {
          id,
        },

        data: {
          statut: nouveauStatut,
        },
      });
    }

    return facture;
  }

  async findOneWithDetails(entrepriseId: number, id: number) {
    const facture = await this.prisma.facture.findFirst({
      where: {
        id,
        entreprise_id: entrepriseId,
      },

      include: {
        facture_ligne: true,

        client: {
          include: {
            pays: true,
          },
        },

        entreprise: {
          include: {
            pays: true,
          },
        },

        pays: true,

        paiement: {
          orderBy: {
            date_paiement: 'desc',
          },
        },

        devis: true,
      },
    });

    if (!facture) {
      throw new NotFoundException('Facture introuvable');
    }

    return facture;
  }

  async getRegroupementTva(entrepriseId: number, id: number) {
    const facture = await this.findOne(entrepriseId, id);

    return this.calculService.regrouperParTauxTva(facture.facture_ligne);
  }

  async recalculerTotaux(entrepriseId: number, id: number) {
    const facture = await this.findOne(entrepriseId, id);

    const totaux = this.calculService.calculerTotaux(facture.facture_ligne);

    return this.prisma.facture.update({
      where: {
        id,
      },

      data: {
        total_ht: totaux.total_ht,

        total_tva: totaux.total_tva,

        total_ttc: totaux.total_ttc,
      },

      include: {
        facture_ligne: true,
      },
    });
  }
}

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
import { ProduitServiceService } from '../produit-service/produit-service.service';

import { CreateFactureDto } from './dto/create-facture.dto';
import { CreateFactureLigneDto } from './dto/create-facture-ligne.dto';
import { UpdateFactureDto } from './dto/update-facture.dto';
import { CreateFactureChatbotDto } from './dto/create-facture-chatbot.dto';
import {
  verifierTransitionFacture,
  estModifiableFacture,
  estSupprimableFacture,
} from './facture-statut.machine';

import { StatutFacture, Prisma } from 'generated/prisma/client';
import { TypeLigne, TypeProduitService } from 'generated/prisma/enums';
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
    private readonly produitServiceService: ProduitServiceService,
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
          prix_unitaire_ht: produit.prix_unitaire_ht,
          taux_tva: produit.taux_tva.taux,
          type_ligne:
            produit.type === 'SERVICE' ? TypeLigne.SERVICE : TypeLigne.PRODUIT,
        };
      }),
    );
  }

  /**
   * Résout un produit/service par nom pour cette entreprise (réutilise la
   * recherche floue existante de ProduitServiceService), ou le crée dans le
   * catalogue s'il n'existe pas encore.
   *
   * Le chatbot ne fournit jamais de produit_id : seulement une description
   * en texte libre donnée par l'utilisateur. Même logique que la résolution
   * du client par nom/matricule_fiscal dans creerViaChatbot().
   *
   * NOTE: en cas de plusieurs résultats, on prend le premier actif trouvé.
   * Pas de désambiguïsation pour l'instant — à revoir si des collisions de
   * noms posent problème en pratique.
   */
  private async resoudreOuCreerProduit(
    entrepriseId: number,
    nom: string,
    typeLigne: TypeLigne,
    prixDefaut: number,
    tauxTvaId: number,
  ) {
    const nomNettoye = nom?.trim();
    if (!nomNettoye) {
      throw new BadRequestException(
        'Description du produit/service manquante pour résoudre une ligne PRODUIT/SERVICE',
      );
    }

    const resultats = await this.produitServiceService.searchProduitsServices(
      nomNettoye,
      entrepriseId,
    );
    const produitExistant = resultats.find((p) => p.actif);
    if (produitExistant) {
      return produitExistant;
    }

    // Aucun produit correspondant : on le crée à la volée dans le catalogue
    return this.produitServiceService.createProduitService(
      {
        nom: nomNettoye,
        prix_unitaire_ht: prixDefaut,
        type:
          typeLigne === TypeLigne.SERVICE
            ? TypeProduitService.SERVICE
            : TypeProduitService.PRODUIT,
        taux_tva_id: tauxTvaId,
        actif: true,
      },
      entrepriseId,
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
    const entreprise = await this.getEntrepriseFacturation(entrepriseId);

    const paysId = entreprise.pays_id;
    const devise = entreprise.pays.devise;

    const numero = await this.numerotationService.genererNumero(
      entrepriseId,
      TypeDocument.FACTURE,
    );

    const lignesResolues = await this.resoudreLignes(entrepriseId, dto.lignes);
    const lignesCalculees = this.calculService.preparerLignes(lignesResolues);
    const totaux = this.calculService.calculerTotaux(lignesCalculees);

    return this.prisma.facture.create({
      data: {
        entreprise_id: entrepriseId,
        client_id: dto.client_id,
        pays_id: paysId,
        numero,
        date_echeance: new Date(dto.date_echeance),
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
        client: true, // ✅ AJOUTÉ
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
          client: true, // ✅ AJOUTÉ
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

  // ✅ MODIFIÉ : Ajout de client: true
  async findAll(entrepriseId: number, statut?: StatutFacture) {
    return this.prisma.facture.findMany({
      where: {
        entreprise_id: entrepriseId,
        ...(statut ? { statut } : {}),
      },
      include: {
        client: true, // ✅ AJOUTÉ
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

    const entreprise = await this.getEntrepriseFacturation(entrepriseId);
    const paysId = entreprise.pays_id;
    const devise = entreprise.pays.devise;

    if (dto.lignes) {
      const lignesResolues = await this.resoudreLignes(
        entrepriseId,
        dto.lignes,
      );
      const lignesCalculees = this.calculService.preparerLignes(lignesResolues);
      const totaux = this.calculService.calculerTotaux(lignesCalculees);

      return this.prisma.facture.update({
        where: { id },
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
          ...totaux,
          facture_ligne: {
            deleteMany: {},
            create: lignesCalculees,
          },
        },
        include: {
          facture_ligne: true,
          client: true, // ✅ AJOUTÉ
        },
      });
    }

    return this.prisma.facture.update({
      where: { id },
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
        client: true, // ✅ AJOUTÉ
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
      where: { id },
      data: { statut: nouveauStatut },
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
      where: { id },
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
      where: { id },
      include: { paiement: true },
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
        where: { id },
        data: { statut: nouveauStatut },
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
      where: { id },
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

  /**
   * Point d'entrée dédié à l'agent IA : prend des paramètres simplifiés
   * (nom client, matricule fiscal, adresse, date, éléments en texte libre),
   * résout/crée le client, résout/crée chaque produit/service par nom,
   * construit un CreateFactureDto complet conforme à CreateFactureLigneDto,
   * puis réutilise la logique existante `creer()` (numérotation, calcul des
   * totaux via CalculService, etc. inclus).
   */
  async creerViaChatbot(entrepriseId: number, dto: CreateFactureChatbotDto) {
    // 1. Récupérer l'entreprise + son pays (pour devise et pays_id par défaut)
    const entreprise = await this.prisma.entreprise.findUnique({
      where: { id: entrepriseId },
      include: { pays: true },
    });

    if (!entreprise) {
      throw new NotFoundException('Entreprise introuvable');
    }

    // 2. Chercher le client par matricule_fiscal dans cette entreprise
    //    NOTE: le modèle Client n'a pas de "numero_tva" -> on utilise matricule_fiscal
    //    comme clé de correspondance la plus proche (pas de contrainte @unique dessus,
    //    donc on prend le premier trouvé).
    let client = await this.prisma.client.findFirst({
      where: {
        entreprise_id: entrepriseId,
        matricule_fiscal: dto.numero_tva,
      },
    });

    // 3. Le créer automatiquement s'il n'existe pas
    if (!client) {
      client = await this.prisma.client.create({
        data: {
          entreprise_id: entrepriseId,
          type: 'entreprise', // hypothèse : les clients créés via chatbot sont des entreprises
          nom: dto.client,
          matricule_fiscal: dto.numero_tva,
          adresse: dto.adresse_client,
          pays_id: entreprise.pays_id, // requis sur Client, on reprend celui de l'entreprise
        },
      });
    }

    // 4. Récupérer un taux de TVA actif pour ce pays
    //    NOTE: CreateFactureLigneDto.taux_tva est requis et le chatbot ne le fournit pas ;
    //    on prend le taux actif le plus récent pour le pays de l'entreprise.
    //    À ajuster si la logique métier réelle diffère (taux par produit, etc.).
    const tauxTvaActif = await this.prisma.tauxTva.findFirst({
      where: {
        pays_id: entreprise.pays_id,
        date_fin: null,
      },
      orderBy: { date_debut: 'desc' },
    });

    if (!tauxTvaActif) {
      throw new NotFoundException(
        `Aucun taux de TVA actif configuré pour le pays de l'entreprise (pays_id=${entreprise.pays_id})`,
      );
    }

    // 5. Valider la cohérence signe/type_ligne AVANT de construire les lignes :
    //    une REMISE doit être négative ou nulle, les autres types strictement
    //    positifs. Le DTO ne le vérifie pas lui-même (voir @IsNumber sans
    //    @IsPositive sur prix_unitaire_ht) car ce champ accepte les deux
    //    signes selon le type_ligne ; la cohérence est donc une règle
    //    métier, pas une règle de validation de champ isolé.
    for (const e of dto.elements) {
      if (e.type_ligne === TypeLigne.REMISE && e.prix_unitaire_ht > 0) {
        throw new BadRequestException(
          'Une ligne de type REMISE doit avoir un prix unitaire négatif ou nul',
        );
      }
      if (e.type_ligne !== TypeLigne.REMISE && e.prix_unitaire_ht <= 0) {
        throw new BadRequestException(
          `Une ligne de type ${e.type_ligne} doit avoir un prix unitaire strictement positif`,
        );
      }
    }

    // 6. Construire les lignes conformes à CreateFactureLigneDto.
    //    Pour PRODUIT/SERVICE, on résout (ou crée) le produit par nom : le
    //    chatbot ne fournit jamais de produit_id, seulement une description
    //    en texte libre donnée par l'utilisateur.
    const lignes: CreateFactureLigneDto[] = await Promise.all(
      dto.elements.map(async (e): Promise<CreateFactureLigneDto> => {
        if (e.type_ligne === TypeLigne.REMISE) {
          return {
            type_ligne: e.type_ligne,
            description: e.description,
            quantite: e.quantite,
            prix_unitaire_ht: e.prix_unitaire_ht,
            taux_tva: Number(tauxTvaActif.taux),
          };
        }

        const produit = await this.resoudreOuCreerProduit(
          entrepriseId,
          e.description,
          e.type_ligne,
          e.prix_unitaire_ht,
          tauxTvaActif.id,
        );

        return {
          type_ligne: e.type_ligne,
          produit_id: produit.id,
          description: e.description, // on garde la description du chatbot, pas produit.nom
          quantite: e.quantite,
          prix_unitaire_ht: e.prix_unitaire_ht, // prix négocié pour cette facture, pas forcément le prix catalogue
          taux_tva: Number(produit.taux_tva.taux),
        };
      }),
    );

    // 7. Construire le DTO complet attendu par creer()
    //    date_echeance = date_facture + DELAI_PAIEMENT_DEFAUT_JOURS (30 jours par défaut)
    const dateEcheance = new Date(dto.date_facture);
    dateEcheance.setDate(dateEcheance.getDate() + DELAI_PAIEMENT_DEFAUT_JOURS);

    const createFactureDto: CreateFactureDto = {
      client_id: client.id,
      date_echeance: dateEcheance.toISOString(),
      lignes,
    };

    // 8. Réutiliser la logique métier existante
    //    (génère le numéro, calcule les totaux via CalculService, statut BROUILLON par défaut)
    return this.creer(entrepriseId, createFactureDto);
  }
}
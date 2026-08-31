import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { StatutDepense } from 'generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CalculService } from '../common/services/calcul.service';
import { FournisseurService } from '../fournisseur/fournisseur.service';
import { CreateDepenseDto } from './dto/create-depense.dto';
import { UpdateDepenseDto } from './dto/update-depense.dto';
import { CreateDepenseFromAgentDto } from './dto/create-depense-from-agent.dto';

export interface FiltresDepense {
  fournisseur_id?: number;
  categorie_id?: number;
  statut?: StatutDepense;
  date_debut?: string;
  date_fin?: string;
}

// Taux de TVA légal par défaut, appliqué uniquement par le chemin agent
// (POST /depenses/creer-depuis-agent) quand le LLM ne le précise pas — ce
// qu'il ne fait jamais, ce champ n'est pas exposé côté agent. Exprimé en
// POURCENTAGE pour rester cohérent avec CreateDepenseDto.taux_tva (ex. 19,
// pas 0.19) et avec calculService.calculerDepense().
const TAUX_TVA_AGENT_DEFAUT = 19;

@Injectable()
export class DepenseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calculService: CalculService,
    private readonly fournisseurService: FournisseurService,
  ) {}

  async create(dto: CreateDepenseDto, entrepriseId: number) {
    await this.fournisseurService.findOne(dto.fournisseur_id, entrepriseId);

    if (dto.categorie_id) {
      const categorie = await this.prisma.categorie.findFirst({
        where: { id: dto.categorie_id, entreprise_id: entrepriseId },
      });
      if (!categorie) {
        throw new NotFoundException(
          'Catégorie non trouvée pour cette entreprise',
        );
      }
    }

    const montants = this.calculService.calculerDepense(
      dto.montant_ht,
      dto.taux_tva,
    );

    return this.prisma.depense.create({
      data: {
        entreprise_id: entrepriseId,
        fournisseur_id: dto.fournisseur_id,
        categorie_id: dto.categorie_id,
        description: dto.description,
        date_depense: new Date(dto.date_depense),
        date_echeance: dto.date_echeance ? new Date(dto.date_echeance) : null,
        reference_facture: dto.reference_facture,
        montant_ht: montants.montant_ht,
        taux_tva: dto.taux_tva,
        montant_tva: montants.montant_tva,
        montant_ttc: montants.montant_ttc,
        tva_recuperable: dto.tva_recuperable ?? true,
        mode_paiement: dto.mode_paiement,
        justificatif_url: dto.justificatif_url,
        statut: 'A_PAYER',
      },
      include: { fournisseur: true, categorie: true },
    });
  }

  /**
   * Endpoint dédié à l'agent IA (POST /depenses/creer-depuis-agent).
   *
   * Différences avec create() :
   * - fournisseur résolu par NOM (réutilise resolveFournisseurByNom, déjà
   *   utilisée par suggererCategorie ci-dessous et par les autres outils
   *   de l'agent comme relancer_client / mettre_a_jour_email_client). Ne
   *   crée PAS de fournisseur automatiquement.
   * - categorie_nom résolue par nom si elle existe, sinon CRÉÉE à la volée
   *   (findOrCreateCategorieParNom ci-dessous). Si absente, on retombe sur
   *   suggererCategorie() (historique fournisseur + mots-clés). Si aucune
   *   suggestion, la dépense est créée sans catégorie.
   * - montant reçu = TTC. montant_ht recalculé via TAUX_TVA_AGENT_DEFAUT,
   *   puis délégué à calculService.calculerDepense comme create().
   *
   * Délègue à create() pour la partie écriture, afin de ne jamais dupliquer
   * la logique de validation/persistance déjà en place.
   */
  async creerDepuisAgent(dto: CreateDepenseFromAgentDto, entrepriseId: number) {
    const fournisseur = await this.fournisseurService.resolveFournisseurByNom(
      dto.fournisseur,
      entrepriseId,
    );
 
    let categorie_id: number | undefined;
    let categorie_nom_finale: string | null = null;
    let categorie_creee = false;
 
    if (dto.categorie_nom) {
      const resultat = await this.findOrCreateCategorieParNom(
        dto.categorie_nom,
        entrepriseId,
      );
      categorie_id = resultat.categorie.id;
      categorie_nom_finale = resultat.categorie.nom;
      categorie_creee = resultat.creee;
    } else {
      const suggestion = await this.suggererCategorie(
        dto.fournisseur,
        entrepriseId,
        dto.description,
      );
      if (suggestion.categorie_id) {
        categorie_id = suggestion.categorie_id;
        categorie_nom_finale = suggestion.categorie_nom;
      }
      // sinon categorie_id reste undefined : dépense créée sans catégorie
    }
 
    const taux_tva = TAUX_TVA_AGENT_DEFAUT;
    const montant_ht =
      Math.round((dto.montant / (1 + taux_tva / 100)) * 10000) / 10000;
 
    const depense = await this.create(
      {
        fournisseur_id: fournisseur.id,
        categorie_id,
        description: dto.description,
        date_depense: dto.date ?? new Date().toISOString().slice(0, 10),
        montant_ht,
        taux_tva,
      } as CreateDepenseDto,
      entrepriseId,
    );
 
    return {
      ...depense,
      categorie_nom: categorie_nom_finale,
      categorie_creee,
      montant_ttc_saisi: dto.montant,
    };
  }

  async findOne(id: number, entrepriseId: number) {
    const depense = await this.prisma.depense.findFirst({
      where: { id, entreprise_id: entrepriseId },
      include: { fournisseur: true, categorie: true },
    });

    if (!depense) {
      throw new NotFoundException('Dépense introuvable');
    }

    return depense;
  }

  async findAll(entrepriseId: number, filtres: FiltresDepense) {
    return this.prisma.depense.findMany({
      where: {
        entreprise_id: entrepriseId,
        ...(filtres.fournisseur_id && {
          fournisseur_id: filtres.fournisseur_id,
        }),
        ...(filtres.categorie_id && { categorie_id: filtres.categorie_id }),
        ...(filtres.statut && { statut: filtres.statut }),
        ...(filtres.date_debut || filtres.date_fin
          ? {
              date_depense: {
                ...(filtres.date_debut && {
                  gte: new Date(filtres.date_debut),
                }),
                ...(filtres.date_fin && { lte: new Date(filtres.date_fin) }),
              },
            }
          : {}),
      },
      include: { fournisseur: true, categorie: true },
      orderBy: { date_depense: 'desc' },
    });
  }

  async update(id: number, dto: UpdateDepenseDto, entrepriseId: number) {
    const depense = await this.findOne(id, entrepriseId);

    if (dto.fournisseur_id) {
      await this.fournisseurService.findOne(dto.fournisseur_id, entrepriseId);
    }

    if (dto.categorie_id) {
      const categorie = await this.prisma.categorie.findFirst({
        where: { id: dto.categorie_id, entreprise_id: entrepriseId },
      });
      if (!categorie) {
        throw new NotFoundException(
          'Catégorie non trouvée pour cette entreprise',
        );
      }
    }

    const montantHt = dto.montant_ht ?? depense.montant_ht;
    const tauxTva = dto.taux_tva ?? depense.taux_tva;
    const montants = this.calculService.calculerDepense(montantHt, tauxTva);

    return this.prisma.depense.update({
      where: { id },
      data: {
        ...(dto.fournisseur_id && { fournisseur_id: dto.fournisseur_id }),
        ...(dto.categorie_id !== undefined && {
          categorie_id: dto.categorie_id,
        }),
        ...(dto.description && { description: dto.description }),
        ...(dto.date_depense && {
          date_depense: new Date(dto.date_depense),
        }),
        ...(dto.date_echeance !== undefined && {
          date_echeance: dto.date_echeance ? new Date(dto.date_echeance) : null,
        }),
        ...(dto.reference_facture !== undefined && {
          reference_facture: dto.reference_facture,
        }),
        montant_ht: montants.montant_ht,
        taux_tva: tauxTva,
        montant_tva: montants.montant_tva,
        montant_ttc: montants.montant_ttc,
        ...(dto.tva_recuperable !== undefined && {
          tva_recuperable: dto.tva_recuperable,
        }),
        ...(dto.mode_paiement !== undefined && {
          mode_paiement: dto.mode_paiement,
        }),
        ...(dto.justificatif_url !== undefined && {
          justificatif_url: dto.justificatif_url,
        }),
      },
      include: { fournisseur: true, categorie: true },
    });
  }

  async changerStatut(
    id: number,
    nouveauStatut: StatutDepense,
    entrepriseId: number,
  ) {
    await this.findOne(id, entrepriseId);

    return this.prisma.depense.update({
      where: { id },
      data: { statut: nouveauStatut },
      include: { fournisseur: true, categorie: true },
    });
  }

  async remove(id: number, entrepriseId: number) {
    await this.findOne(id, entrepriseId);
    return this.prisma.depense.delete({ where: { id } });
  }

  async verifierRetards() {
    return this.prisma.depense.updateMany({
      where: {
        date_echeance: { lt: new Date() },
        statut: 'A_PAYER',
      },
      data: { statut: 'EN_RETARD' },
    });
  }

  async totalParCategorie(
    entrepriseId: number,
    dateDebut?: string,
    dateFin?: string,
  ) {
    const depenses = await this.prisma.depense.findMany({
      where: {
        entreprise_id: entrepriseId,
        ...(dateDebut || dateFin
          ? {
              date_depense: {
                ...(dateDebut && { gte: new Date(dateDebut) }),
                ...(dateFin && { lte: new Date(dateFin) }),
              },
            }
          : {}),
      },
      include: { categorie: true },
    });

    const totaux = new Map<string, number>();

    for (const depense of depenses) {
      const cle = depense.categorie?.nom ?? 'Sans catégorie';
      const actuel = totaux.get(cle) ?? 0;
      totaux.set(cle, actuel + Number(depense.montant_ttc));
    }

    return Array.from(totaux.entries()).map(([categorie, total]) => ({
      categorie,
      total,
    }));
  }

  /**
   * Suggère une catégorie pour une dépense à partir du NOM du fournisseur
   * (résolu côté backend via FournisseurService.resolveFournisseurByNom).
   * Lecture seule.
   */
  async suggererCategorie(
    fournisseurNom: string,
    entrepriseId: number,
    description?: string,
  ) {
    const fournisseur = await this.fournisseurService.resolveFournisseurByNom(
      fournisseurNom,
      entrepriseId,
    );

    // 1. Historique : dernière dépense de ce fournisseur avec une catégorie
    const derniereDepense = await this.prisma.depense.findFirst({
      where: {
        fournisseur_id: fournisseur.id,
        entreprise_id: entrepriseId,
        categorie_id: { not: null },
      },
      orderBy: { date_creation: 'desc' },
      include: { categorie: true },
    });

    if (derniereDepense?.categorie) {
      return {
        categorie_id: derniereDepense.categorie.id,
        categorie_nom: derniereDepense.categorie.nom,
        source: 'historique_fournisseur',
        confiance: 'haute',
      };
    }

    // 2. Fallback : mots-clés dans la description (règles simples, à étoffer)
    if (description) {
      const categorieParMotCle = await this.matchParMotsCles(
        description,
        entrepriseId,
      );
      if (categorieParMotCle) {
        return {
          categorie_id: categorieParMotCle.id,
          categorie_nom: categorieParMotCle.nom,
          source: 'mots_cles',
          confiance: 'moyenne',
        };
      }
    }

    // 3. Aucune suggestion fiable
    return {
      categorie_id: null,
      categorie_nom: null,
      source: 'aucune_suggestion',
      confiance: 'nulle',
    };
  }

  /**
   * Cherche une catégorie de l'entreprise dont le nom apparaît (en partie)
   * dans la description de la dépense. Comparaison insensible à la casse
   * et aux accents. Règle simple à étoffer plus tard (table de synonymes,
   * ML, etc.).
   */
  private async matchParMotsCles(description: string, entrepriseId: number) {
    const categories = await this.prisma.categorie.findMany({
      where: { entreprise_id: entrepriseId },
    });

    if (categories.length === 0) {
      return null;
    }

    const normaliser = (texte: string) =>
      texte
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

    const descriptionNormalisee = normaliser(description);

    return (
      categories.find((categorie) =>
        descriptionNormalisee.includes(normaliser(categorie.nom)),
      ) ?? null
    );
  }


  /**
   * Résout une catégorie par nom (recherche exacte insensible à la casse) ;
   * la crée si elle n'existe pas encore pour cette entreprise. Utilisée
   * uniquement par le chemin agent (creerDepuisAgent) — le chemin "brut"
   * (create/update) travaille toujours avec un categorie_id déjà connu.
   */
  private async findOrCreateCategorieParNom(
    nom: string,
    entrepriseId: number,
  ): Promise<{ categorie: { id: number; nom: string }; creee: boolean }> {
    const existante = await this.prisma.categorie.findFirst({
      where: {
        entreprise_id: entrepriseId,
        nom: { equals: nom.trim(), mode: 'insensitive' },
      },
    });
 
    if (existante) {
      return { categorie: existante, creee: false };
    }
 
    const nouvelle = await this.prisma.categorie.create({
      data: {
        entreprise_id: entrepriseId,
        nom: nom.trim(),
      },
    });
 
    return { categorie: nouvelle, creee: true };
  }  
}
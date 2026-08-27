import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma, TypeClient } from 'generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import { MailService } from '../mail/mail.service';

@Injectable()
export class ClientService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
  ) {}

  async createClient(
    dto: CreateClientDto,
    entrepriseId: number,
    _utilisateurId: number,
  ) {
    try {
      return await this.prisma.client.create({
        data: {
          entreprise_id: entrepriseId,
          type: dto.type,
          nom: dto.nom,
          prenom: dto.prenom,
          email: dto.email,
          telephone: dto.telephone,
          adresse: dto.adresse,
          code_postal: dto.code_postal,
          ville: dto.ville,
          pays_id: dto.pays_id,
          siret: dto.siret,
          matricule_fiscal: dto.matricule_fiscal,
          adresse_legale: dto.adresse_legale,
          raison_sociale: dto.raison_sociale,
          note: dto.note,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Un client avec ce SIRET existe déjà pour cette entreprise',
        );
      }
      throw error;
    }
  }

  async findOne(id: number, entrepriseId: number) {
    const client = await this.prisma.client.findFirst({
      where: { id, entreprise_id: entrepriseId },
    });

    if (!client) {
      throw new NotFoundException('Client introuvable');
    }

    return client;
  }

  async findAll(entrepriseId: number) {
    return this.prisma.client.findMany({
      where: { entreprise_id: entrepriseId },
      orderBy: { nom: 'asc' },
    });
  }

  async findByType(type: string, entrepriseId: number) {
    if (!Object.values(TypeClient).includes(type as TypeClient)) {
      throw new BadRequestException(
        `Type de client invalide. Valeurs autorisées : ${Object.values(TypeClient).join(', ')}`,
      );
    }

    return this.prisma.client.findMany({
      where: { entreprise_id: entrepriseId, type: type as TypeClient },
      orderBy: { nom: 'asc' },
    });
  }

  async searchClients(searchTerm: string, entrepriseId: number) {
    return this.prisma.client.findMany({
      where: {
        entreprise_id: entrepriseId,
        OR: [
          { nom: { contains: searchTerm, mode: 'insensitive' } },
          { prenom: { contains: searchTerm, mode: 'insensitive' } },
          { email: { contains: searchTerm, mode: 'insensitive' } },
          { raison_sociale: { contains: searchTerm, mode: 'insensitive' } },
          { telephone: { contains: searchTerm, mode: 'insensitive' } },
        ],
      },
      orderBy: { nom: 'asc' },
    });
  }

  async updateClient(id: number, dto: UpdateClientDto, entrepriseId: number) {
    await this.findOne(id, entrepriseId); // vérifie existence + appartenance

    try {
      return await this.prisma.client.update({
        where: { id },
        data: {
          ...(dto.type && { type: dto.type }),
          ...(dto.nom && { nom: dto.nom }),
          ...(dto.prenom !== undefined && { prenom: dto.prenom }),
          ...(dto.email !== undefined && { email: dto.email }),
          ...(dto.telephone !== undefined && { telephone: dto.telephone }),
          ...(dto.adresse !== undefined && { adresse: dto.adresse }),
          ...(dto.code_postal !== undefined && {
            code_postal: dto.code_postal,
          }),
          ...(dto.ville !== undefined && { ville: dto.ville }),
          ...(dto.pays_id && { pays_id: dto.pays_id }),
          ...(dto.siret !== undefined && { siret: dto.siret }),
          ...(dto.matricule_fiscal !== undefined && {
            matricule_fiscal: dto.matricule_fiscal,
          }),
          ...(dto.adresse_legale !== undefined && {
            adresse_legale: dto.adresse_legale,
          }),
          ...(dto.raison_sociale !== undefined && {
            raison_sociale: dto.raison_sociale,
          }),
          ...(dto.note !== undefined && { note: dto.note }),
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Un client avec ce SIRET existe déjà pour cette entreprise',
        );
      }
      throw error;
    }
  }

  async deleteClient(id: number, entrepriseId: number) {
    await this.findOne(id, entrepriseId);

    const [nbDevis, nbFactures] = await Promise.all([
      this.prisma.devis.count({ where: { client_id: id } }),
      this.prisma.facture.count({ where: { client_id: id } }),
    ]);

    if (nbDevis > 0 || nbFactures > 0) {
      throw new BadRequestException(
        `Impossible de supprimer ce client : ${nbDevis} devis et ${nbFactures} facture(s) y sont rattachés`,
      );
    }

    return this.prisma.client.delete({ where: { id } });
  }

  // ============================================
  // RELANCE CHATBOT - Recherche + envoi d'email
  // ============================================

  private async resolveClientByNom(nom: string, entrepriseId: number) {
    return this.prisma.client.findMany({
      where: {
        entreprise_id: entrepriseId,
        OR: [
          { nom: { contains: nom, mode: 'insensitive' } },
          { prenom: { contains: nom, mode: 'insensitive' } },
          { raison_sociale: { contains: nom, mode: 'insensitive' } },
        ],
      },
    });
  }

  async relancerClientChatbot(nomRecherche: string, entrepriseId: number) {
    if (!nomRecherche || !nomRecherche.trim()) {
      return { status: 'erreur', message: 'Nom de client manquant.' };
    }

    const clients = await this.resolveClientByNom(nomRecherche.trim(), entrepriseId);

    if (clients.length === 0) {
      return {
        status: 'client_introuvable',
        message: `Aucun client trouvé correspondant à "${nomRecherche}".`,
      };
    }

    if (clients.length > 1) {
      return {
        status: 'plusieurs_clients',
        message: `Plusieurs clients correspondent à "${nomRecherche}", précise lequel.`,
        clients: clients.map((c) => ({
          id: c.id,
          nom: c.raison_sociale || `${c.prenom ?? ''} ${c.nom}`.trim(),
        })),
      };
    }

    const client = clients[0];

    if (!client.email || !client.email.trim()) {
      return {
        status: 'email_manquant',
        message: `${client.raison_sociale || client.nom} n'a pas d'adresse email enregistrée.`,
        client: { id: client.id, nom: client.raison_sociale || client.nom },
      };
    }

    const facturesOuvertes = await this.prisma.facture.findMany({
      where: {
        client_id: client.id,
        statut: { in: ['ENVOYEE', 'PARTIELLEMENT_PAYEE', 'EN_RETARD'] },
      },
      orderBy: { date_echeance: 'asc' },
    });

    const nomAffiche = client.raison_sociale || `${client.prenom ?? ''} ${client.nom}`.trim();

    try {
      await this.mailService.envoyerRelance(client.email, nomAffiche, facturesOuvertes);
    } catch (error) {
      return {
        status: 'erreur',
        message: `Échec de l'envoi de l'email à ${client.email} : ${error.message}`,
      };
    }

    return {
      status: 'succès',
      message: `Relance envoyée à ${nomAffiche} (${client.email}).`,
      factures_count: facturesOuvertes.length,
    };
  }

  async updateEmailChatbotByName(
    nomRecherche: string,
    email: string,
    entrepriseId: number,
  ) {
    if (!nomRecherche || !nomRecherche.trim()) {
      return { status: 'erreur', message: 'Nom de client manquant.' };
    }

    if (!email || !email.trim()) {
      return { status: 'erreur', message: 'Adresse email manquante.' };
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      return { status: 'erreur', message: `Adresse email invalide : "${email}".` };
    }

    const clients = await this.resolveClientByNom(nomRecherche.trim(), entrepriseId);

    if (clients.length === 0) {
      return {
        status: 'client_introuvable',
        message: `Aucun client trouvé correspondant à "${nomRecherche}".`,
      };
    }

    if (clients.length > 1) {
      return {
        status: 'plusieurs_clients',
        message: `Plusieurs clients correspondent à "${nomRecherche}", précise lequel.`,
        clients: clients.map((c) => ({
          id: c.id,
          nom: c.raison_sociale || `${c.prenom ?? ''} ${c.nom}`.trim(),
        })),
      };
    }

    const client = clients[0];
    const nomAffiche = client.raison_sociale || `${client.prenom ?? ''} ${client.nom}`.trim();

    await this.prisma.client.update({
      where: { id: client.id },
      data: { email: email.trim() },
    });

    return {
      status: 'succès',
      message: `Email mis à jour pour ${nomAffiche} : ${email.trim()}.`,
      client: { id: client.id, nom: nomAffiche, email: email.trim() },
    };
  }
}
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

interface FactureOuverte {
  numero: string;
  date_echeance: Date;
  total_ttc: any; // Decimal Prisma
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: nodemailer.Transporter;

  constructor(private configService: ConfigService) {
    this.transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: this.configService.get<string>('GMAIL_USER'),
        pass: this.configService.get<string>('GMAIL_APP_PASSWORD'),
      },
    });
  }

  async envoyerRelance(
    destinataire: string,
    nomClient: string,
    facturesOuvertes: FactureOuverte[],
  ): Promise<void> {
    const totalDu = facturesOuvertes.reduce(
      (somme, f) => somme + Number(f.total_ttc),
      0,
    );

    const listeFactures = facturesOuvertes.length
      ? facturesOuvertes
          .map(
            (f) =>
              `  - Facture ${f.numero} (échéance le ${f.date_echeance.toLocaleDateString('fr-FR')}) : ${Number(f.total_ttc).toFixed(2)} €`,
          )
          .join('\n')
      : '  Aucune facture ouverte trouvée pour le moment.';

    const texte = `Bonjour ${nomClient},

Nous nous permettons de vous rappeler que la ou les facture(s) suivante(s) demeure(nt) actuellement impayée(s) :

${listeFactures}

Montant total dû : ${totalDu.toFixed(2)} €

Nous vous remercions de bien vouloir procéder au règlement dans les meilleurs délais. Si ce paiement a déjà été effectué, merci de ne pas tenir compte de ce message.

Cordialement,
Le service facturation`;

    try {
      await this.transporter.sendMail({
        from: this.configService.get<string>('GMAIL_USER'),
        to: destinataire,
        subject: 'Rappel de paiement - Facture(s) en attente',
        text: texte,
      });
      this.logger.log(`Relance envoyée à ${destinataire}`);
    } catch (error) {
      this.logger.error(`Échec envoi email à ${destinataire} : ${error.message}`);
      throw error;
    }
  }
}

import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DevisService } from './devis.service';

@Injectable()
export class DevisScheduler {
  private readonly logger = new Logger(DevisScheduler.name);

  constructor(private readonly devisService: DevisService) {}

  @Cron('0 * * * *')
  async verifierExpirations() {
    const result = await this.devisService.verifierExpirations();

    if (result.count > 0) {
      this.logger.log(`${result.count} devis expiré(s) automatiquement.`);
    }
  }
}

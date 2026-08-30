import { Module } from '@nestjs/common';
import { FactureService } from './facture.service';
import { FactureController } from './facture.controller';
import { CommonModule } from 'src/common/common.module';
import { PdfModule } from 'src/pdf-client/pdf-client.module';
import { ProduitServiceModule } from 'src/produit-service/produit-service.module';

@Module({
  imports: [CommonModule, PdfModule, ProduitServiceModule],
  controllers: [FactureController],
  providers: [FactureService],
  exports: [FactureService],
})
export class FactureModule {}
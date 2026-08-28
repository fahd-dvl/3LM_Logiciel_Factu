import { Module } from '@nestjs/common';
import { FactureService } from './facture.service';
import { FactureController } from './facture.controller';
import { CommonModule } from 'src/common/common.module';
import { PdfModule } from 'src/pdf-client/pdf-client.module';
import { FactureController } from './facture.controller';

@Module({
  imports: [CommonModule, PdfModule],
  controllers: [FactureController],
  providers: [FactureService],
  controllers: [FactureController],
  exports: [FactureService],
})
export class FactureModule {}
// dto/update-devis-ligne.dto.ts
import { PartialType } from '@nestjs/mapped-types';
import { CreateDevisLigneDto } from './create-devis-ligne.dto';

/**
 * Ligne de devis pour la modification
 * Tous les champs sont optionnels
 */
export class UpdateDevisLigneDto extends PartialType(CreateDevisLigneDto) {}

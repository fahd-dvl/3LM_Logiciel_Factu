// dto/create-facture.dto.ts

import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  ValidateNested,
} from 'class-validator';

import { CreateFactureLigneDto } from './create-facture-ligne.dto';
import { MethodePaiement } from 'generated/prisma/enums';

export class CreateFactureDto {
  @IsInt()
  client_id: number;

  @IsDateString()
  date_echeance: string;

  @IsOptional()
  @IsEnum(MethodePaiement)
  mode_paiement?: MethodePaiement;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateFactureLigneDto)
  lignes: CreateFactureLigneDto[];
}

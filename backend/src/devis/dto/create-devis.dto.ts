// dto/create-devis.dto.ts
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { CreateDevisLigneDto } from './create-devis-ligne.dto';

export class CreateDevisDto {
  @IsInt()
  client_id: number;

  @IsInt()
  pays_id: number;

  @IsDateString()
  date_validite: string;

  // ❌ SUPPRIMÉ - La devise est déterminée par le backend
  // @IsString()
  // @MaxLength(10)
  // devise: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateDevisLigneDto)
  lignes: CreateDevisLigneDto[];
}

import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsPositive,
  IsInt,
  Min,
  MaxLength,
  IsEnum,
  IsBoolean,
} from 'class-validator';
import { Type } from 'class-transformer';
import { TypeProduitService } from 'generated/prisma/browser';

export class CreateProduitServiceDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  nom: string;

  @IsOptional()
  @IsString()
  description?: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  prix_unitaire_ht: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  unite?: string;

  @IsEnum(TypeProduitService)
  @IsNotEmpty()
  type: TypeProduitService;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  taux_tva_id: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  categorie_id?: number;

  @IsOptional()
  @IsBoolean()
  actif?: boolean;
}

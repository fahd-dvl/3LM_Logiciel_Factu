// dto/suggerer-categorie.dto.ts
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class SuggererCategorieDto {
  @IsString()
  @IsNotEmpty()
  fournisseur: string;

  @IsOptional()
  @IsString()
  description?: string;
}

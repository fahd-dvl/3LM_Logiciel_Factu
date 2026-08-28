// dto/suggerer-categorie.dto.ts
import { IsInt, IsOptional, IsString } from 'class-validator';

export class SuggererCategorieDto {
  @IsInt()
  fournisseur_id: number;

  @IsOptional()
  @IsString()
  description?: string;
}

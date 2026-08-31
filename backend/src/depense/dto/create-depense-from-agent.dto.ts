import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
} from 'class-validator';

/**
 * DTO de l'endpoint dédié à l'agent IA (POST /depenses/creer-depuis-agent).
 *
 * Contrairement à CreateDepenseDto (endpoint "brut" POST /depenses, qui
 * attend fournisseur_id/categorie_id déjà résolus et montant_ht + taux_tva
 * séparés), ce DTO accepte des NOMS et un montant TTC — c'est le format
 * naturel que le LLM manipule, la résolution se fait côté service.
 */
export class CreateDepenseFromAgentDto {
  @IsString()
  @MaxLength(255)
  fournisseur: string; // nom tel que fourni par l'utilisateur/LLM

  @IsString()
  @MaxLength(2000)
  description: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  montant: number; // TTC

  @IsOptional()
  @IsDateString()
  date?: string; // défaut : aujourd'hui, si absent

  @IsOptional()
  @IsString()
  @MaxLength(255)
  categorie_nom?: string; // réutilisée si elle existe, sinon créée
}
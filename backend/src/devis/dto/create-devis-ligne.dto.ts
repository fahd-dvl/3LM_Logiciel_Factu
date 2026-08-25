// dto/create-devis-ligne.dto.ts
import {
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
} from 'class-validator';

/**
 * Ligne de devis - Version finale
 *
 * Le prix unitaire HT et le taux de TVA ne sont PLUS envoyés par le frontend.
 * Ils sont résolus côté serveur à partir du produit référencé (produit_id).
 * Cela empêche toute falsification de prix depuis l'API/frontend.
 */
export class CreateDevisLigneDto {
  /**
   * ID du produit/service catalogué
   *
   * ⚠️ OBLIGATOIRE : chaque ligne de devis doit référencer un produit existant
   * dans le catalogue de l'entreprise.
   */
  @IsInt()
  produit_id: number;

  /**
   * Description personnalisée (optionnelle)
   *
   * Si fournie, elle remplace le nom du produit sur le devis.
   * Utile pour préciser une référence ou un libellé spécifique.
   */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  /**
   * Quantité commandée
   *
   * Doit être strictement positive (> 0).
   */
  @IsPositive()
  quantite: number;
}

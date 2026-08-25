// dto/create-facture-ligne.dto.ts

import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

export type TypeLigneFacture = 'PRODUIT' | 'SERVICE' | 'REMISE';

export class CreateFactureLigneDto {
  /**
   * PRODUIT / SERVICE :
   * ligne provenant du catalogue.
   *
   * REMISE :
   * ligne libre saisie manuellement.
   */
  @IsOptional()
  @IsIn(['PRODUIT', 'SERVICE', 'REMISE'])
  type_ligne?: TypeLigneFacture;

  /**
   * Obligatoire pour PRODUIT / SERVICE.
   */
  @ValidateIf((o) => o.type_ligne !== 'REMISE')
  @IsInt()
  produit_id?: number;

  /**
   * Description personnalisée.
   */
  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;

  /**
   * Quantité.
   */
  @IsOptional()
  @IsPositive()
  quantite?: number;

  /**
   * Obligatoire pour REMISE.
   *
   * Le frontend envoie une valeur négative.
   */
  @ValidateIf((o) => o.type_ligne === 'REMISE')
  @IsNumber({ maxDecimalPlaces: 4 })
  prix_unitaire_ht?: number;

  /**
   * TVA de la remise.
   */
  @IsOptional()
  @Min(0)
  taux_tva?: number;
}

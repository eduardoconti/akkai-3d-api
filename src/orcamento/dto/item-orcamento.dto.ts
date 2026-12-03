import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { trimStringValue } from '@common/transforms/trim-string.transform';

/** Máximo de produtos por orçamento: o mesmo limite de itens de uma venda. */
export const MAXIMO_ITENS_ORCAMENTO = 12;

/** Tamanho da coluna `observacao` de `item_orcamento`. */
export const MAXIMO_CARACTERES_OBSERVACAO_ITEM = 255;

export class ItemOrcamentoDto {
  @ApiProperty({ example: 10, description: 'ID do produto do catálogo.' })
  @Type(() => Number)
  @IsInt({ message: 'O produto do item deve ser um número inteiro.' })
  @Min(1, { message: 'O produto do item deve ser maior que zero.' })
  @Max(2147483647, { message: 'O produto do item é inválido.' })
  idProduto!: number;

  @ApiProperty({ example: 2, minimum: 1, maximum: 500 })
  @Type(() => Number)
  @IsInt({ message: 'A quantidade do item deve ser um número inteiro.' })
  @Min(1, { message: 'A quantidade do item deve ser de no mínimo 1 unidade.' })
  @Max(500, {
    message: 'A quantidade do item deve ser de no máximo 500 unidades.',
  })
  quantidade!: number;

  @ApiPropertyOptional({
    example: 'Azul com detalhes em branco',
    maxLength: MAXIMO_CARACTERES_OBSERVACAO_ITEM,
    description: 'Observações da peça, como as cores desejadas.',
  })
  @IsOptional()
  @Transform(trimStringValue)
  @IsString({ message: 'A observação do item deve ser um texto.' })
  @MaxLength(MAXIMO_CARACTERES_OBSERVACAO_ITEM, {
    message: `A observação do item deve ter no máximo ${MAXIMO_CARACTERES_OBSERVACAO_ITEM} caracteres.`,
  })
  observacao?: string;
}

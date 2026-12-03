import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { trimStringValue } from '@common/transforms/trim-string.transform';
import {
  CanalAtendimentoOrcamento,
  StatusOrcamento,
  TipoOrcamento,
} from '@orcamento/enums';
import { ItemOrcamentoDto, MAXIMO_ITENS_ORCAMENTO } from './item-orcamento.dto';

export class AtualizarOrcamentoDto {
  @IsOptional()
  @Transform(trimStringValue)
  @IsString({ message: 'O nome do cliente deve ser um texto.' })
  @MinLength(2, {
    message: 'O nome do cliente deve ter pelo menos 2 caracteres.',
  })
  @MaxLength(120, {
    message: 'O nome do cliente deve ter no máximo 120 caracteres.',
  })
  nomeCliente?: string;

  @IsOptional()
  @Transform(trimStringValue)
  @IsString({ message: 'O telefone do cliente deve ser um texto.' })
  @MinLength(8, {
    message: 'O telefone do cliente deve ter pelo menos 8 caracteres.',
  })
  @MaxLength(30, {
    message: 'O telefone do cliente deve ter no máximo 30 caracteres.',
  })
  telefoneCliente?: string;

  @IsOptional()
  @IsEnum(TipoOrcamento, { message: 'O tipo do orçamento é inválido.' })
  tipo?: TipoOrcamento;

  @IsOptional()
  @IsEnum(CanalAtendimentoOrcamento, {
    message: 'O canal de atendimento deve ser WPP ou INSTAGRAM.',
  })
  canalAtendimento?: CanalAtendimentoOrcamento;

  @IsOptional()
  @IsInt({ message: 'A feira deve ser um número inteiro.' })
  @IsPositive({ message: 'Selecione uma feira válida.' })
  idFeira?: number;

  @IsOptional()
  @IsEnum(StatusOrcamento, { message: 'O status do orçamento é inválido.' })
  status?: StatusOrcamento;

  @IsOptional()
  @IsInt({ message: 'O valor deve ser um número inteiro (em centavos).' })
  @IsPositive({ message: 'O valor deve ser maior que zero.' })
  valor?: number;

  @ApiPropertyOptional({
    format: 'date',
    example: '2026-12-20',
    description:
      'Data de entrega prometida (AAAA-MM-DD). Enviar null remove o prazo.',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'O prazo deve estar no formato AAAA-MM-DD.',
  })
  @IsDateString(
    { strict: true },
    { message: 'O prazo deve ser uma data válida.' },
  )
  prazo?: string | null;

  @IsOptional()
  @Transform(trimStringValue)
  @IsString({ message: 'A descrição deve ser um texto.' })
  @MaxLength(1000, {
    message: 'A descrição deve ter no máximo 1000 caracteres.',
  })
  descricao?: string;

  @IsOptional()
  @Transform(trimStringValue)
  @IsUrl(
    { require_protocol: true },
    { message: 'O link STL deve ser uma URL válida.' },
  )
  @MaxLength(500, {
    message: 'O link STL deve ter no máximo 500 caracteres.',
  })
  linkSTL?: string;

  @ApiPropertyOptional({
    type: () => [ItemOrcamentoDto],
    description:
      'Produtos do catálogo do orçamento. Na alteração, omitir mantém os produtos atuais e uma lista vazia remove todos.',
  })
  @IsOptional()
  @IsArray({
    message: 'Os produtos do orçamento devem ser enviados em uma lista.',
  })
  @ArrayMaxSize(MAXIMO_ITENS_ORCAMENTO, {
    message: `O orçamento deve possuir no máximo ${MAXIMO_ITENS_ORCAMENTO} produtos.`,
  })
  @ArrayUnique((item: ItemOrcamentoDto) => item.idProduto, {
    message: 'O mesmo produto não pode ser informado mais de uma vez.',
  })
  @ValidateNested({ each: true })
  @Type(() => ItemOrcamentoDto)
  itens?: ItemOrcamentoDto[];
}

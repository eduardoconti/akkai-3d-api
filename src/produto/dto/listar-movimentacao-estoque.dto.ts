import {
  OrigemMovimentacaoEstoque,
  TipoMovimentacaoEstoque,
} from '@produto/enums';

class ProdutoResumoMovimentacaoDto {
  id!: number;
  codigo!: number;
  nome!: string;
}

export class ListarMovimentacaoEstoqueDto {
  id!: number;
  idProduto!: number;
  idItemVenda?: number;
  idVenda?: number;
  brinde?: boolean;
  usuario!: string;
  quantidade!: number;
  tipo!: TipoMovimentacaoEstoque;
  origem!: OrigemMovimentacaoEstoque;
  dataInclusao!: Date;
  /** Falso para movimentações geradas por venda, consignação, devolução ou troca. */
  podeExcluir!: boolean;
  produto?: ProdutoResumoMovimentacaoDto;
}

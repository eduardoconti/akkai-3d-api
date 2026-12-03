export enum TipoMovimentacaoEstoque {
  ENTRADA = 'E',
  SAIDA = 'S',
}

export enum OrigemMovimentacaoEstoque {
  COMPRA = 'COMPRA',
  VENDA = 'VENDA',
  AJUSTE = 'AJUSTE',
  PERDA = 'PERDA',
  PRODUCAO = 'PRODUCAO',
  CONSIGNACAO = 'CONSIGNACAO',
  DEVOLUCAO = 'DEVOLUCAO',
  TROCA = 'TROCA',
}

/**
 * Origens geradas por outros fluxos (venda, consignação, devolução e troca).
 * Essas movimentações só mudam pelo próprio fluxo que as criou, nunca à mão.
 */
export const ORIGENS_MOVIMENTACAO_ESTOQUE_NAO_EXCLUIVEIS: readonly OrigemMovimentacaoEstoque[] =
  [
    OrigemMovimentacaoEstoque.VENDA,
    OrigemMovimentacaoEstoque.CONSIGNACAO,
    OrigemMovimentacaoEstoque.DEVOLUCAO,
    OrigemMovimentacaoEstoque.TROCA,
  ];

export function origemMovimentacaoEstoquePodeSerExcluida(
  origem: OrigemMovimentacaoEstoque,
): boolean {
  return !ORIGENS_MOVIMENTACAO_ESTOQUE_NAO_EXCLUIVEIS.includes(origem);
}

export enum StatusProduto {
  ATIVO = 'ATIVO',
  INATIVO = 'INATIVO',
}

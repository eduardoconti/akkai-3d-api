import {
  ORIGENS_MOVIMENTACAO_ESTOQUE_NAO_EXCLUIVEIS,
  OrigemMovimentacaoEstoque,
  origemMovimentacaoEstoquePodeSerExcluida,
} from './produto.enums';

describe('origemMovimentacaoEstoquePodeSerExcluida', () => {
  it.each([
    OrigemMovimentacaoEstoque.COMPRA,
    OrigemMovimentacaoEstoque.AJUSTE,
    OrigemMovimentacaoEstoque.PERDA,
    OrigemMovimentacaoEstoque.PRODUCAO,
  ])('deve permitir excluir a origem %s', (origem) => {
    expect(origemMovimentacaoEstoquePodeSerExcluida(origem)).toBe(true);
  });

  it.each([
    OrigemMovimentacaoEstoque.VENDA,
    OrigemMovimentacaoEstoque.CONSIGNACAO,
    OrigemMovimentacaoEstoque.DEVOLUCAO,
    OrigemMovimentacaoEstoque.TROCA,
  ])('não deve permitir excluir a origem %s', (origem) => {
    expect(origemMovimentacaoEstoquePodeSerExcluida(origem)).toBe(false);
  });

  it('deve classificar todas as origens existentes', () => {
    const todas = Object.values(OrigemMovimentacaoEstoque);
    const protegidas = todas.filter(
      (origem) => !origemMovimentacaoEstoquePodeSerExcluida(origem),
    );

    expect(protegidas).toEqual([
      ...ORIGENS_MOVIMENTACAO_ESTOQUE_NAO_EXCLUIVEIS,
    ]);
  });
});

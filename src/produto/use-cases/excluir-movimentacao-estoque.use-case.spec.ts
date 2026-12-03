import { BadRequestException } from '@nestjs/common';
import { EstoqueService } from '@produto/services';
import { ExcluirMovimentacaoEstoqueUseCase } from './excluir-movimentacao-estoque.use-case';

describe('ExcluirMovimentacaoEstoqueUseCase', () => {
  const montar = () => {
    const garantirMovimentacaoPodeSerExcluida = jest.fn();
    const excluirMovimentacao = jest.fn().mockResolvedValue(undefined);
    const useCase = new ExcluirMovimentacaoEstoqueUseCase({
      garantirMovimentacaoPodeSerExcluida,
      excluirMovimentacao,
    } as unknown as EstoqueService);

    return {
      useCase,
      garantirMovimentacaoPodeSerExcluida,
      excluirMovimentacao,
    };
  };

  it('deve validar a movimentação antes de excluir', async () => {
    const {
      useCase,
      garantirMovimentacaoPodeSerExcluida,
      excluirMovimentacao,
    } = montar();
    garantirMovimentacaoPodeSerExcluida.mockResolvedValue({ id: 7 });

    await useCase.execute({ id: 7 });

    expect(garantirMovimentacaoPodeSerExcluida).toHaveBeenCalledWith(7);
    expect(excluirMovimentacao).toHaveBeenCalledWith(7);
  });

  it('não deve excluir quando a movimentação não pode ser excluída', async () => {
    const {
      useCase,
      garantirMovimentacaoPodeSerExcluida,
      excluirMovimentacao,
    } = montar();
    garantirMovimentacaoPodeSerExcluida.mockRejectedValue(
      new BadRequestException('Origem protegida.'),
    );

    await expect(useCase.execute({ id: 7 })).rejects.toThrow(
      BadRequestException,
    );
    expect(excluirMovimentacao).not.toHaveBeenCalled();
  });
});

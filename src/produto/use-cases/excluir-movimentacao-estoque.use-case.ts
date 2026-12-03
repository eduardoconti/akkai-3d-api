import { Injectable } from '@nestjs/common';
import { EstoqueService } from '@produto/services';

export interface ExcluirMovimentacaoEstoqueInput {
  id: number;
}

@Injectable()
export class ExcluirMovimentacaoEstoqueUseCase {
  constructor(private readonly estoqueService: EstoqueService) {}

  async execute(input: ExcluirMovimentacaoEstoqueInput): Promise<void> {
    await this.estoqueService.garantirMovimentacaoPodeSerExcluida(input.id);
    await this.estoqueService.excluirMovimentacao(input.id);
  }
}

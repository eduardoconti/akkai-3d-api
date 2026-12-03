import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ItemOrcamento, Orcamento } from '@orcamento/entities';
import { PesquisarOrcamentosDto } from '@orcamento/dto';
import { ResultadoPaginado } from '@common/interfaces/resultado-paginado.interface';
import { Repository, SelectQueryBuilder } from 'typeorm';
import {
  calcularOffset,
  criarResultadoPaginado,
} from '@common/utils/paginacao.util';
import {
  ConsultaOrcamentosPendentes,
  FinalizacaoOrcamento,
  OrcamentosPendentes,
} from '@orcamento/contracts';
import { OrdenacaoOrcamento, StatusOrcamento } from '@orcamento/enums';

@Injectable()
export class OrcamentoService
  implements FinalizacaoOrcamento, ConsultaOrcamentosPendentes
{
  private readonly logger = new Logger(OrcamentoService.name);

  constructor(
    @InjectRepository(Orcamento)
    private readonly orcamentoRepository: Repository<Orcamento>,
  ) {}

  async inserirOrcamento(orcamento: Orcamento): Promise<Orcamento> {
    return this.orcamentoRepository.save(orcamento).catch((error) => {
      this.logger.error('Erro ao inserir orçamento', error);
      throw new InternalServerErrorException('Erro ao inserir orçamento');
    });
  }

  async atualizarOrcamento(orcamento: Orcamento): Promise<Orcamento> {
    return this.orcamentoRepository.save(orcamento).catch((error) => {
      this.logger.error('Erro ao atualizar orçamento', error);
      throw new InternalServerErrorException('Erro ao atualizar orçamento');
    });
  }

  /**
   * Salva o orçamento trocando todos os seus produtos pelos de `orcamento.itens`.
   * Os antigos são removidos antes porque o cascade só insere e atualiza.
   */
  async atualizarOrcamentoSubstituindoItens(
    orcamento: Orcamento,
  ): Promise<Orcamento> {
    return this.orcamentoRepository.manager
      .transaction(async (manager) => {
        await manager.delete(ItemOrcamento, { idOrcamento: orcamento.id });
        return manager.save(orcamento);
      })
      .catch((error) => {
        this.logger.error('Erro ao atualizar produtos do orçamento', error);
        throw new InternalServerErrorException(
          'Erro ao atualizar produtos do orçamento',
        );
      });
  }

  async buscarComItens(id: number): Promise<Orcamento | null> {
    return this.orcamentoRepository.findOne({
      where: { id },
      relations: ['feira', 'itens'],
    });
  }

  async buscarPorId(id: number): Promise<Orcamento | null> {
    return this.orcamentoRepository.findOne({
      where: { id },
      relations: ['feira'],
    });
  }

  async garantirOrcamentoPodeSerFinalizado(id: number): Promise<Orcamento> {
    const orcamento = await this.buscarPorId(id);

    if (!orcamento) {
      throw new NotFoundException(`Orçamento #${id} não encontrado.`);
    }

    orcamento.finalizar();
    return orcamento;
  }

  async garantirPodeSerFinalizado(id: number): Promise<Orcamento> {
    return this.garantirOrcamentoPodeSerFinalizado(id);
  }

  async listarOrcamentos(
    pesquisa: PesquisarOrcamentosDto,
  ): Promise<ResultadoPaginado<Orcamento>> {
    const offset = calcularOffset(pesquisa.pagina, pesquisa.tamanhoPagina);
    const queryBuilder = this.orcamentoRepository
      .createQueryBuilder('orcamento')
      .leftJoinAndSelect('orcamento.feira', 'feira')
      .leftJoinAndSelect('orcamento.itens', 'item')
      .skip(offset)
      .take(pesquisa.tamanhoPagina);
    this.ordenarListagem(queryBuilder, pesquisa.ordenarPor);
    const termo = pesquisa.termo?.toLowerCase();

    if (termo) {
      queryBuilder.andWhere(
        `(
          LOWER(COALESCE(orcamento.descricao, '')) LIKE :termo
          OR LOWER(orcamento.nomeCliente) LIKE :termo
          OR LOWER(COALESCE(orcamento.telefoneCliente, '')) LIKE :termo
        )`,
        { termo: `%${termo}%` },
      );
    }

    if (pesquisa.status?.length) {
      queryBuilder.andWhere('orcamento.status IN (:...status)', {
        status: pesquisa.status,
      });
    }

    if (pesquisa.tipo) {
      queryBuilder.andWhere('orcamento.tipo = :tipo', {
        tipo: pesquisa.tipo,
      });
    }

    if (pesquisa.canalAtendimento) {
      queryBuilder.andWhere('orcamento.canalAtendimento = :canalAtendimento', {
        canalAtendimento: pesquisa.canalAtendimento,
      });
    }

    const [itens, totalItens] = await queryBuilder.getManyAndCount();

    return criarResultadoPaginado(
      itens,
      pesquisa.pagina,
      pesquisa.tamanhoPagina,
      totalItens,
    );
  }

  /** Prazo mais próximo primeiro (sem prazo por último) ou mais recentes. */
  private ordenarListagem(
    queryBuilder: SelectQueryBuilder<Orcamento>,
    ordenarPor: OrdenacaoOrcamento = OrdenacaoOrcamento.DATA_INCLUSAO,
  ): void {
    if (ordenarPor === OrdenacaoOrcamento.PRAZO) {
      queryBuilder
        .orderBy('orcamento.prazo', 'ASC', 'NULLS LAST')
        .addOrderBy('orcamento.dataInclusao', 'DESC');
    } else {
      queryBuilder.orderBy('orcamento.dataInclusao', 'DESC');
    }

    queryBuilder
      .addOrderBy('orcamento.id', 'DESC')
      .addOrderBy('item.id', 'ASC');
  }

  async listarPendentes(limite: number): Promise<OrcamentosPendentes> {
    const [itens, total] = await this.orcamentoRepository
      .createQueryBuilder('orcamento')
      .select([
        'orcamento.id',
        'orcamento.nomeCliente',
        'orcamento.dataInclusao',
      ])
      .where('orcamento.status = :status', {
        status: StatusOrcamento.PENDENTE,
      })
      .orderBy('orcamento.dataInclusao', 'ASC')
      .addOrderBy('orcamento.id', 'ASC')
      .take(limite)
      .getManyAndCount();

    return {
      total,
      itens: itens.map((orcamento) => ({
        id: orcamento.id,
        nomeCliente: orcamento.nomeCliente,
        dataInclusao: orcamento.dataInclusao,
      })),
    };
  }

  async excluirOrcamento(id: number): Promise<void> {
    await this.orcamentoRepository.delete({ id }).catch((error) => {
      this.logger.error('Erro ao excluir orçamento', error);
      throw new InternalServerErrorException('Erro ao excluir orçamento');
    });
  }
}

import { BadRequestException } from '@nestjs/common';
import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '@auth/entities/user.entity';
import { Orcamento } from '@orcamento/entities';
import { TipoVenda } from '@venda/enums';
import { Feira } from './feira.entity';
import { ItemVenda, ItemVendaInput } from './item-venda.entity';
import { PagamentoVenda, PagamentoVendaInput } from './pagamento-venda.entity';

export interface InserirVendaInput {
  dataVenda: string | Date;
  tipo: TipoVenda;
  idFeira?: number;
  idCaixa?: number;
  idConsignacao?: number;
  idOrcamento?: number;
  desconto?: number;
  chaveIdempotencia?: string;
  itens: ItemVendaInput[];
  pagamentos: PagamentoVendaInput[];
}
@Entity('venda')
@Check('ck_venda_desconto_nao_negativo', '"desconto" >= 0')
@Check('ck_venda_valor_total_nao_negativo', '"valor_total" >= 0')
@Index('idx_venda_id_feira', ['idFeira'])
@Index('idx_venda_id_caixa', ['idCaixa'])
@Index('idx_venda_id_consignacao', ['idConsignacao'])
@Index('idx_venda_data_inclusao', ['dataInclusao'])
@Index('idx_venda_data_inclusao_tipo', ['dataInclusao', 'tipo'])
@Index('idx_venda_data_venda', ['dataVenda'])
@Index('idx_venda_data_venda_tipo', ['dataVenda', 'tipo'])
@Index('uk_venda_id_orcamento', ['idOrcamento'], {
  unique: true,
  where: '"id_orcamento" IS NOT NULL',
})
@Index('uk_venda_chave_idempotencia', ['chaveIdempotencia'], {
  unique: true,
  where: '"chave_idempotencia" IS NOT NULL',
})
export class Venda {
  @PrimaryGeneratedColumn({
    primaryKeyConstraintName: 'pk_venda',
  })
  id!: number;

  @Column({
    type: 'timestamp',
    default: () => 'CURRENT_TIMESTAMP',
    name: 'data_inclusao',
  })
  dataInclusao!: Date;

  @Column({
    type: 'timestamp',
    name: 'data_venda',
  })
  dataVenda!: Date;

  @Column({ type: 'integer', name: 'valor_total' })
  valorTotal!: number;

  @Column({ type: 'enum', enum: TipoVenda, enumName: 'tipo_venda_enum' })
  tipo!: TipoVenda;

  @Column({ type: 'integer', default: 0 })
  desconto!: number;

  valorLiquido?: number;

  @Column({
    type: 'varchar',
    length: 64,
    name: 'chave_idempotencia',
    nullable: true,
  })
  chaveIdempotencia?: string;

  @Column({ type: 'integer', name: 'id_usuario_inclusao' })
  idUsuarioInclusao!: number;

  @ManyToOne(() => User)
  @JoinColumn({
    name: 'id_usuario_inclusao',
    foreignKeyConstraintName: 'fk_venda_usuario_inclusao',
  })
  usuarioInclusao!: User;

  @Column({ type: 'integer', name: 'id_feira', nullable: true })
  idFeira?: number | null;

  @ManyToOne(() => Feira, (feira) => feira.vendas, { nullable: true })
  @JoinColumn({
    name: 'id_feira',
    foreignKeyConstraintName: 'fk_venda_feira',
  })
  feira?: Feira;

  @Column({ type: 'integer', name: 'id_caixa', nullable: true })
  idCaixa?: number | null;

  @Column({ type: 'integer', name: 'id_consignacao', nullable: true })
  idConsignacao?: number;

  @Column({ type: 'integer', name: 'id_orcamento', nullable: true })
  idOrcamento?: number;

  @ManyToOne(() => Orcamento, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'id_orcamento',
    foreignKeyConstraintName: 'fk_venda_orcamento',
  })
  orcamento?: Orcamento | null;

  @OneToMany(() => ItemVenda, (itemVenda) => itemVenda.venda, {
    cascade: true,
  })
  itens!: ItemVenda[];

  @OneToMany(() => PagamentoVenda, (pagamento) => pagamento.venda, {
    cascade: true,
  })
  pagamentos!: PagamentoVenda[];

  constructor() {}

  static criar(inserirVendaInput: InserirVendaInput): Venda {
    const venda = new Venda();
    venda.dataInclusao = new Date();
    venda.chaveIdempotencia = inserirVendaInput.chaveIdempotencia;
    venda.atualizar(inserirVendaInput);
    return venda;
  }

  atualizar(inserirVendaInput: InserirVendaInput): void {
    this.dataVenda = this.criarDataVenda(inserirVendaInput.dataVenda);
    this.tipo = inserirVendaInput.tipo;
    // Feira e caixa só existem em venda de feira. Usa null (e não undefined)
    // para o TypeORM gravar a limpeza quando o tipo deixa de ser FEIRA; com
    // undefined a coluna antiga permanece e a venda segue no caixa da feira.
    const vendaDeFeira = inserirVendaInput.tipo === TipoVenda.FEIRA;
    this.idFeira = vendaDeFeira ? (inserirVendaInput.idFeira ?? null) : null;
    this.idCaixa = vendaDeFeira ? (inserirVendaInput.idCaixa ?? null) : null;
    this.idConsignacao = inserirVendaInput.idConsignacao;
    this.idOrcamento = inserirVendaInput.idOrcamento;
    this.feira = undefined;
    this.orcamento = undefined;
    this.desconto = inserirVendaInput.desconto ?? 0;
    this.itens = inserirVendaInput.itens.map((item) => ItemVenda.criar(item));

    this.calcularValorTotal();
    this.pagamentos = inserirVendaInput.pagamentos.map((pagamento) =>
      PagamentoVenda.criar(pagamento),
    );
    this.validarPagamentos();
  }

  private criarDataVenda(dataVenda: string | Date): Date {
    const data = new Date(dataVenda);

    if (Number.isNaN(data.getTime())) {
      throw new BadRequestException('A data da venda deve ser válida.');
    }

    return data;
  }

  calcularValorLiquido(): number {
    const totalTaxas = (this.pagamentos ?? []).reduce(
      (total, pagamento) => total + (pagamento.valorTaxa ?? 0),
      0,
    );
    const totalImpostos = (this.pagamentos ?? []).reduce(
      (total, pagamento) => total + (pagamento.valorImposto ?? 0),
      0,
    );

    return this.valorTotal - totalTaxas - totalImpostos;
  }

  private calcularValorTotal(): void {
    const totalItens = this.itens.reduce(
      (total, item) => total + item.valorTotal,
      0,
    );

    if (this.desconto > totalItens) {
      throw new BadRequestException(
        'O desconto não pode ser maior que o valor total dos itens.',
      );
    }

    this.valorTotal = totalItens - this.desconto;
  }

  private validarPagamentos(): void {
    const totalPagamentos = this.pagamentos.reduce(
      (total, pagamento) => total + pagamento.valor,
      0,
    );

    if (totalPagamentos !== this.valorTotal) {
      throw new BadRequestException(
        'A soma dos pagamentos deve ser igual ao valor total da venda.',
      );
    }
  }

  obterItensCatalogo(): ItemVenda[] {
    return this.itens.filter((item) => item.idProduto);
  }
}

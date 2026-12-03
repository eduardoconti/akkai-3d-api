export enum StatusOrcamento {
  ATENDIMENTO = 'ATENDIMENTO',
  PENDENTE = 'PENDENTE',
  AGUARDANDO_APROVACAO = 'AGUARDANDO_APROVACAO',
  APROVADO = 'APROVADO',
  PRODUZIDO = 'PRODUZIDO',
  FINALIZADO = 'FINALIZADO',
  CANCELADO = 'CANCELADO',
}

export enum TipoOrcamento {
  FEIRA = 'FEIRA',
  LOJA = 'LOJA',
  ONLINE = 'ONLINE',
}

/** Critério de ordenação da listagem de orçamentos. */
export enum OrdenacaoOrcamento {
  DATA_INCLUSAO = 'DATA_INCLUSAO',
  PRAZO = 'PRAZO',
}

export enum CanalAtendimentoOrcamento {
  WPP = 'WPP',
  INSTAGRAM = 'INSTAGRAM',
}

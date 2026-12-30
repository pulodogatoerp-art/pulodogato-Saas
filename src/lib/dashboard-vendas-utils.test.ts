import { describe, it, expect } from 'vitest';
import {
  classificarFormaPagamento,
  contarContasVencendo,
  filtrarVendasLista,
  matchesFiltroEstoque,
  resumirFaturamentoPorFormaPagamento,
  resumirVendasDashboard,
  type VendaResumoItem,
} from '@/lib/dashboard-vendas-utils';
import type { ContaPagarBoleto } from '@/services/financeiroService';

const agoraFixo = new Date(2026, 11, 30, 14, 0, 0); // 30/12/2026 local

const vendasMock: VendaResumoItem[] = [
  {
    id: 'v1',
    numero: 'VDA-0001',
    cliente_nome: 'João da Silva',
    total: 350.5,
    forma_pagamento: 'PIX',
    created_at: new Date(2026, 11, 30, 9, 30, 0).toISOString(),
    tipo_documento_fiscal: 'nfce',
    nfe_status: 'autorizada',
    nfe_numero: '25',
    nfe_chave: '50261264514013000161650010000000251000000011',
  },
  {
    id: 'v2',
    numero: 'VDA-0002',
    cliente_nome: 'Oficina Central',
    total: 1200,
    forma_pagamento: 'Boleto',
    created_at: new Date(2026, 11, 26, 15, 0, 0).toISOString(),
    tipo_documento_fiscal: 'nfe',
    nfe_status: 'autorizada',
    nfe_numero: '10',
  },
  {
    id: 'v3',
    numero: 'VDA-0003',
    cliente_nome: 'Carlos Mecânico',
    total: 180,
    forma_pagamento: 'Dinheiro',
    created_at: new Date(2026, 11, 10, 11, 0, 0).toISOString(),
    tipo_documento_fiscal: 'nfce',
    nfe_status: 'cancelada',
    nfe_numero: '20',
  },
  {
    id: 'v4',
    numero: 'VDA-0004',
    cliente_nome: 'Maria Peças',
    total: 90,
    forma_pagamento: 'Cartão',
    created_at: new Date(2026, 10, 20, 10, 0, 0).toISOString(),
  },
];

describe('dashboard-vendas-utils', () => {
  it('resume vendas de hoje, faturamento do mês e notas autorizadas por modelo', () => {
    const r = resumirVendasDashboard(vendasMock, agoraFixo);
    expect(r.vendasHojeQtd).toBe(1);
    expect(r.vendasHojeTotal).toBe(350.5);
    expect(r.vendasMesQtd).toBe(3);
    expect(r.vendasMesTotal).toBe(1730.5);
    expect(r.nfceAutorizadasMes).toBe(1);
    expect(r.nfeAutorizadasMes).toBe(1);
    expect(r.totalNotasAutorizadasMes).toBe(2);
  });

  it('conta apenas contas pendentes vencendo dentro da janela futura', () => {
    const contas: ContaPagarBoleto[] = [
      {
        id: '1', tipo: 'compra', categoria: 'Fornecedor', fornecedor: 'A', numero_nota: '1',
        descricao: 'Vencida', parcela_numero: 1, parcela_total: 1, valor: 100,
        data_vencimento: '2026-12-25', data_pagamento: null, status: 'pendente', linha_digitavel: '', created_at: '',
      },
      {
        id: '2', tipo: 'compra', categoria: 'Fornecedor', fornecedor: 'B', numero_nota: '2',
        descricao: 'Vence hoje', parcela_numero: 1, parcela_total: 1, valor: 250.25,
        data_vencimento: '2026-12-30', data_pagamento: null, status: 'pendente', linha_digitavel: '', created_at: '',
      },
      {
        id: '3', tipo: 'compra', categoria: 'Frete', fornecedor: 'C', numero_nota: '3',
        descricao: 'Vence em 5 dias', parcela_numero: 1, parcela_total: 1, valor: 49.75,
        data_vencimento: '2027-01-04', data_pagamento: null, status: 'pendente', linha_digitavel: '', created_at: '',
      },
      {
        id: '4', tipo: 'compra', categoria: 'Frete', fornecedor: 'D', numero_nota: '4',
        descricao: 'Ja paga', parcela_numero: 1, parcela_total: 1, valor: 500,
        data_vencimento: '2026-12-31', data_pagamento: '2026-12-29', status: 'pago', linha_digitavel: '', created_at: '',
      },
      {
        id: '5', tipo: 'compra', categoria: 'Fornecedor', fornecedor: 'E', numero_nota: '5',
        descricao: 'Fora da janela', parcela_numero: 1, parcela_total: 1, valor: 800,
        data_vencimento: '2027-01-20', data_pagamento: null, status: 'pendente', linha_digitavel: '', created_at: '',
      },
    ];
    const venc = contarContasVencendo(contas, 7, '2026-12-30');
    expect(venc.qtd).toBe(2);
    expect(venc.valor).toBe(300);
  });

  it('filtra vendas por busca sem acento, período e status fiscal', () => {
    const porNome = filtrarVendasLista(
      vendasMock,
      { busca: 'joao', periodo: 'todos', statusFiscal: 'todos' },
      undefined,
      agoraFixo,
    );
    expect(porNome.qtd).toBe(1);
    expect(porNome.lista[0].id).toBe('v1');

    const porChave = filtrarVendasLista(
      vendasMock,
      { busca: '000000251000', periodo: 'todos', statusFiscal: 'todos' },
      undefined,
      agoraFixo,
    );
    expect(porChave.qtd).toBe(1);

    const ultimos7d = filtrarVendasLista(
      vendasMock,
      { busca: '', periodo: '7d', statusFiscal: 'emitidas' },
      undefined,
      agoraFixo,
    );
    expect(ultimos7d.qtd).toBe(2);
    expect(ultimos7d.totalValor).toBe(1550.5);

    const semNota = filtrarVendasLista(
      vendasMock,
      { busca: '', periodo: 'todos', statusFiscal: 'sem_nota' },
      undefined,
      agoraFixo,
    );
    expect(semNota.qtd).toBe(1);
    expect(semNota.lista[0].id).toBe('v4');

    const canceladas = filtrarVendasLista(
      vendasMock,
      { busca: '', periodo: 'todos', statusFiscal: 'canceladas' },
      undefined,
      agoraFixo,
    );
    expect(canceladas.qtd).toBe(1);
    expect(canceladas.lista[0].id).toBe('v3');
  });

  it('classifica e resume faturamento por Pix, Débito, Link, Boleto e Dinheiro', () => {
    expect(classificarFormaPagamento('MercadoPago - Pix')).toBe('pix');
    expect(classificarFormaPagamento('Cartão de Débito')).toBe('debito');
    expect(classificarFormaPagamento('Link de Pagamento')).toBe('link');
    expect(classificarFormaPagamento('Boleto')).toBe('boleto');
    expect(classificarFormaPagamento('Dinheiro')).toBe('dinheiro');
    expect(classificarFormaPagamento('Cartão de Crédito')).toBe('credito');

    const vendasPagamentos: VendaResumoItem[] = [
      { id: '1', numero: 'V1', cliente_nome: 'A', total: 200, forma_pagamento: 'Pix', created_at: agoraFixo.toISOString() },
      { id: '2', numero: 'V2', cliente_nome: 'B', total: 100, forma_pagamento: 'Cartão de Débito', created_at: agoraFixo.toISOString() },
      { id: '3', numero: 'V3', cliente_nome: 'C', total: 300, forma_pagamento: 'Link de Pagamento', created_at: agoraFixo.toISOString() },
      { id: '4', numero: 'V4', cliente_nome: 'D', total: 250, forma_pagamento: 'Boleto', created_at: agoraFixo.toISOString() },
      { id: '5', numero: 'V5', cliente_nome: 'E', total: 150, forma_pagamento: 'Dinheiro', created_at: agoraFixo.toISOString() },
    ];

    const resumo = resumirFaturamentoPorFormaPagamento(vendasPagamentos);
    expect(resumo.map((i) => i.key)).toEqual(['pix', 'debito', 'link', 'boleto', 'dinheiro']);
    expect(resumo.find((i) => i.key === 'pix')?.total).toBe(200);
    expect(resumo.find((i) => i.key === 'debito')?.percentual).toBe(10);
    expect(resumo.find((i) => i.key === 'link')?.total).toBe(300);
    expect(resumo.find((i) => i.key === 'boleto')?.total).toBe(250);
    expect(resumo.find((i) => i.key === 'dinheiro')?.total).toBe(150);

    const filtradoLink = filtrarVendasLista(
      vendasPagamentos,
      { busca: '', periodo: 'todos', statusFiscal: 'todos', formaPagamento: 'link' },
      undefined,
      agoraFixo,
    );
    expect(filtradoLink.qtd).toBe(1);
    expect(filtradoLink.totalValor).toBe(300);
  });

  it('filtra itens por disponibilidade de estoque (todos, com estoque, sem estoque)', () => {
    expect(matchesFiltroEstoque(5, 'todos')).toBe(true);
    expect(matchesFiltroEstoque(0, 'todos')).toBe(true);
    expect(matchesFiltroEstoque(null, 'todos')).toBe(true);

    expect(matchesFiltroEstoque(1, 'com_estoque')).toBe(true);
    expect(matchesFiltroEstoque(5, 'com_estoque')).toBe(true);
    expect(matchesFiltroEstoque(0, 'com_estoque')).toBe(false);
    expect(matchesFiltroEstoque(-1, 'com_estoque')).toBe(false);
    expect(matchesFiltroEstoque(null, 'com_estoque')).toBe(false);
    expect(matchesFiltroEstoque(undefined, 'com_estoque')).toBe(false);

    expect(matchesFiltroEstoque(0, 'sem_estoque')).toBe(true);
    expect(matchesFiltroEstoque(-1, 'sem_estoque')).toBe(true);
    expect(matchesFiltroEstoque(null, 'sem_estoque')).toBe(true);
    expect(matchesFiltroEstoque(undefined, 'sem_estoque')).toBe(true);
    expect(matchesFiltroEstoque(1, 'sem_estoque')).toBe(false);
    expect(matchesFiltroEstoque(5, 'sem_estoque')).toBe(false);
  });
});

import { describe, it, expect, vi } from 'vitest';
import {
  DEFAULT_CONFIG_FINANCEIRA,
  FILTRO_DESPESAS_COMPRA,
  calcularStatusEfetivo,
  calcularTaxaPagamento,
  extrairDuplicatasXmlNFe,
  filtrarContasPagar,
  gerarDespesasAcessoriaCompra,
  gerarParcelasContaPagar,
  mapearFormaPagamentoParaTaxa,
  resumirContasPagar,
} from '@/services/financeiroService';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
      }),
      upsert: async () => ({ error: null }),
    }),
    functions: {
      invoke: async () => ({ data: null, error: null }),
    },
  },
}));

describe('Administração Financeira: Contas a Pagar, Boletos e Taxas', () => {
  it('divide nota de compra/consumo em parcelas exatas em centavos e datas sequenciais', () => {
    const parcelas = gerarParcelasContaPagar({
      tipo: 'compra',
      categoria: 'Fornecedor Autopeças',
      fornecedor: 'Distribuidora DPK',
      numero_nota: '241332',
      descricao: 'Compra NF 241332',
      valorTotal: 100,
      parcelas: 3,
      primeiroVencimento: '2026-12-10',
      intervaloDias: 30,
    });

    expect(parcelas).toHaveLength(3);
    expect(parcelas[0].valor).toBe(33.34);
    expect(parcelas[1].valor).toBe(33.33);
    expect(parcelas[2].valor).toBe(33.33);
    const soma = Number((parcelas[0].valor + parcelas[1].valor + parcelas[2].valor).toFixed(2));
    expect(soma).toBe(100);
    expect(parcelas[0].data_vencimento).toBe('2026-12-10');
    expect(parcelas[1].data_vencimento).toBe('2027-01-09');
    expect(parcelas[2].parcela_numero).toBe(3);
  });

  it('calcula taxa fixa + percentual para boleto e taxas percentuais para PIX/Cartão', () => {
    const cfg = {
      ...DEFAULT_CONFIG_FINANCEIRA,
      taxa_boleto_fixa: 3.5,
      taxa_boleto_pct: 1.5,
      taxa_pix_pct: 1.0,
      taxa_credito_2_6x_pct: 6.0,
    };

    const resBoleto = calcularTaxaPagamento(100, 'boleto', cfg);
    expect(resBoleto.taxaValor).toBe(5); // R$ 3.50 + 1.5% de 100 = R$ 5.00
    expect(resBoleto.valorLiquido).toBe(95);

    const resPix = calcularTaxaPagamento(200, 'pix', cfg);
    expect(resPix.taxaValor).toBe(2);
    expect(resPix.valorLiquido).toBe(198);

    const resDinheiro = calcularTaxaPagamento(150, 'dinheiro', cfg);
    expect(resDinheiro.taxaValor).toBe(0);
    expect(resDinheiro.valorLiquido).toBe(150);

    expect(mapearFormaPagamentoParaTaxa('Cartão Crédito 3x')).toBe('credito_2_6x');
    expect(mapearFormaPagamentoParaTaxa('Pix')).toBe('pix');
    expect(mapearFormaPagamentoParaTaxa('Boleto')).toBe('boleto');
  });

  it('calcula corretamente o status efetivo (vencido x pendente x pago)', () => {
    expect(calcularStatusEfetivo('pendente', '2026-11-01', '2026-12-04')).toBe('vencido');
    expect(calcularStatusEfetivo('pendente', '2026-12-10', '2026-12-04')).toBe('pendente');
    expect(calcularStatusEfetivo('pago', '2026-11-01', '2026-12-04')).toBe('pago');
  });

  it('extrai duplicatas (<dup>) de boletos direto do XML da NF-e', () => {
    const xml = `
      <cobr>
        <dup><nDup>001</nDup><dVenc>2026-12-20</dVenc><vDup>450.50</vDup></dup>
        <dup><nDup>002</nDup><dVenc>2027-01-20</dVenc><vDup>450.50</vDup></dup>
      </cobr>
    `;
    const dups = extrairDuplicatasXmlNFe(xml);
    expect(dups).toHaveLength(2);
    expect(dups[0]).toEqual({ numero: '001', vencimento: '2026-12-20', valor: 450.5 });
    expect(dups[1]).toEqual({ numero: '002', vencimento: '2027-01-20', valor: 450.5 });
  });

  it('permite lançar parcelas já pagas ou mistas (pago x não pago)', () => {
    const todasPagas = gerarParcelasContaPagar({
      tipo: 'compra',
      categoria: 'Mercadoria / Estoque',
      fornecedor: 'DPK',
      numero_nota: '100',
      descricao: 'NF 100',
      valorTotal: 200,
      parcelas: 2,
      primeiroVencimento: '2026-12-10',
      statusInicial: 'pago',
      dataPagamento: '2026-12-05',
    });
    expect(todasPagas.every((p) => p.status === 'pago')).toBe(true);
    expect(todasPagas.every((p) => p.data_pagamento === '2026-12-05')).toBe(true);

    const mistas = gerarParcelasContaPagar({
      tipo: 'compra',
      categoria: 'Mercadoria / Estoque',
      fornecedor: 'DPK',
      numero_nota: '101',
      descricao: 'NF 101',
      valorTotal: 300,
      parcelas: 3,
      primeiroVencimento: '2027-01-10',
      parcelasPagas: [1],
      dataPagamento: '2026-12-22',
    });
    expect(mistas[0].status).toBe('pago');
    expect(mistas[0].data_pagamento).toBe('2026-12-22');
    expect(mistas[1].status).toBe('pendente');
    expect(mistas[1].data_pagamento).toBeNull();
    expect(mistas[2].status).toBe('pendente');
    expect(mistas[2].data_pagamento).toBeNull();
  });

  it('gera despesas acessórias da compra (frete/custas) ignorando valor zero', () => {
    const despesas = gerarDespesasAcessoriaCompra({
      fornecedor: 'DPK Autopeças',
      numero_nota: '332369',
      nfe_chave: '50261209253819000216550010003323691000000001',
      despesas: [
        { categoria: 'Frete de Compra', label: 'Frete de Compra', valor: 85.5, pago: true, data: '2026-12-22' },
        { categoria: 'Custas de Boleto / Taxas', label: 'Custas de Boleto / Taxas', valor: 4.9, pago: false, data: '2027-01-15' },
        { categoria: 'Seguro / Outras Despesas', label: 'Seguro / Outras Despesas', valor: 0, pago: false, data: '2026-12-22' },
      ],
    });

    expect(despesas).toHaveLength(2);
    expect(despesas[0].categoria).toBe('Frete de Compra');
    expect(despesas[0].descricao).toBe('Frete de Compra — NF 332369');
    expect(despesas[0].status).toBe('pago');
    expect(despesas[0].data_pagamento).toBe('2026-12-22');
    expect(despesas[1].categoria).toBe('Custas de Boleto / Taxas');
    expect(despesas[1].status).toBe('pendente');
    expect(despesas[1].data_pagamento).toBeNull();
    expect(despesas[1].nfe_chave).toBe('50261209253819000216550010003323691000000001');
  });

  it('filtra despesas da compra, categorias específicas e status em aberto/pago com resumo', () => {
    const hoje = '2026-12-22';
    const mercadoriaVencida = {
      ...gerarParcelasContaPagar({
        tipo: 'compra',
        categoria: 'Mercadoria / Estoque',
        fornecedor: 'Fornecedor A',
        numero_nota: '10',
        descricao: 'NF 10',
        valorTotal: 500,
        parcelas: 1,
        primeiroVencimento: '2026-12-01',
      })[0],
      status: 'pendente' as const,
    };
    const [fretePago, custasPendente] = gerarDespesasAcessoriaCompra({
      fornecedor: 'Fornecedor A',
      numero_nota: '10',
      despesas: [
        { categoria: 'Frete de Compra', label: 'Frete', valor: 100, pago: true, data: '2026-12-10' },
        { categoria: 'Custas de Boleto / Taxas', label: 'Custas', valor: 10, pago: false, data: '2026-12-30' },
      ],
    });
    const consumo = gerarParcelasContaPagar({
      tipo: 'consumo',
      categoria: 'Energia Elétrica',
      fornecedor: 'Energisa',
      descricao: 'Conta luz',
      valorTotal: 300,
      parcelas: 1,
      primeiroVencimento: '2026-12-28',
    })[0];

    const todas = [mercadoriaVencida, fretePago, custasPendente, consumo];

    const apenasDespesasCompra = filtrarContasPagar(
      todas,
      { tipo: 'todos', categoria: FILTRO_DESPESAS_COMPRA, status: 'todos', busca: '' },
      hoje,
    );
    expect(apenasDespesasCompra.map((c) => c.categoria)).toEqual([
      'Frete de Compra',
      'Custas de Boleto / Taxas',
    ]);

    const apenasFrete = filtrarContasPagar(
      todas,
      { tipo: 'todos', categoria: 'Frete de Compra', status: 'todos', busca: '' },
      hoje,
    );
    expect(apenasFrete).toHaveLength(1);
    expect(apenasFrete[0].valor).toBe(100);

    const apenasCustas = filtrarContasPagar(
      todas,
      { tipo: 'todos', categoria: 'Custas de Boleto / Taxas', status: 'todos', busca: '' },
      hoje,
    );
    expect(apenasCustas).toHaveLength(1);
    expect(apenasCustas[0].valor).toBe(10);

    const emAberto = filtrarContasPagar(
      todas,
      { tipo: 'todos', categoria: 'todas', status: 'em_aberto', busca: '' },
      hoje,
    );
    expect(emAberto).toHaveLength(3);
    expect(emAberto.some((c) => c.status === 'pago')).toBe(false);
    expect(emAberto.some((c) => c.status === 'vencido')).toBe(true);

    const pagos = filtrarContasPagar(
      todas,
      { tipo: 'todos', categoria: 'todas', status: 'pago', busca: '' },
      hoje,
    );
    expect(pagos).toHaveLength(1);
    expect(pagos[0].categoria).toBe('Frete de Compra');

    const resumo = resumirContasPagar(todas, hoje);
    expect(resumo).toEqual({
      total: 910,
      pago: 100,
      emAberto: 810,
      vencidoValor: 500,
      vencidoQtd: 1,
      qtdTotal: 4,
      qtdPago: 1,
      qtdEmAberto: 3,
    });
  });
});

import { describe, it, expect, vi } from 'vitest';
import {
  DEFAULT_CONFIG_FINANCEIRA,
  calcularStatusEfetivo,
  calcularTaxaPagamento,
  extrairDuplicatasXmlNFe,
  gerarParcelasContaPagar,
  mapearFormaPagamentoParaTaxa,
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
});

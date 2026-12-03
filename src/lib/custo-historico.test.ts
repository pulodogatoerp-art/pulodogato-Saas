import { describe, it, expect, vi } from 'vitest';
import {
  MAX_HISTORICO_CUSTOS,
  adicionarAoHistoricoCustos,
  converterLotesParaHistorico,
  type CustoHistoricoItem,
} from '@/services/custoHistoricoService';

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
  },
}));

describe('Histórico dos Últimos 5 Custos + Frete', () => {
  it('calcula custo_total = preco_custo + frete_custo e limita em 5 registros (mais novo primeiro)', () => {
    let lista: CustoHistoricoItem[] = [];

    for (let i = 1; i <= 6; i++) {
      lista = adicionarAoHistoricoCustos(lista, {
        preco_custo: i * 10,
        frete_custo: i * 2,
        custo_total: 0,
        fornecedor: `Fornecedor ${i}`,
        quantidade: 5,
        data: `2026-12-0${i}T10:00:00Z`,
      });
    }

    expect(lista).toHaveLength(MAX_HISTORICO_CUSTOS);
    expect(lista[0].preco_custo).toBe(60);
    expect(lista[0].frete_custo).toBe(12);
    expect(lista[0].custo_total).toBe(72);
    expect(lista[4].preco_custo).toBe(20);
    expect(lista.some((item) => item.preco_custo === 10)).toBe(false);
  });

  it('evita duplicar custo idêntico quando quantidade=0 e registra se o frete ou custo mudar', () => {
    const inicial: CustoHistoricoItem[] = [
      {
        preco_custo: 50,
        frete_custo: 10,
        custo_total: 60,
        fornecedor: 'DPK',
        quantidade: 2,
        data: '2026-12-01T10:00:00Z',
      },
    ];

    const semMudanca = adicionarAoHistoricoCustos(inicial, {
      preco_custo: 50,
      frete_custo: 10,
      custo_total: 60,
      fornecedor: ' dpk ',
      quantidade: 0,
      data: '2026-12-02T10:00:00Z',
    });
    expect(semMudanca).toHaveLength(1);

    const comNovoFrete = adicionarAoHistoricoCustos(semMudanca, {
      preco_custo: 50,
      frete_custo: 15,
      custo_total: 65,
      fornecedor: 'DPK',
      quantidade: 0,
      data: '2026-12-03T10:00:00Z',
    });
    expect(comNovoFrete).toHaveLength(2);
    expect(comNovoFrete[0].frete_custo).toBe(15);
    expect(comNovoFrete[0].custo_total).toBe(65);
  });

  it('converte lotes existentes em ordem decrescente e mantém no máximo 5', () => {
    const lotes = [
      { fornecedor: 'A', preco_custo: 10, quantidade: 1, data_entrada: '2026-01-01' },
      { fornecedor: 'F', preco_custo: 60, quantidade: 6, data_entrada: '2026-06-01' },
      { fornecedor: 'B', preco_custo: 20, quantidade: 2, data_entrada: '2026-02-01' },
      { fornecedor: 'C', preco_custo: 30, quantidade: 3, data_entrada: '2026-03-01' },
      { fornecedor: 'D', preco_custo: 40, quantidade: 4, data_entrada: '2026-04-01' },
      { fornecedor: 'E', preco_custo: 50, quantidade: 5, data_entrada: '2026-05-01' },
    ];

    const hist = converterLotesParaHistorico(lotes);
    expect(hist).toHaveLength(5);
    expect(hist[0].fornecedor).toBe('F');
    expect(hist[4].fornecedor).toBe('B');
  });
});

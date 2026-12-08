import { describe, expect, it } from 'vitest';
import {
  calcularResumoOrcamento,
  calcularValoresItem,
  recuperarDescontoItemSalvo,
} from './desconto-item';

describe('desconto-item (desconto individual por peça)', () => {
  it('calcula desconto percentual e valor líquido por item corretamente', () => {
    const calc = calcularValoresItem({
      quantidade: 2,
      preco_unitario: 120,
      descontoTipo: 'percent',
      descontoValor: 10,
    });

    expect(calc.bruto).toBe(240);
    expect(calc.descontoReais).toBe(24);
    expect(calc.descontoPct).toBe(10);
    expect(calc.subtotalLiquido).toBe(216);
    expect(calc.precoUnitarioLiquido).toBe(108);
  });

  it('calcula desconto em R$ e aplica clamp para não ultrapassar 100% ou ficar negativo', () => {
    const descReais = calcularValoresItem({
      quantidade: 3,
      preco_unitario: 50,
      descontoTipo: 'valor',
      descontoValor: 30,
    });
    expect(descReais.bruto).toBe(150);
    expect(descReais.descontoReais).toBe(30);
    expect(descReais.descontoPct).toBe(20);
    expect(descReais.subtotalLiquido).toBe(120);
    expect(descReais.precoUnitarioLiquido).toBe(40);

    const acimaBruto = calcularValoresItem({
      quantidade: 1,
      preco_unitario: 80,
      descontoTipo: 'valor',
      descontoValor: 500,
    });
    expect(acimaBruto.descontoReais).toBe(80);
    expect(acimaBruto.subtotalLiquido).toBe(0);

    const acimaCemPct = calcularValoresItem({
      quantidade: 2,
      preco_unitario: 45,
      descontoTipo: 'percent',
      descontoValor: 150,
    });
    expect(acimaCemPct.descontoReais).toBe(90);
    expect(acimaCemPct.subtotalLiquido).toBe(0);

    const negativo = calcularValoresItem({
      quantidade: 2,
      preco_unitario: 45,
      descontoTipo: 'valor',
      descontoValor: -20,
    });
    expect(negativo.descontoReais).toBe(0);
    expect(negativo.subtotalLiquido).toBe(90);
  });

  it('recupera desconto salvo a partir de quantidade, preco_unitario e subtotal', () => {
    const recuperado = recuperarDescontoItemSalvo({
      quantidade: 2,
      preco_unitario: 100,
      subtotal: 170,
    });
    expect(recuperado).toEqual({
      bruto: 200,
      descontoReais: 30,
      descontoPct: 15,
    });

    const semDesconto = recuperarDescontoItemSalvo({
      quantidade: 3,
      preco_unitario: 33.33,
      subtotal: 99.99,
    });
    expect(semDesconto.descontoReais).toBe(0);
  });

  it('combina descontos individuais das peças com desconto geral e frete no resumo', () => {
    const resumo = calcularResumoOrcamento(
      [
        { quantidade: 2, preco_unitario: 100, descontoTipo: 'percent', descontoValor: 10 }, // 200 - 20 = 180
        { quantidade: 1, preco_unitario: 80, descontoTipo: 'valor', descontoValor: 15 }, // 80 - 15 = 65
        { quantidade: 1, preco_unitario: 55 }, // 55
      ],
      20, // desconto geral sobre o subtotal líquido (300)
      25, // frete
    );

    expect(resumo.subtotalBruto).toBe(335);
    expect(resumo.totalDescontoItens).toBe(35);
    expect(resumo.subtotalLiquido).toBe(300);
    expect(resumo.descontoGeralEfetivo).toBe(20);
    expect(resumo.descontoGeralPct).toBe(6.67);
    expect(resumo.totalDescontos).toBe(55);
    expect(resumo.total).toBe(305);
  });
});

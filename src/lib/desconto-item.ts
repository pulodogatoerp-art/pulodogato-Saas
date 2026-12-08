export type TipoDescontoItem = 'percent' | 'valor';

export interface ItemComDesconto {
  quantidade: number;
  preco_unitario: number;
  descontoTipo?: TipoDescontoItem;
  descontoValor?: number;
}

export interface ValoresItemCalculado {
  bruto: number;
  descontoReais: number;
  descontoPct: number;
  subtotalLiquido: number;
  precoUnitarioLiquido: number;
}

export interface ResumoOrcamentoCalculado {
  subtotalBruto: number;
  totalDescontoItens: number;
  subtotalLiquido: number;
  descontoGeralEfetivo: number;
  descontoGeralPct: number;
  totalDescontos: number;
  total: number;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function round4(n: number): number {
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

export function calcularValoresItem(item: ItemComDesconto): ValoresItemCalculado {
  const qty = Math.max(0, Number(item.quantidade) || 0);
  const unit = Math.max(0, Number(item.preco_unitario) || 0);
  const bruto = round2(qty * unit);

  if (bruto <= 0 || qty <= 0) {
    return {
      bruto: 0,
      descontoReais: 0,
      descontoPct: 0,
      subtotalLiquido: 0,
      precoUnitarioLiquido: 0,
    };
  }

  const rawValor = Number(item.descontoValor) || 0;
  const valorSeguro = Number.isFinite(rawValor) && rawValor > 0 ? rawValor : 0;
  const tipo: TipoDescontoItem = item.descontoTipo === 'valor' ? 'valor' : 'percent';

  const descontoReais =
    tipo === 'percent'
      ? round2((bruto * Math.min(100, valorSeguro)) / 100)
      : round2(Math.min(bruto, valorSeguro));

  const subtotalLiquido = round2(Math.max(0, bruto - descontoReais));
  const descontoPct = round2((descontoReais / bruto) * 100);
  const precoUnitarioLiquido = round4(subtotalLiquido / qty);

  return {
    bruto,
    descontoReais,
    descontoPct,
    subtotalLiquido,
    precoUnitarioLiquido,
  };
}

export function recuperarDescontoItemSalvo(params: {
  quantidade: number;
  preco_unitario: number;
  subtotal: number;
}): { bruto: number; descontoReais: number; descontoPct: number } {
  const qty = Math.max(0, Number(params.quantidade) || 0);
  const unit = Math.max(0, Number(params.preco_unitario) || 0);
  const bruto = round2(qty * unit);
  const subtotalSalvo = Math.max(0, Number(params.subtotal) || 0);

  if (bruto <= 0) {
    return { bruto: 0, descontoReais: 0, descontoPct: 0 };
  }

  const descontoReais = round2(Math.min(bruto, Math.max(0, bruto - subtotalSalvo)));
  // Ignora ruído de centavo menor que R$ 0,01
  const descontoEfetivo = descontoReais >= 0.01 ? descontoReais : 0;
  const descontoPct = descontoEfetivo > 0 ? round2((descontoEfetivo / bruto) * 100) : 0;

  return {
    bruto,
    descontoReais: descontoEfetivo,
    descontoPct,
  };
}

export function calcularResumoOrcamento(
  itens: readonly ItemComDesconto[],
  descontoGeral: number,
  freteValor: number,
): ResumoOrcamentoCalculado {
  let subtotalBruto = 0;
  let totalDescontoItens = 0;
  let subtotalLiquido = 0;

  for (const it of itens) {
    const calc = calcularValoresItem(it);
    subtotalBruto += calc.bruto;
    totalDescontoItens += calc.descontoReais;
    subtotalLiquido += calc.subtotalLiquido;
  }

  subtotalBruto = round2(subtotalBruto);
  totalDescontoItens = round2(totalDescontoItens);
  subtotalLiquido = round2(subtotalLiquido);

  const descRaw = Number(descontoGeral) || 0;
  const descontoGeralEfetivo = round2(
    Math.min(Math.max(0, Number.isFinite(descRaw) ? descRaw : 0), subtotalLiquido),
  );
  const descontoGeralPct =
    subtotalLiquido > 0 ? round2((descontoGeralEfetivo / subtotalLiquido) * 100) : 0;
  const frete = Math.max(0, Number(freteValor) || 0);
  const totalDescontos = round2(totalDescontoItens + descontoGeralEfetivo);
  const total = round2(Math.max(0, subtotalLiquido - descontoGeralEfetivo + frete));

  return {
    subtotalBruto,
    totalDescontoItens,
    subtotalLiquido,
    descontoGeralEfetivo,
    descontoGeralPct,
    totalDescontos,
    total,
  };
}

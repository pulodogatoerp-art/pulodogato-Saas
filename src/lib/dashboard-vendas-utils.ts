import {
  addDaysIsoDate,
  calcularStatusEfetivo,
  todayIsoDate,
  type ContaPagarBoleto,
} from '@/services/financeiroService';

export interface VendaResumoItem {
  id: string;
  numero: string;
  cliente_nome: string;
  total: number;
  forma_pagamento: string;
  created_at: string;
  tipo_documento_fiscal?: string;
  nfe_chave?: string;
  nfe_numero?: string;
  nfe_status?: string;
}

export interface NfeRecordRef {
  status?: string;
  tipo?: string;
  numero?: number | string;
  chaveAcesso?: string;
}

export type PeriodoFiltroVendas = 'hoje' | '7d' | 'mes' | 'todos';
export type StatusFiscalFiltroVendas = 'todos' | 'emitidas' | 'sem_nota' | 'canceladas';
export type FiltroEstoque = 'todos' | 'com_estoque' | 'sem_estoque';

export function matchesFiltroEstoque(
  estoqueTotal: number | null | undefined,
  filtro: FiltroEstoque,
): boolean {
  if (filtro === 'todos') return true;
  const qtd = Number(estoqueTotal ?? 0);
  return filtro === 'com_estoque' ? qtd > 0 : qtd <= 0;
}
export type CategoriaFormaPagamento =
  | 'pix'
  | 'debito'
  | 'link'
  | 'boleto'
  | 'dinheiro'
  | 'credito'
  | 'outros';

export const FORMAS_PAGAMENTO_DESTAQUE: CategoriaFormaPagamento[] = [
  'pix',
  'debito',
  'link',
  'boleto',
  'dinheiro',
];

export const LABELS_FORMA_PAGAMENTO: Record<CategoriaFormaPagamento, string> = {
  pix: 'Pix',
  debito: 'Débito',
  link: 'Link',
  boleto: 'Boleto',
  dinheiro: 'Dinheiro',
  credito: 'Crédito',
  outros: 'Outros',
};

export interface ResumoFormaPagamentoItem {
  key: CategoriaFormaPagamento;
  label: string;
  total: number;
  qtd: number;
  percentual: number;
}

export interface FiltrosVendas {
  busca: string;
  periodo: PeriodoFiltroVendas;
  statusFiscal: StatusFiscalFiltroVendas;
  formaPagamento?: 'todas' | CategoriaFormaPagamento;
}

export function classificarFormaPagamento(forma?: string | null): CategoriaFormaPagamento {
  const s = normalizeText(forma);
  if (s.includes('link')) return 'link';
  if (s.includes('pix')) return 'pix';
  if (s.includes('debito')) return 'debito';
  if (s.includes('boleto')) return 'boleto';
  if (s.includes('dinheiro')) return 'dinheiro';
  if (s.includes('credito')) return 'credito';
  return 'outros';
}

export function resumirFaturamentoPorFormaPagamento(
  vendas: VendaResumoItem[],
): ResumoFormaPagamentoItem[] {
  const mapa = new Map<CategoriaFormaPagamento, { total: number; qtd: number }>();
  for (const key of ['pix', 'debito', 'link', 'boleto', 'dinheiro', 'credito', 'outros'] as const) {
    mapa.set(key, { total: 0, qtd: 0 });
  }

  let somaGeral = 0;
  for (const v of vendas) {
    const val = Number(v.total || 0);
    const cat = classificarFormaPagamento(v.forma_pagamento);
    const cur = mapa.get(cat)!;
    cur.total += val;
    cur.qtd += 1;
    somaGeral += val;
  }

  const keys: CategoriaFormaPagamento[] = [...FORMAS_PAGAMENTO_DESTAQUE];
  if ((mapa.get('credito')?.qtd ?? 0) > 0) keys.push('credito');
  if ((mapa.get('outros')?.qtd ?? 0) > 0) keys.push('outros');

  return keys.map((key) => {
    const cur = mapa.get(key)!;
    const total = Math.round(cur.total * 100) / 100;
    const percentual = somaGeral > 0 ? Math.round((total / somaGeral) * 1000) / 10 : 0;
    return {
      key,
      label: LABELS_FORMA_PAGAMENTO[key],
      total,
      qtd: cur.qtd,
      percentual,
    };
  });
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toLocalMonthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function normalizeText(value: string | number | undefined | null): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function resumirVendasDashboard(
  vendas: VendaResumoItem[],
  agora = new Date(),
  getRecordFn?: (vendaId: string) => NfeRecordRef | null | undefined,
): {
  vendasHojeQtd: number;
  vendasHojeTotal: number;
  vendasMesQtd: number;
  vendasMesTotal: number;
  nfceAutorizadasMes: number;
  nfeAutorizadasMes: number;
  totalNotasAutorizadasMes: number;
} {
  const hojeKey = toLocalDateKey(agora);
  const mesKey = toLocalMonthKey(agora);

  let vendasHojeQtd = 0;
  let vendasHojeTotal = 0;
  let vendasMesQtd = 0;
  let vendasMesTotal = 0;
  let nfceAutorizadasMes = 0;
  let nfeAutorizadasMes = 0;

  for (const v of vendas) {
    const dt = new Date(v.created_at);
    if (Number.isNaN(dt.getTime())) continue;

    const val = Number(v.total || 0);
    const vDateKey = toLocalDateKey(dt);
    const vMonthKey = toLocalMonthKey(dt);

    if (vDateKey === hojeKey) {
      vendasHojeQtd += 1;
      vendasHojeTotal += val;
    }

    if (vMonthKey === mesKey) {
      vendasMesQtd += 1;
      vendasMesTotal += val;

      const rec = getRecordFn?.(v.id);
      const status = rec?.status || v.nfe_status;
      if (status === 'autorizada') {
        const tipo = rec?.tipo || v.tipo_documento_fiscal;
        if (tipo === 'nfce') nfceAutorizadasMes += 1;
        else if (tipo === 'nfe') nfeAutorizadasMes += 1;
      }
    }
  }

  return {
    vendasHojeQtd,
    vendasHojeTotal: Math.round(vendasHojeTotal * 100) / 100,
    vendasMesQtd,
    vendasMesTotal: Math.round(vendasMesTotal * 100) / 100,
    nfceAutorizadasMes,
    nfeAutorizadasMes,
    totalNotasAutorizadasMes: nfceAutorizadasMes + nfeAutorizadasMes,
  };
}

export function contarContasVencendo(
  contas: ContaPagarBoleto[],
  dias = 7,
  hojeIso = todayIsoDate(),
): {
  qtd: number;
  valor: number;
} {
  const limiteIso = addDaysIsoDate(hojeIso, dias);
  let qtd = 0;
  let valor = 0;

  for (const c of contas) {
    const status = calcularStatusEfetivo(c.status, c.data_vencimento, hojeIso);
    if (status !== 'pendente') continue;
    const venc = (c.data_vencimento || '').slice(0, 10);
    if (venc >= hojeIso && venc <= limiteIso) {
      qtd += 1;
      valor += Number(c.valor || 0);
    }
  }

  return {
    qtd,
    valor: Math.round(valor * 100) / 100,
  };
}

export function filtrarVendasLista<T extends VendaResumoItem>(
  vendas: T[],
  filtros: FiltrosVendas,
  getRecordFn?: (vendaId: string) => NfeRecordRef | null | undefined,
  agora = new Date(),
): {
  lista: T[];
  totalValor: number;
  qtd: number;
} {
  const buscaNorm = normalizeText(filtros.busca);
  const hojeInicio = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).getTime();
  const seteDiasInicio = hojeInicio - 6 * 24 * 60 * 60 * 1000;
  const mesKey = toLocalMonthKey(agora);
  const hojeKey = toLocalDateKey(agora);

  const lista = vendas.filter((v) => {
    const rec = getRecordFn?.(v.id);
    const isCancelada = rec?.status === 'cancelada' || v.nfe_status === 'cancelada';
    const isEmitida = !isCancelada && (rec?.status === 'autorizada' || v.nfe_status === 'autorizada');

    if (filtros.statusFiscal === 'emitidas' && !isEmitida) return false;
    if (filtros.statusFiscal === 'canceladas' && !isCancelada) return false;
    if (filtros.statusFiscal === 'sem_nota' && (isEmitida || isCancelada)) return false;

    if (filtros.formaPagamento && filtros.formaPagamento !== 'todas') {
      if (classificarFormaPagamento(v.forma_pagamento) !== filtros.formaPagamento) return false;
    }

    if (filtros.periodo !== 'todos') {
      const dt = new Date(v.created_at);
      if (Number.isNaN(dt.getTime())) return false;
      if (filtros.periodo === 'hoje' && toLocalDateKey(dt) !== hojeKey) return false;
      if (filtros.periodo === '7d' && dt.getTime() < seteDiasInicio) return false;
      if (filtros.periodo === 'mes' && toLocalMonthKey(dt) !== mesKey) return false;
    }

    if (buscaNorm) {
      const alvo = normalizeText(
        [
          v.numero,
          v.cliente_nome,
          v.forma_pagamento,
          v.nfe_numero,
          v.nfe_chave,
          rec?.numero,
          rec?.chaveAcesso,
        ].join(' '),
      );
      if (!alvo.includes(buscaNorm)) return false;
    }

    return true;
  });

  const totalValor = lista.reduce((acc, v) => acc + Number(v.total || 0), 0);
  return {
    lista,
    totalValor: Math.round(totalValor * 100) / 100,
    qtd: lista.length,
  };
}

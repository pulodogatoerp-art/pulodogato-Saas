import { supabase } from '@/integrations/supabase/client';

export const MAX_HISTORICO_CUSTOS = 5;
const STORAGE_PREFIX = 'pulodogato_custos_v1:';
const CONFIG_KEY_PREFIX = 'produto_custos:';

export interface CustoHistoricoItem {
  preco_custo: number;
  frete_custo: number;
  custo_total: number;
  fornecedor: string;
  quantidade: number;
  data: string;
}

export interface LoteParaHistorico {
  fornecedor?: string;
  preco_custo?: number;
  quantidade?: number;
  data_entrada?: string;
  created_at?: string;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function sanitizeItem(item: Partial<CustoHistoricoItem>): CustoHistoricoItem {
  const preco = Math.max(0, round2(Number(item.preco_custo) || 0));
  const frete = Math.max(0, round2(Number(item.frete_custo) || 0));
  const totalCalculado = round2(preco + frete);
  const total = item.custo_total && Number(item.custo_total) > 0 ? round2(Number(item.custo_total)) : totalCalculado;

  return {
    preco_custo: preco,
    frete_custo: frete,
    custo_total: total,
    fornecedor: (item.fornecedor || '—').trim() || '—',
    quantidade: Math.max(0, Math.round(Number(item.quantidade) || 0)),
    data: item.data || new Date().toISOString(),
  };
}

export function adicionarAoHistoricoCustos(
  atual: CustoHistoricoItem[],
  novo: CustoHistoricoItem,
): CustoHistoricoItem[] {
  const item = sanitizeItem(novo);
  if (item.preco_custo <= 0 && item.frete_custo <= 0) {
    return atual.slice(0, MAX_HISTORICO_CUSTOS);
  }

  const ultimo = atual[0];
  if (
    ultimo &&
    round2(ultimo.preco_custo) === item.preco_custo &&
    round2(ultimo.frete_custo) === item.frete_custo &&
    (ultimo.fornecedor || '—').trim().toLowerCase() === item.fornecedor.toLowerCase() &&
    item.quantidade === 0
  ) {
    return atual.slice(0, MAX_HISTORICO_CUSTOS);
  }

  return [item, ...atual].slice(0, MAX_HISTORICO_CUSTOS);
}

export function converterLotesParaHistorico(lotes?: LoteParaHistorico[]): CustoHistoricoItem[] {
  if (!lotes || lotes.length === 0) return [];

  return [...lotes]
    .filter((l) => Number(l.preco_custo || 0) > 0)
    .sort((a, b) => {
      const da = new Date(a.created_at || a.data_entrada || 0).getTime();
      const db = new Date(b.created_at || b.data_entrada || 0).getTime();
      return db - da;
    })
    .slice(0, MAX_HISTORICO_CUSTOS)
    .map((l) => {
      const preco = round2(Number(l.preco_custo || 0));
      return {
        preco_custo: preco,
        frete_custo: 0,
        custo_total: preco,
        fornecedor: (l.fornecedor || '—').trim() || '—',
        quantidade: Math.max(0, Math.round(Number(l.quantidade || 0))),
        data: l.created_at || l.data_entrada || new Date().toISOString(),
      };
    });
}

function readLocalMirror(produtoId: string): CustoHistoricoItem[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${produtoId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((x) => sanitizeItem(x)).slice(0, MAX_HISTORICO_CUSTOS);
  } catch {
    return [];
  }
}

function writeLocalMirror(produtoId: string, lista: CustoHistoricoItem[]): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${produtoId}`, JSON.stringify(lista.slice(0, MAX_HISTORICO_CUSTOS)));
  } catch {
    // ignore storage quota errors
  }
}

export async function carregarHistoricoCustos(
  produtoId: string,
  lotesFallback?: LoteParaHistorico[],
): Promise<CustoHistoricoItem[]> {
  if (!produtoId) return [];

  const configKey = `${CONFIG_KEY_PREFIX}${produtoId}`;

  try {
    const { data, error } = await (supabase as any)
      .from('configuracoes')
      .select('valor')
      .eq('chave', configKey)
      .maybeSingle();

    if (!error && data?.valor) {
      const parsed = JSON.parse(data.valor);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const clean = parsed.map((x) => sanitizeItem(x)).slice(0, MAX_HISTORICO_CUSTOS);
        writeLocalMirror(produtoId, clean);
        return clean;
      }
    }
  } catch {
    // segue para localStorage e lotes
  }

  const local = readLocalMirror(produtoId);
  if (local.length > 0) return local;

  if (lotesFallback && lotesFallback.length > 0) {
    const fromLotes = converterLotesParaHistorico(lotesFallback);
    if (fromLotes.length > 0) writeLocalMirror(produtoId, fromLotes);
    return fromLotes;
  }

  try {
    const { data: lotesDb } = await (supabase as any)
      .from('lotes')
      .select('fornecedor, preco_custo, quantidade, data_entrada, created_at')
      .eq('produto_id', produtoId)
      .order('created_at', { ascending: false })
      .limit(MAX_HISTORICO_CUSTOS);

    const fromDb = converterLotesParaHistorico(lotesDb);
    if (fromDb.length > 0) writeLocalMirror(produtoId, fromDb);
    return fromDb;
  } catch {
    return [];
  }
}

export async function registrarCustoProduto(
  produtoId: string,
  novo: {
    preco_custo: number;
    frete_custo: number;
    fornecedor: string;
    quantidade: number;
    data?: string;
  },
): Promise<CustoHistoricoItem[]> {
  if (!produtoId) return [];

  const atual = await carregarHistoricoCustos(produtoId);
  const novoItem: CustoHistoricoItem = {
    preco_custo: round2(novo.preco_custo),
    frete_custo: round2(novo.frete_custo),
    custo_total: round2(novo.preco_custo + novo.frete_custo),
    fornecedor: (novo.fornecedor || '—').trim() || '—',
    quantidade: Math.max(0, Math.round(Number(novo.quantidade) || 0)),
    data: novo.data || new Date().toISOString(),
  };

  const atualizado = adicionarAoHistoricoCustos(atual, novoItem);
  writeLocalMirror(produtoId, atualizado);

  try {
    await (supabase as any).from('configuracoes').upsert(
      {
        chave: `${CONFIG_KEY_PREFIX}${produtoId}`,
        valor: JSON.stringify(atualizado),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'chave' },
    );
  } catch {
    // espelho em localStorage garante preservação local caso rede falhe
  }

  return atualizado;
}

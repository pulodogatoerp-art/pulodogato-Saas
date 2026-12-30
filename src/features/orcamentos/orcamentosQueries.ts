import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  buildVehicleSearchTokenGroups,
  hasActiveVehicleFilter,
  matchesVehicleFilter,
  type VehicleFilterState,
} from '@/lib/vehicle-catalog';
import { type TipoDescontoItem } from '@/lib/desconto-item';
import { type FiltroEstoque } from '@/lib/dashboard-vendas-utils';

export interface ClienteDB {
  id: string; nome: string; telefone: string; email: string; cpf_cnpj: string; endereco: string;
  cep?: string; rua?: string; numero?: string; bairro?: string; cidade?: string; uf?: string;
}
export interface ProdutoDB {
  id: string; codigo: string; codigo_fabrica: string; codigo_interno: string;
  nome: string; marca: string; aplicacao: string; categoria: string; tipo_veiculo: string;
  preco_venda: number; estoque_total: number;
}
export interface ItemLocal {
  produto: ProdutoDB;
  quantidade: number;
  preco_unitario: number;
  descontoTipo?: TipoDescontoItem;
  descontoValor?: number;
}
export interface OrcamentoDB {
  id: string; numero: string; cliente_id: string | null; cliente_nome: string; cliente_telefone: string;
  cliente_cpf_cnpj: string; status: string; subtotal: number; desconto: number; total: number;
  observacoes: string; created_by: string | null; created_at: string; updated_at: string;
  frete_transportadora: string; frete_valor: number;
  simulacoes_custo?: any;
}
export interface ItemOrcamentoDB {
  id: string; orcamento_id: string; produto_id: string | null; produto_nome: string;
  produto_codigo: string; produto_codigo_fabrica: string; produto_codigo_interno: string;
  produto_marca: string; quantidade: number; preco_unitario: number; subtotal: number;
}

export function useClientes(search: string) {
  return useQuery({
    queryKey: ['clientes', search],
    queryFn: async () => {
      let q = (supabase as any).from('clientes').select('id, nome, telefone, email, cpf_cnpj, endereco, cep, rua, numero, bairro, cidade, uf');
      if (search) q = q.or(`nome.ilike.%${search}%,cpf_cnpj.ilike.%${search}%`);
      const { data, error } = await q.limit(8);
      if (error) throw error;
      return (data ?? []) as ClienteDB[];
    },
    enabled: search.length > 0,
  });
}

export function useProdutos(
  search: string,
  vehicleFilter: VehicleFilterState,
  filtroEstoque: FiltroEstoque = 'todos',
) {
  const vehicleActive = hasActiveVehicleFilter(vehicleFilter);
  return useQuery({
    queryKey: ['produtos-search', search, vehicleFilter, filtroEstoque],
    queryFn: async () => {
      const searchTokens = search
        .replace(/[,()]/g, ' ')
        .split(/\s+/)
        .map(t => t.trim())
        .filter(t => t.length > 0);
      const vehicleTokenGroups = buildVehicleSearchTokenGroups(vehicleFilter);
      const tokenGroups = [
        ...searchTokens.map(t => [t]),
        ...vehicleTokenGroups,
      ].slice(0, 5);
      const searchableCols = [
        'nome',
        'codigo',
        'codigo_fabrica',
        'codigo_interno',
        'aplicacao',
        'marca',
        'categoria',
        'tipo_veiculo',
      ];

      let q = supabase
        .from('produtos')
        .select('id, codigo, codigo_fabrica, codigo_interno, nome, marca, aplicacao, categoria, tipo_veiculo, preco_venda, estoque_total');
      if (filtroEstoque === 'com_estoque') q = q.gt('estoque_total', 0);
      else if (filtroEstoque === 'sem_estoque') q = q.lte('estoque_total', 0);
      for (const group of tokenGroups) {
        const clauses: string[] = [];
        for (const raw of group) {
          const esc = raw.replace(/[%,()]/g, ' ').trim();
          if (!esc) continue;
          for (const col of searchableCols) {
            clauses.push(`${col}.ilike.%${esc}%`);
          }
        }
        if (clauses.length > 0) {
          q = q.or(clauses.join(','));
        }
      }
      const { data, error } = await q.limit(vehicleActive ? 100 : 8);
      if (error) throw error;
      const list = (data ?? []) as ProdutoDB[];
      return vehicleActive ? list.filter(p => matchesVehicleFilter(p, vehicleFilter)).slice(0, 12) : list;
    },
    enabled: search.length > 1 || vehicleActive,
  });
}

export function useOrcamentos() {
  return useQuery({
    queryKey: ['orcamentos'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orcamentos')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []).map((row: any) => {
        let meta: any = {};
        if (row.observacoes && typeof row.observacoes === 'string') {
          try {
            if (row.observacoes.trim().startsWith('{')) {
              meta = JSON.parse(row.observacoes);
            }
          } catch { }
        }
        return {
          ...row,
          cliente_cpf_cnpj: row.cliente_cpf_cnpj || meta.cliente_cpf_cnpj || '',
          cliente_telefone: row.cliente_telefone || meta.cliente_telefone || '',
          simulacoes_custo: row.simulacoes_custo || meta.simulacoes_custo || [],
          observacoes: meta.__meta ? (meta.user_obs || '') : (row.observacoes || ''),
        } as OrcamentoDB;
      });
    },
  });
}

export function useItensOrcamento(orcamentoId: string | null) {
  return useQuery({
    queryKey: ['itens_orcamento', orcamentoId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('itens_orcamento')
        .select('*')
        .eq('orcamento_id', orcamentoId!);
      if (error) throw error;
      return (data ?? []) as ItemOrcamentoDB[];
    },
    enabled: !!orcamentoId,
  });
}

export function useEmpresa() {
  return useQuery({
    queryKey: ['configuracoes-empresa'],
    queryFn: async () => {
      const { data } = await supabase.from('configuracoes').select('chave, valor');
      const map: Record<string, string> = {};
      (data ?? []).forEach((r: any) => { map[r.chave] = r.valor; });
      return map;
    },
  });
}

export function useLucroOrcamento(itens: ItemOrcamentoDB[] | undefined, enabled: boolean) {
  const ids = (itens ?? [])
    .map(i => i.produto_id)
    .filter((v): v is string => !!v);
  return useLucroPorIds(ids, enabled);
}

export function useLucroPorIds(ids: string[], enabled: boolean) {
  const key = ids.slice().sort().join(',');
  return useQuery({
    queryKey: ['lucro-orcamento', key],
    enabled: enabled && ids.length > 0,
    queryFn: async () => {
      const [prodRes, lotesRes] = await Promise.all([
        supabase
          .from('produtos')
          .select('id, icms_percentual, pis_percentual, cofins_percentual, ipi_percentual')
          .in('id', ids),
        supabase
          .from('lotes')
          .select('produto_id, preco_custo, created_at')
          .in('produto_id', ids)
          .order('created_at', { ascending: false }),
      ]);
      const custoPorProduto: Record<string, number> = {};
      (lotesRes.data ?? []).forEach((l: any) => {
        if (custoPorProduto[l.produto_id] === undefined) {
          custoPorProduto[l.produto_id] = Number(l.preco_custo) || 0;
        }
      });
      const impostosPorProduto: Record<string, number> = {};
      (prodRes.data ?? []).forEach((p: any) => {
        impostosPorProduto[p.id] =
          (Number(p.icms_percentual) || 0) +
          (Number(p.pis_percentual) || 0) +
          (Number(p.cofins_percentual) || 0) +
          (Number(p.ipi_percentual) || 0);
      });
      return { custoPorProduto, impostosPorProduto };
    },
  });
}

export const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const fmtDate = (d: string) => new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const statusLabel: Record<string, { label: string; cls: string }> = {
  pendente: { label: 'Pendente', cls: 'bg-amber-500/15 text-amber-600' },
  aprovado: { label: 'Aprovado', cls: 'bg-emerald-500/15 text-emerald-600' },
  cancelado: { label: 'Cancelado', cls: 'bg-red-500/15 text-red-600' },
  finalizado: { label: 'Finalizado', cls: 'bg-primary/15 text-primary' },
};

export async function gerarProximoNumeroSequencial(
  tabela: 'orcamentos' | 'vendas',
  prefixo: 'ORC' | 'VDA',
): Promise<string> {
  const ano = new Date().getFullYear();
  const basePrefix = `${prefixo}-${ano}-`;
  const { data } = await (supabase as any)
    .from(tabela)
    .select('numero')
    .like('numero', `${basePrefix}%`)
    .order('numero', { ascending: false })
    .limit(1);

  const ultimoNumero = String(data?.[0]?.numero || '');
  const seqAtual = parseInt(ultimoNumero.slice(basePrefix.length), 10) || 0;
  return `${basePrefix}${String(seqAtual + 1).padStart(4, '0')}`;
}

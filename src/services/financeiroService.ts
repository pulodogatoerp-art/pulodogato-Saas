import { supabase } from '@/integrations/supabase/client';

export type TipoNotaFinanceira = 'compra' | 'consumo';
export type StatusBoleto = 'pendente' | 'pago' | 'vencido' | 'cancelado';
export type GatewayPagamento = 'mercadopago' | 'asaas' | 'inter' | 'pagbank' | 'sicredi' | 'manual';
export type FormaTaxaPagamento =
  | 'boleto'
  | 'pix'
  | 'debito'
  | 'credito_1x'
  | 'credito_2_6x'
  | 'credito_7_12x'
  | 'dinheiro';

export interface ContaPagarBoleto {
  id: string;
  tipo: TipoNotaFinanceira;
  categoria: string;
  fornecedor: string;
  numero_nota: string;
  nfe_chave?: string;
  descricao: string;
  parcela_numero: number;
  parcela_total: number;
  valor: number;
  data_vencimento: string;
  data_pagamento: string | null;
  status: StatusBoleto;
  linha_digitavel: string;
  observacao?: string;
  created_at: string;
}

export interface BoletoCliente {
  id: string;
  cliente_id?: string | null;
  cliente_nome: string;
  cliente_documento: string;
  cliente_email?: string;
  cliente_telefone?: string;
  referencia: string;
  descricao: string;
  valor_bruto: number;
  taxa_valor: number;
  valor_liquido: number;
  data_emissao: string;
  data_vencimento: string;
  data_pagamento: string | null;
  status: StatusBoleto;
  gateway: GatewayPagamento;
  nosso_numero: string;
  linha_digitavel: string;
  pix_copia_cola?: string;
  pix_qr_base64?: string;
  boleto_url?: string;
  gateway_payment_id?: string;
  created_at: string;
}

export interface ConfiguracaoFinanceira {
  gerador_boleto_ativo: boolean;
  gateway: GatewayPagamento;
  ambiente: 'producao' | 'sandbox';
  access_token: string;
  client_id: string;
  chave_pix: string;
  beneficiario_nome: string;
  beneficiario_cnpj: string;
  multa_atraso_pct: number;
  juros_mensal_pct: number;
  dias_protesto: number;
  instrucoes_boleto: string;
  taxa_boleto_fixa: number;
  taxa_boleto_pct: number;
  taxa_pix_pct: number;
  taxa_debito_pct: number;
  taxa_credito_1x_pct: number;
  taxa_credito_2_6x_pct: number;
  taxa_credito_7_12x_pct: number;
}

export const DEFAULT_CONFIG_FINANCEIRA: ConfiguracaoFinanceira = {
  gerador_boleto_ativo: true,
  gateway: 'mercadopago',
  ambiente: 'producao',
  access_token: '',
  client_id: '',
  chave_pix: '',
  beneficiario_nome: 'PULO DO GATO AUTOPECAS',
  beneficiario_cnpj: '',
  multa_atraso_pct: 2,
  juros_mensal_pct: 1,
  dias_protesto: 0,
  instrucoes_boleto: 'Não receber após o vencimento sem atualização de encargos. Após o vencimento cobrar multa de 2% e juros de 1% ao mês.',
  taxa_boleto_fixa: 3.49,
  taxa_boleto_pct: 0,
  taxa_pix_pct: 0.99,
  taxa_debito_pct: 1.99,
  taxa_credito_1x_pct: 3.49,
  taxa_credito_2_6x_pct: 5.99,
  taxa_credito_7_12x_pct: 8.99,
};

export const GATEWAY_LABELS: Record<GatewayPagamento, string> = {
  mercadopago: 'Mercado Pago',
  asaas: 'Asaas',
  inter: 'Banco Inter',
  pagbank: 'PagBank / PagSeguro',
  sicredi: 'Sicredi / Sicoob (CNAB)',
  manual: 'Emissão Local / PIX Próprio',
};

export const CATEGORIAS_COMPRA = [
  'Mercadoria / Estoque',
  'Fornecedor Autopeças',
  'Frete de Compra',
  'Custas de Boleto / Taxas',
  'Seguro / Outras Despesas',
  'Embalagens / Insumos',
  'Outros (Compra)',
];

export const CATEGORIAS_DESPESAS_COMPRA = [
  'Frete de Compra',
  'Custas de Boleto / Taxas',
  'Seguro / Outras Despesas',
  'Embalagens / Insumos',
  'Outros (Compra)',
];

export const FILTRO_DESPESAS_COMPRA = '__despesas_compra__';

export type FiltroStatusContaPagar = 'todos' | 'em_aberto' | StatusBoleto;

export interface DespesaCompraItemInput {
  categoria: string;
  label: string;
  valor: number;
  pago: boolean;
  data: string;
  observacao?: string;
}

export const CATEGORIAS_CONSUMO = [
  'Energia Elétrica',
  'Água / Saneamento',
  'Aluguel',
  'Internet / Telefone',
  'Contabilidade / Jurídico',
  'Impostos / DAS / DARF',
  'Salários / Comissões',
  'Manutenção / Limpeza',
  'Marketing / Sistemas',
  'Outros (Consumo)',
];

const KEY_CONTAS = 'financeiro_contas_pagar';
const KEY_BOLETOS = 'financeiro_boletos_clientes';
const KEY_CONFIG = 'financeiro_gateway_taxas';

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export function todayIsoDate(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function addDaysIsoDate(baseIso: string, days: number): string {
  const safeBase = /^\d{4}-\d{2}-\d{2}$/.test(baseIso) ? baseIso : todayIsoDate();
  const [y, m, d] = safeBase.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function calcularStatusEfetivo(
  status: StatusBoleto,
  dataVencimento: string,
  hojeIso = todayIsoDate(),
): StatusBoleto {
  if (status === 'pago' || status === 'cancelado') return status;
  if (dataVencimento && /^\d{4}-\d{2}-\d{2}$/.test(dataVencimento) && dataVencimento < hojeIso) {
    return 'vencido';
  }
  return 'pendente';
}

export function calcularTaxaPagamento(
  valorBruto: number,
  forma: FormaTaxaPagamento,
  cfg: ConfiguracaoFinanceira,
): {
  valorBruto: number;
  taxaValor: number;
  taxaPercentualEfetiva: number;
  valorLiquido: number;
} {
  const bruto = Math.max(0, round2(valorBruto));
  if (bruto === 0 || forma === 'dinheiro') {
    return { valorBruto: bruto, taxaValor: 0, taxaPercentualEfetiva: 0, valorLiquido: bruto };
  }

  let taxaValor = 0;
  if (forma === 'boleto') {
    taxaValor = round2((Number(cfg.taxa_boleto_fixa) || 0) + (bruto * (Number(cfg.taxa_boleto_pct) || 0)) / 100);
  } else {
    const pctMap: Record<Exclude<FormaTaxaPagamento, 'boleto' | 'dinheiro'>, number> = {
      pix: Number(cfg.taxa_pix_pct) || 0,
      debito: Number(cfg.taxa_debito_pct) || 0,
      credito_1x: Number(cfg.taxa_credito_1x_pct) || 0,
      credito_2_6x: Number(cfg.taxa_credito_2_6x_pct) || 0,
      credito_7_12x: Number(cfg.taxa_credito_7_12x_pct) || 0,
    };
    taxaValor = round2((bruto * pctMap[forma]) / 100);
  }

  taxaValor = Math.min(bruto, Math.max(0, taxaValor));
  const valorLiquido = round2(bruto - taxaValor);
  const taxaPercentualEfetiva = bruto > 0 ? round2((taxaValor / bruto) * 100) : 0;

  return {
    valorBruto: bruto,
    taxaValor,
    taxaPercentualEfetiva,
    valorLiquido,
  };
}

export function mapearFormaPagamentoParaTaxa(formaTexto: string): FormaTaxaPagamento {
  const s = (formaTexto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (s.includes('boleto')) return 'boleto';
  if (s.includes('pix')) return 'pix';
  if (s.includes('debito')) return 'debito';
  if (s.includes('link')) return 'credito_1x';
  if (s.includes('credito') || s.includes('cartao')) {
    const matchParc = s.match(/(\d+)\s*x/);
    const parc = matchParc ? Number(matchParc[1]) : 1;
    if (parc >= 7) return 'credito_7_12x';
    if (parc >= 2) return 'credito_2_6x';
    return 'credito_1x';
  }
  return 'dinheiro';
}

export function gerarParcelasContaPagar(input: {
  tipo: TipoNotaFinanceira;
  categoria: string;
  fornecedor: string;
  numero_nota?: string;
  nfe_chave?: string;
  descricao: string;
  valorTotal: number;
  parcelas: number;
  primeiroVencimento: string;
  intervaloDias?: number;
  linha_digitavel?: string;
  observacao?: string;
  statusInicial?: 'pendente' | 'pago';
  dataPagamento?: string | null;
  parcelasPagas?: number[];
}): ContaPagarBoleto[] {
  const qtd = Math.max(1, Math.min(24, Math.round(input.parcelas || 1)));
  const totalCentavos = Math.max(0, Math.round((Number(input.valorTotal) || 0) * 100));
  const baseCentavos = Math.floor(totalCentavos / qtd);
  const restoCentavos = totalCentavos - baseCentavos * qtd;
  const intervalo = Math.max(1, Math.round(input.intervaloDias || 30));
  const nowIso = new Date().toISOString();

  const lista: ContaPagarBoleto[] = [];
  for (let i = 0; i < qtd; i++) {
    const numero = i + 1;
    const valorCentavos = i === 0 ? baseCentavos + restoCentavos : baseCentavos;
    const vencimento = addDaysIsoDate(input.primeiroVencimento, i * intervalo);
    const estaPaga = input.parcelasPagas
      ? input.parcelasPagas.includes(numero)
      : input.statusInicial === 'pago';
    const uid =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `cp-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`;

    lista.push({
      id: uid,
      tipo: input.tipo,
      categoria: input.categoria || (input.tipo === 'compra' ? CATEGORIAS_COMPRA[0] : CATEGORIAS_CONSUMO[0]),
      fornecedor: (input.fornecedor || '').trim() || 'Não informado',
      numero_nota: (input.numero_nota || '').trim(),
      nfe_chave: input.nfe_chave,
      descricao: (input.descricao || '').trim() || `Nota ${input.numero_nota || ''}`.trim(),
      parcela_numero: numero,
      parcela_total: qtd,
      valor: valorCentavos / 100,
      data_vencimento: vencimento,
      data_pagamento: estaPaga ? (input.dataPagamento || todayIsoDate()) : null,
      status: estaPaga ? 'pago' : calcularStatusEfetivo('pendente', vencimento),
      linha_digitavel: i === 0 ? (input.linha_digitavel || '').trim() : '',
      observacao: input.observacao?.trim() || undefined,
      created_at: nowIso,
    });
  }

  return lista;
}

export function gerarDespesasAcessoriaCompra(input: {
  fornecedor: string;
  numero_nota?: string;
  nfe_chave?: string;
  despesas: DespesaCompraItemInput[];
}): ContaPagarBoleto[] {
  const nowIso = new Date().toISOString();
  const fornecedorSafe = (input.fornecedor || '').trim() || 'Não informado';
  const notaSafe = (input.numero_nota || '').trim();
  const resultado: ContaPagarBoleto[] = [];

  for (let i = 0; i < input.despesas.length; i++) {
    const item = input.despesas[i];
    const valor = round2(Number(item.valor) || 0);
    if (valor <= 0) continue;

    const dataSafe = /^\d{4}-\d{2}-\d{2}$/.test(item.data || '') ? item.data : todayIsoDate();
    const uid =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `desp-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`;

    resultado.push({
      id: uid,
      tipo: 'compra',
      categoria: item.categoria,
      fornecedor: fornecedorSafe,
      numero_nota: notaSafe,
      nfe_chave: input.nfe_chave,
      descricao: notaSafe ? `${item.label} — NF ${notaSafe}` : item.label,
      parcela_numero: 1,
      parcela_total: 1,
      valor,
      data_vencimento: dataSafe,
      data_pagamento: item.pago ? dataSafe : null,
      status: item.pago ? 'pago' : calcularStatusEfetivo('pendente', dataSafe),
      linha_digitavel: '',
      observacao: item.observacao?.trim() || undefined,
      created_at: nowIso,
    });
  }

  return resultado;
}

export function filtrarContasPagar(
  contas: ContaPagarBoleto[],
  filtros: {
    tipo: 'todos' | TipoNotaFinanceira;
    categoria: string;
    status: FiltroStatusContaPagar;
    busca: string;
  },
  hojeIso = todayIsoDate(),
): ContaPagarBoleto[] {
  const q = (filtros.busca || '').trim().toLowerCase();
  const cat = (filtros.categoria || '').trim();

  return contas
    .map((c) => ({ ...c, status: calcularStatusEfetivo(c.status, c.data_vencimento, hojeIso) }))
    .filter((c) => {
      if (filtros.tipo !== 'todos' && c.tipo !== filtros.tipo) return false;
      if (cat && cat !== 'todas') {
        if (cat === FILTRO_DESPESAS_COMPRA) {
          if (c.tipo !== 'compra' || !CATEGORIAS_DESPESAS_COMPRA.includes(c.categoria)) return false;
        } else if (c.categoria !== cat) {
          return false;
        }
      }
      if (filtros.status === 'em_aberto') {
        if (c.status !== 'pendente' && c.status !== 'vencido') return false;
      } else if (filtros.status !== 'todos' && c.status !== filtros.status) {
        return false;
      }
      if (q) {
        const alvo = `${c.fornecedor} ${c.descricao} ${c.numero_nota} ${c.categoria} ${c.observacao || ''}`.toLowerCase();
        if (!alvo.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento));
}

export function resumirContasPagar(
  contas: ContaPagarBoleto[],
  hojeIso = todayIsoDate(),
): {
  total: number;
  pago: number;
  emAberto: number;
  vencidoValor: number;
  vencidoQtd: number;
  qtdTotal: number;
  qtdPago: number;
  qtdEmAberto: number;
} {
  let total = 0;
  let pago = 0;
  let emAberto = 0;
  let vencidoValor = 0;
  let vencidoQtd = 0;
  let qtdPago = 0;
  let qtdEmAberto = 0;

  for (const c of contas) {
    const val = Number(c.valor || 0);
    const st = calcularStatusEfetivo(c.status, c.data_vencimento, hojeIso);
    total += val;
    if (st === 'pago') {
      pago += val;
      qtdPago += 1;
    } else if (st === 'vencido') {
      emAberto += val;
      vencidoValor += val;
      vencidoQtd += 1;
      qtdEmAberto += 1;
    } else if (st === 'pendente') {
      emAberto += val;
      qtdEmAberto += 1;
    }
  }

  return {
    total: round2(total),
    pago: round2(pago),
    emAberto: round2(emAberto),
    vencidoValor: round2(vencidoValor),
    vencidoQtd,
    qtdTotal: contas.length,
    qtdPago,
    qtdEmAberto,
  };
}

export function gerarLinhaDigitavelLocal(valor: number, dataVencimento: string, nossoNumero: string): string {
  const valCent = String(Math.max(1, Math.round((Number(valor) || 0) * 100))).padStart(10, '0');
  const cleanNum = nossoNumero.replace(/\D/g, '').padStart(11, '0').slice(-11);
  const baseDate = Date.UTC(1997, 9, 7);
  const vencMs = /^\d{4}-\d{2}-\d{2}$/.test(dataVencimento)
    ? Date.parse(`${dataVencimento}T00:00:00Z`)
    : Date.now();
  const fator = String(Math.max(1000, Math.min(9999, Math.round((vencMs - baseDate) / 86400000)))).padStart(4, '0');

  return `00190.00009 ${cleanNum.slice(0, 5)}.${cleanNum.slice(5, 10)}0 ${cleanNum.slice(10)}0001.201014 1 ${fator}${valCent}`;
}

export function extrairDuplicatasXmlNFe(
  xmlText: string,
): Array<{ numero: string; vencimento: string; valor: number }> {
  if (!xmlText) return [];
  const duplicatas: Array<{ numero: string; vencimento: string; valor: number }> = [];
  const regex = /<dup\b[^>]*>([\s\S]*?)<\/dup>/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(xmlText)) !== null) {
    const bloco = match[1];
    const nDup = bloco.match(/<nDup[^>]*>([\s\S]*?)<\/nDup>/i)?.[1]?.trim() || String(duplicatas.length + 1);
    const dVenc = bloco.match(/<dVenc[^>]*>([\s\S]*?)<\/dVenc>/i)?.[1]?.trim() || '';
    const vDupRaw = bloco.match(/<vDup[^>]*>([\s\S]*?)<\/vDup>/i)?.[1]?.trim() || '0';
    const valor = round2(parseFloat(vDupRaw.replace(',', '.')) || 0);
    if (valor > 0) {
      duplicatas.push({
        numero: nDup,
        vencimento: /^\d{4}-\d{2}-\d{2}$/.test(dVenc) ? dVenc : addDaysIsoDate(todayIsoDate(), (duplicatas.length + 1) * 30),
        valor,
      });
    }
  }
  return duplicatas;
}

async function readJsonFromConfig<T>(chave: string, fallback: T): Promise<T> {
  try {
    const { data, error } = await (supabase as any)
      .from('configuracoes')
      .select('valor')
      .eq('chave', chave)
      .maybeSingle();

    if (!error && data?.valor) {
      const parsed = JSON.parse(data.valor) as T;
      try {
        localStorage.setItem(`pg_cache_${chave}`, JSON.stringify(parsed));
      } catch {}
      return parsed;
    }
  } catch {
    // fallback para localStorage
  }

  try {
    const cached = localStorage.getItem(`pg_cache_${chave}`);
    if (cached) return JSON.parse(cached) as T;
  } catch {}

  return fallback;
}

async function saveJsonToConfig<T>(chave: string, value: T): Promise<void> {
  const serialized = JSON.stringify(value);
  try {
    localStorage.setItem(`pg_cache_${chave}`, serialized);
  } catch {}

  const { error } = await (supabase as any).from('configuracoes').upsert(
    {
      chave,
      valor: serialized,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'chave' },
  );
  if (error) throw error;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function ensureUuid(id?: string): string {
  if (id && UUID_REGEX.test(id)) return id;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function mapRowToContaPagar(row: any): ContaPagarBoleto {
  const dataVenc = String(row.data_vencimento || todayIsoDate()).slice(0, 10);
  const dataPag = row.data_pagamento ? String(row.data_pagamento).slice(0, 10) : null;
  return {
    id: ensureUuid(row.id),
    tipo: row.tipo === 'consumo' ? 'consumo' : 'compra',
    categoria: String(row.categoria || CATEGORIAS_COMPRA[0]),
    fornecedor: String(row.fornecedor || 'Não informado'),
    numero_nota: String(row.numero_nota || ''),
    nfe_chave: row.nfe_chave || undefined,
    descricao: String(row.descricao || ''),
    parcela_numero: Math.max(1, Number(row.parcela_numero) || 1),
    parcela_total: Math.max(1, Number(row.parcela_total) || 1),
    valor: round2(Number(row.valor) || 0),
    data_vencimento: dataVenc,
    data_pagamento: dataPag,
    status: calcularStatusEfetivo(row.status as StatusBoleto, dataVenc),
    linha_digitavel: String(row.linha_digitavel || ''),
    observacao: row.observacao || undefined,
    created_at: row.created_at || new Date().toISOString(),
  };
}

function mapContaPagarToRow(c: ContaPagarBoleto) {
  const statusEfetivo = calcularStatusEfetivo(c.status, c.data_vencimento);
  return {
    id: ensureUuid(c.id),
    tipo: c.tipo,
    categoria: c.categoria,
    fornecedor: c.fornecedor,
    numero_nota: c.numero_nota || '',
    nfe_chave: c.nfe_chave || null,
    descricao: c.descricao,
    parcela_numero: Math.max(1, Number(c.parcela_numero) || 1),
    parcela_total: Math.max(1, Number(c.parcela_total) || 1),
    valor: round2(Number(c.valor) || 0),
    data_vencimento: c.data_vencimento,
    data_pagamento: c.data_pagamento || null,
    status: statusEfetivo,
    linha_digitavel: c.linha_digitavel || '',
    observacao: c.observacao || null,
    updated_at: new Date().toISOString(),
  };
}

function mapRowToBoletoCliente(row: any): BoletoCliente {
  const dataVenc = String(row.data_vencimento || todayIsoDate()).slice(0, 10);
  const dataEmissao = String(row.data_emissao || todayIsoDate()).slice(0, 10);
  const dataPag = row.data_pagamento ? String(row.data_pagamento).slice(0, 10) : null;
  return {
    id: ensureUuid(row.id),
    cliente_id: row.cliente_id || null,
    cliente_nome: String(row.cliente_nome || ''),
    cliente_documento: String(row.cliente_documento || ''),
    cliente_email: row.cliente_email || '',
    cliente_telefone: row.cliente_telefone || '',
    referencia: String(row.referencia || ''),
    descricao: String(row.descricao || ''),
    valor_bruto: round2(Number(row.valor_bruto) || 0),
    taxa_valor: round2(Number(row.taxa_valor) || 0),
    valor_liquido: round2(Number(row.valor_liquido) || 0),
    data_emissao: dataEmissao,
    data_vencimento: dataVenc,
    data_pagamento: dataPag,
    status: calcularStatusEfetivo(row.status as StatusBoleto, dataVenc),
    gateway: (row.gateway || 'manual') as GatewayPagamento,
    nosso_numero: String(row.nosso_numero || ''),
    linha_digitavel: String(row.linha_digitavel || ''),
    pix_copia_cola: row.pix_copia_cola || undefined,
    pix_qr_base64: row.pix_qr_base64 || undefined,
    boleto_url: row.boleto_url || undefined,
    gateway_payment_id: row.gateway_payment_id || undefined,
    created_at: row.created_at || new Date().toISOString(),
  };
}

function mapBoletoClienteToRow(b: BoletoCliente) {
  const statusEfetivo = calcularStatusEfetivo(b.status, b.data_vencimento);
  return {
    id: ensureUuid(b.id),
    cliente_id: b.cliente_id && UUID_REGEX.test(b.cliente_id) ? b.cliente_id : null,
    cliente_nome: b.cliente_nome,
    cliente_documento: b.cliente_documento || '',
    cliente_email: b.cliente_email || '',
    cliente_telefone: b.cliente_telefone || '',
    referencia: b.referencia || '',
    descricao: b.descricao,
    valor_bruto: round2(Number(b.valor_bruto) || 0),
    taxa_valor: round2(Number(b.taxa_valor) || 0),
    valor_liquido: round2(Number(b.valor_liquido) || 0),
    data_emissao: b.data_emissao,
    data_vencimento: b.data_vencimento,
    data_pagamento: b.data_pagamento || null,
    status: statusEfetivo,
    gateway: b.gateway || 'manual',
    nosso_numero: b.nosso_numero || '',
    linha_digitavel: b.linha_digitavel || '',
    pix_copia_cola: b.pix_copia_cola || null,
    pix_qr_base64: b.pix_qr_base64 || null,
    boleto_url: b.boleto_url || null,
    gateway_payment_id: b.gateway_payment_id || null,
    updated_at: new Date().toISOString(),
  };
}

function setLocalCache<T>(chave: string, value: T): void {
  try {
    localStorage.setItem(`pg_cache_${chave}`, JSON.stringify(value));
  } catch {}
}

function getLocalCache<T>(chave: string, fallback: T): T {
  try {
    const cached = localStorage.getItem(`pg_cache_${chave}`);
    if (cached) return JSON.parse(cached) as T;
  } catch {}
  return fallback;
}

export async function carregarContasPagar(): Promise<ContaPagarBoleto[]> {
  try {
    const { data, error } = await (supabase as any)
      .from('financeiro_contas_pagar')
      .select('*')
      .order('data_vencimento', { ascending: true });

    if (!error && Array.isArray(data)) {
      const mapped = data.map(mapRowToContaPagar);
      setLocalCache(KEY_CONTAS, mapped);
      return mapped;
    }
  } catch {
    // fallback para cache local offline
  }

  const cached = getLocalCache<ContaPagarBoleto[]>(KEY_CONTAS, []);
  if (!Array.isArray(cached)) return [];
  return cached.map(mapRowToContaPagar);
}

export async function inserirContasPagar(novas: ContaPagarBoleto[]): Promise<ContaPagarBoleto[]> {
  if (novas.length === 0) return [];
  const rows = novas.map(mapContaPagarToRow);
  const { data, error } = await (supabase as any)
    .from('financeiro_contas_pagar')
    .upsert(rows, { onConflict: 'id' })
    .select('*');
  if (error) throw error;
  return Array.isArray(data) ? data.map(mapRowToContaPagar) : novas.map(mapRowToContaPagar);
}

export async function substituirContasPorChaveNfe(
  nfeChave: string | undefined,
  novas: ContaPagarBoleto[],
): Promise<ContaPagarBoleto[]> {
  if (nfeChave) {
    const { error: delErr } = await (supabase as any)
      .from('financeiro_contas_pagar')
      .delete()
      .eq('nfe_chave', nfeChave);
    if (delErr) throw delErr;
  }
  return inserirContasPagar(novas);
}

export async function atualizarContaPagar(
  id: string,
  patch: Partial<Pick<ContaPagarBoleto, 'status' | 'data_pagamento'>>,
): Promise<void> {
  const { error } = await (supabase as any)
    .from('financeiro_contas_pagar')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

export async function excluirContaPagar(id: string): Promise<void> {
  const { error } = await (supabase as any)
    .from('financeiro_contas_pagar')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function salvarContasPagar(lista: ContaPagarBoleto[]): Promise<ContaPagarBoleto[]> {
  const rows = lista.map(mapContaPagarToRow);
  const keepIds = new Set(rows.map((r) => r.id));

  const { data: atuais, error: selErr } = await (supabase as any)
    .from('financeiro_contas_pagar')
    .select('id');
  if (selErr) throw selErr;

  const idsRemover = (atuais ?? [])
    .map((r: any) => String(r.id))
    .filter((id: string) => !keepIds.has(id));

  if (rows.length > 0) {
    const { error: upErr } = await (supabase as any)
      .from('financeiro_contas_pagar')
      .upsert(rows, { onConflict: 'id' });
    if (upErr) throw upErr;
  }

  if (idsRemover.length > 0) {
    const { error: delErr } = await (supabase as any)
      .from('financeiro_contas_pagar')
      .delete()
      .in('id', idsRemover);
    if (delErr) throw delErr;
  }

  const normalized = rows.map(mapRowToContaPagar);
  setLocalCache(KEY_CONTAS, normalized);
  return normalized;
}

export async function carregarBoletosClientes(): Promise<BoletoCliente[]> {
  try {
    const { data, error } = await (supabase as any)
      .from('financeiro_boletos_clientes')
      .select('*')
      .order('data_vencimento', { ascending: true });

    if (!error && Array.isArray(data)) {
      const mapped = data.map(mapRowToBoletoCliente);
      setLocalCache(KEY_BOLETOS, mapped);
      return mapped;
    }
  } catch {
    // fallback para cache local offline
  }

  const cached = getLocalCache<BoletoCliente[]>(KEY_BOLETOS, []);
  if (!Array.isArray(cached)) return [];
  return cached.map(mapRowToBoletoCliente);
}

export async function inserirBoletoCliente(boleto: BoletoCliente): Promise<BoletoCliente> {
  const row = mapBoletoClienteToRow(boleto);
  const { data, error } = await (supabase as any)
    .from('financeiro_boletos_clientes')
    .upsert(row, { onConflict: 'id' })
    .select('*')
    .single();
  if (error) throw error;
  return data ? mapRowToBoletoCliente(data) : mapRowToBoletoCliente(row);
}

export async function atualizarBoletoCliente(
  id: string,
  patch: Partial<Pick<BoletoCliente, 'status' | 'data_pagamento'>>,
): Promise<void> {
  const { error } = await (supabase as any)
    .from('financeiro_boletos_clientes')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

export async function excluirBoletoCliente(id: string): Promise<void> {
  const { error } = await (supabase as any)
    .from('financeiro_boletos_clientes')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function salvarBoletosClientes(lista: BoletoCliente[]): Promise<BoletoCliente[]> {
  const rows = lista.map(mapBoletoClienteToRow);
  const keepIds = new Set(rows.map((r) => r.id));

  const { data: atuais, error: selErr } = await (supabase as any)
    .from('financeiro_boletos_clientes')
    .select('id');
  if (selErr) throw selErr;

  const idsRemover = (atuais ?? [])
    .map((r: any) => String(r.id))
    .filter((id: string) => !keepIds.has(id));

  if (rows.length > 0) {
    const { error: upErr } = await (supabase as any)
      .from('financeiro_boletos_clientes')
      .upsert(rows, { onConflict: 'id' });
    if (upErr) throw upErr;
  }

  if (idsRemover.length > 0) {
    const { error: delErr } = await (supabase as any)
      .from('financeiro_boletos_clientes')
      .delete()
      .in('id', idsRemover);
    if (delErr) throw delErr;
  }

  const normalized = rows.map(mapRowToBoletoCliente);
  setLocalCache(KEY_BOLETOS, normalized);
  return normalized;
}

export async function carregarConfiguracaoFinanceira(): Promise<ConfiguracaoFinanceira> {
  const stored = await readJsonFromConfig<Partial<ConfiguracaoFinanceira>>(KEY_CONFIG, {});
  const merged: ConfiguracaoFinanceira = {
    ...DEFAULT_CONFIG_FINANCEIRA,
    ...(stored && typeof stored === 'object' ? stored : {}),
  };

  if (!merged.beneficiario_cnpj || merged.beneficiario_nome === DEFAULT_CONFIG_FINANCEIRA.beneficiario_nome) {
    try {
      const { data } = await (supabase as any)
        .from('configuracoes')
        .select('chave, valor')
        .in('chave', ['empresa_nome_fantasia', 'empresa_nome', 'empresa_cnpj']);
      const map: Record<string, string> = {};
      (data ?? []).forEach((r: any) => {
        map[r.chave] = r.valor;
      });
      if (merged.beneficiario_nome === DEFAULT_CONFIG_FINANCEIRA.beneficiario_nome) {
        merged.beneficiario_nome = map.empresa_nome_fantasia || map.empresa_nome || merged.beneficiario_nome;
      }
      if (!merged.beneficiario_cnpj && map.empresa_cnpj) {
        merged.beneficiario_cnpj = map.empresa_cnpj;
      }
    } catch {
      // ignora se offline
    }
  }

  return merged;
}

export async function salvarConfiguracaoFinanceira(cfg: ConfiguracaoFinanceira): Promise<ConfiguracaoFinanceira> {
  await saveJsonToConfig(KEY_CONFIG, cfg);
  return cfg;
}

export async function gerarBoletoParaCliente(
  input: {
    cliente_id?: string | null;
    cliente_nome: string;
    cliente_documento: string;
    cliente_email?: string;
    cliente_telefone?: string;
    referencia: string;
    descricao: string;
    valor_bruto: number;
    data_vencimento: string;
  },
  cfg: ConfiguracaoFinanceira,
): Promise<{ boleto: BoletoCliente; gatewayAviso?: string }> {
  const taxas = calcularTaxaPagamento(input.valor_bruto, 'boleto', cfg);
  const nossoNumero = `${new Date().getFullYear()}${String(Date.now()).slice(-7)}`;
  const linhaDigitavel = gerarLinhaDigitavelLocal(taxas.valorBruto, input.data_vencimento, nossoNumero);

  let pixCopiaCola = '';
  let pixQrBase64 = '';
  let boletoUrl = '';
  let gatewayPaymentId = '';
  let gatewayAviso: string | undefined;

  if (cfg.gateway === 'mercadopago' && cfg.gerador_boleto_ativo) {
    try {
      const { data, error } = await supabase.functions.invoke('mercadopago-payment', {
        body: {
          action: 'pix',
          amount: taxas.valorBruto,
          description: `${input.descricao || 'Boleto Cliente'} (${input.cliente_nome})`.slice(0, 180),
          payer_email: input.cliente_email || 'financeiro@pulodogato.com.br',
        },
      });
      if (!error && data?.success) {
        pixCopiaCola = data.qr_code || '';
        pixQrBase64 = data.qr_code_base64 || '';
        boletoUrl = data.ticket_url || '';
        gatewayPaymentId = data.payment_id ? String(data.payment_id) : '';
      } else {
        gatewayAviso = 'Boleto emitido localmente (gateway externo indisponível ou aguardando credenciais).';
      }
    } catch {
      gatewayAviso = 'Boleto emitido localmente (conecte o Access Token no gateway para emissão online).';
    }
  }

  const uid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `bol-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const boleto: BoletoCliente = {
    id: uid,
    cliente_id: input.cliente_id || null,
    cliente_nome: input.cliente_nome.trim(),
    cliente_documento: input.cliente_documento.trim(),
    cliente_email: input.cliente_email?.trim() || '',
    cliente_telefone: input.cliente_telefone?.trim() || '',
    referencia: input.referencia.trim() || `BOL-${nossoNumero.slice(-5)}`,
    descricao: input.descricao.trim() || 'Cobrança de Cliente',
    valor_bruto: taxas.valorBruto,
    taxa_valor: taxas.taxaValor,
    valor_liquido: taxas.valorLiquido,
    data_emissao: todayIsoDate(),
    data_vencimento: input.data_vencimento,
    data_pagamento: null,
    status: calcularStatusEfetivo('pendente', input.data_vencimento),
    gateway: cfg.gateway,
    nosso_numero: nossoNumero,
    linha_digitavel: linhaDigitavel,
    pix_copia_cola: pixCopiaCola || undefined,
    pix_qr_base64: pixQrBase64 || undefined,
    boleto_url: boletoUrl || undefined,
    gateway_payment_id: gatewayPaymentId || undefined,
    created_at: new Date().toISOString(),
  };

  return { boleto, gatewayAviso };
}

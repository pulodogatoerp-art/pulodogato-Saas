import { useMemo, useState, useEffect } from 'react';
import {
  Award, DollarSign, TrendingUp, BarChart3, Loader2, Lock, FileText,
  Plus, Calendar, CheckCircle2, AlertTriangle, Trash2, Copy, Barcode,
  Settings2, CreditCard, Eye, EyeOff, Save, Undo2, Calculator, Search,
  Power, Users
} from 'lucide-react';
import { useAppContext } from '@/components/Layout';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { resumirFaturamentoPorFormaPagamento } from '@/lib/dashboard-vendas-utils';
import BoletoClienteModal from '@/components/BoletoClienteModal';
import DespesasCompraFields, {
  createEmptyDespesasCompraDraft,
  despesasDraftToInputs,
  type DespesasCompraDraft,
} from '@/features/financeiro/DespesasCompraFields';
import {
  CATEGORIAS_COMPRA,
  CATEGORIAS_CONSUMO,
  DEFAULT_CONFIG_FINANCEIRA,
  FILTRO_DESPESAS_COMPRA,
  GATEWAY_LABELS,
  addDaysIsoDate,
  atualizarBoletoCliente,
  atualizarContaPagar,
  calcularStatusEfetivo,
  calcularTaxaPagamento,
  carregarBoletosClientes,
  carregarConfiguracaoFinanceira,
  carregarContasPagar,
  excluirBoletoCliente,
  excluirContaPagar,
  filtrarContasPagar,
  gerarBoletoParaCliente,
  gerarDespesasAcessoriaCompra,
  gerarParcelasContaPagar,
  inserirBoletoCliente,
  inserirContasPagar,
  mapearFormaPagamentoParaTaxa,
  resumirContasPagar,
  salvarConfiguracaoFinanceira,
  todayIsoDate,
  type BoletoCliente,
  type ConfiguracaoFinanceira,
  type ContaPagarBoleto,
  type FiltroStatusContaPagar,
  type GatewayPagamento,
  type StatusBoleto,
  type TipoNotaFinanceira,
} from '@/services/financeiroService';

const DEFAULT_COMISSAO = 5;
const fmt = (v: number) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtDate = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const normalized = iso.length === 10 ? `${iso}T12:00:00` : iso;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('pt-BR');
};
const parseNum = (v: string | number): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = String(v || '').trim();
  const normalized = s.includes(',') && s.includes('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(',', '.');
  return parseFloat(normalized) || 0;
};

interface VendaRow {
  id: string;
  numero: string;
  cliente_nome: string;
  total: number;
  forma_pagamento: string;
  created_by: string | null;
  created_at: string;
}

interface ProfileRow {
  id: string;
  nome: string;
}

interface ClienteOption {
  id: string;
  nome: string;
  cpf_cnpj: string;
  email: string;
  telefone: string;
  whatsapp: string;
}

interface VendedorStats {
  nome: string;
  userId: string;
  qtdVendas: number;
  totalFaturamento: number;
  comissao: number;
}

type AbaFinanceiro = 'pagar' | 'boletos' | 'gateway' | 'comissoes';

function StatusBadge({ status }: { status: StatusBoleto }) {
  const styles: Record<StatusBoleto, string> = {
    pendente: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30',
    vencido: 'bg-destructive/15 text-destructive border-destructive/30',
    pago: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
    cancelado: 'bg-muted text-muted-foreground border-border',
  };
  const labels: Record<StatusBoleto, string> = {
    pendente: 'A vencer',
    vencido: 'Vencido',
    pago: 'Pago',
    cancelado: 'Cancelado',
  };
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border', styles[status])}>
      {labels[status]}
    </span>
  );
}

export default function Financeiro() {
  const { userRole } = useAppContext();
  const isAdmin = userRole === 'admin';
  const queryClient = useQueryClient();
  const hoje = todayIsoDate();

  const [aba, setAba] = useState<AbaFinanceiro>('pagar');

  // Queries principais
  const { data: vendasData, isLoading: loadingVendas } = useQuery({
    queryKey: ['financeiro-vendas'],
    queryFn: async () => {
      const [vendasRes, profilesRes, configRes] = await Promise.all([
        supabase.from('vendas').select('*').order('created_at', { ascending: false }),
        supabase.from('profiles').select('id, nome'),
        supabase.from('configuracoes').select('valor').eq('chave', 'comissao_percentual').maybeSingle(),
      ]);
      if (vendasRes.error) throw vendasRes.error;
      const vendas = (vendasRes.data ?? []) as VendaRow[];
      const profiles = (profilesRes.data ?? []) as ProfileRow[];
      const profileMap = new Map(profiles.map((p) => [p.id, p.nome]));
      const comissaoPercentual = configRes.data?.valor ? Number(configRes.data.valor) : DEFAULT_COMISSAO;
      return { vendas, profileMap, comissaoPercentual };
    },
  });

  const { data: contasPagar = [], isLoading: loadingContas } = useQuery({
    queryKey: ['financeiro-contas-pagar'],
    queryFn: carregarContasPagar,
  });

  const { data: boletosClientes = [], isLoading: loadingBoletos } = useQuery({
    queryKey: ['financeiro-boletos-clientes'],
    queryFn: carregarBoletosClientes,
  });

  const { data: configFin = DEFAULT_CONFIG_FINANCEIRA, isLoading: loadingConfig } = useQuery({
    queryKey: ['financeiro-config'],
    queryFn: carregarConfiguracaoFinanceira,
  });

  const { data: clientesLista = [] } = useQuery({
    queryKey: ['financeiro-clientes'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('clientes')
        .select('id, nome, cpf_cnpj, email, telefone, whatsapp')
        .order('nome');
      if (error) return [] as ClienteOption[];
      return (data ?? []) as ClienteOption[];
    },
  });

  // Estado Contas a Pagar
  const [filtroTipoPagar, setFiltroTipoPagar] = useState<'todos' | TipoNotaFinanceira>('todos');
  const [filtroCategoriaPagar, setFiltroCategoriaPagar] = useState<string>('todas');
  const [filtroStatusPagar, setFiltroStatusPagar] = useState<FiltroStatusContaPagar>('todos');
  const [buscaPagar, setBuscaPagar] = useState('');
  const [showFormPagar, setShowFormPagar] = useState(false);
  const [formPagar, setFormPagar] = useState({
    tipo: 'compra' as TipoNotaFinanceira,
    categoria: CATEGORIAS_COMPRA[0],
    fornecedor: '',
    numero_nota: '',
    descricao: '',
    valorTotal: '',
    parcelas: '1',
    primeiroVencimento: addDaysIsoDate(hoje, 30),
    intervaloDias: '30',
    linha_digitavel: '',
    statusInicial: 'pendente' as 'pendente' | 'pago',
    dataPagamento: hoje,
  });
  const [parcelasPagasManual, setParcelasPagasManual] = useState<number[] | null>(null);
  const [despesasCompra, setDespesasCompra] = useState<DespesasCompraDraft>(() =>
    createEmptyDespesasCompraDraft(hoje),
  );
  const [dataPagamentoCustom, setDataPagamentoCustom] = useState<Record<string, string>>({});

  // Estado Boletos Clientes
  const [showFormBoleto, setShowFormBoleto] = useState(true);
  const [filtroStatusBoleto, setFiltroStatusBoleto] = useState<'todos' | StatusBoleto>('todos');
  const [buscaBoleto, setBuscaBoleto] = useState('');
  const [boletoModal, setBoletoModal] = useState<BoletoCliente | null>(null);
  const [gerandoBoleto, setGerandoBoleto] = useState(false);
  const [formBoleto, setFormBoleto] = useState({
    cliente_id: '',
    cliente_nome: '',
    cliente_documento: '',
    cliente_email: '',
    cliente_telefone: '',
    referencia: '',
    descricao: '',
    valor_bruto: '',
    data_vencimento: addDaysIsoDate(hoje, 7),
  });

  // Estado Gateway & Taxas
  const [cfgForm, setCfgForm] = useState<ConfiguracaoFinanceira>(DEFAULT_CONFIG_FINANCEIRA);
  const [showToken, setShowToken] = useState(false);
  const [simuladorValor, setSimuladorValor] = useState('100,00');

  useEffect(() => {
    setCfgForm(configFin);
  }, [configFin]);

  // Mutations granulares (tabelas relacionais Postgres com RLS)
  const invalidarContas = () => queryClient.invalidateQueries({ queryKey: ['financeiro-contas-pagar'] });
  const invalidarBoletos = () => queryClient.invalidateQueries({ queryKey: ['financeiro-boletos-clientes'] });

  const inserirContasMutation = useMutation({
    mutationFn: inserirContasPagar,
    onSuccess: () => invalidarContas(),
    onError: (e: any) => toast({ title: 'Erro ao salvar lançamento', description: e.message, variant: 'destructive' }),
  });

  const salvarContasMutation = inserirContasMutation;

  const atualizarContaMutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<Pick<ContaPagarBoleto, 'status' | 'data_pagamento'>> }) =>
      atualizarContaPagar(id, patch),
    onSuccess: () => invalidarContas(),
    onError: (e: any) => toast({ title: 'Erro ao atualizar lançamento', description: e.message, variant: 'destructive' }),
  });

  const excluirContaMutation = useMutation({
    mutationFn: excluirContaPagar,
    onSuccess: () => invalidarContas(),
    onError: (e: any) => toast({ title: 'Erro ao excluir lançamento', description: e.message, variant: 'destructive' }),
  });

  const inserirBoletoMutation = useMutation({
    mutationFn: inserirBoletoCliente,
    onSuccess: () => invalidarBoletos(),
    onError: (e: any) => toast({ title: 'Erro ao salvar boleto', description: e.message, variant: 'destructive' }),
  });

  const atualizarBoletoMutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<Pick<BoletoCliente, 'status' | 'data_pagamento'>> }) =>
      atualizarBoletoCliente(id, patch),
    onSuccess: () => invalidarBoletos(),
    onError: (e: any) => toast({ title: 'Erro ao atualizar boleto', description: e.message, variant: 'destructive' }),
  });

  const excluirBoletoMutation = useMutation({
    mutationFn: excluirBoletoCliente,
    onSuccess: () => invalidarBoletos(),
    onError: (e: any) => toast({ title: 'Erro ao excluir boleto', description: e.message, variant: 'destructive' }),
  });

  const salvarConfigMutation = useMutation({
    mutationFn: salvarConfiguracaoFinanceira,
    onSuccess: (saved) => {
      queryClient.setQueryData(['financeiro-config'], saved);
      queryClient.invalidateQueries({ queryKey: ['financeiro-config'] });
      toast({
        title: 'Gateway e taxas salvos!',
        description: saved.gerador_boleto_ativo
          ? `Gerador de boletos ativo (${GATEWAY_LABELS[saved.gateway]}).`
          : 'Gerador de boletos para clientes desativado.',
      });
    },
    onError: (e: any) => toast({ title: 'Erro ao salvar configurações', description: e.message, variant: 'destructive' }),
  });

  // Handlers Contas a Pagar
  const previewParcelas = useMemo(() => {
    const valorNum = parseNum(formPagar.valorTotal);
    const qtd = Math.max(1, Math.min(24, Math.round(Number(formPagar.parcelas) || 1)));
    if (valorNum <= 0) return [];
    return gerarParcelasContaPagar({
      tipo: formPagar.tipo,
      categoria: formPagar.categoria,
      fornecedor: formPagar.fornecedor || 'Fornecedor',
      numero_nota: formPagar.numero_nota,
      descricao: formPagar.descricao || `Nota ${formPagar.numero_nota}`,
      valorTotal: valorNum,
      parcelas: qtd,
      primeiroVencimento: formPagar.primeiroVencimento,
      intervaloDias: Number(formPagar.intervaloDias) || 30,
      linha_digitavel: formPagar.linha_digitavel,
      statusInicial: formPagar.statusInicial,
      dataPagamento: formPagar.dataPagamento,
      parcelasPagas: parcelasPagasManual ?? undefined,
    });
  }, [formPagar, parcelasPagasManual]);

  const toggleParcelaPagaManual = (parcelaNumero: number) => {
    const qtd = Math.max(1, Math.min(24, Math.round(Number(formPagar.parcelas) || 1)));
    const base =
      parcelasPagasManual ??
      (formPagar.statusInicial === 'pago' ? Array.from({ length: qtd }, (_, idx) => idx + 1) : []);
    const next = base.includes(parcelaNumero)
      ? base.filter((n) => n !== parcelaNumero)
      : [...base, parcelaNumero].sort((a, b) => a - b);
    setParcelasPagasManual(next);
  };

  const temParcelaPagaManual =
    (parcelasPagasManual !== null && parcelasPagasManual.length > 0) ||
    (parcelasPagasManual === null && formPagar.statusInicial === 'pago');

  const handleLancarContaPagar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const valorNum = parseNum(formPagar.valorTotal);
    if (valorNum <= 0 || !formPagar.fornecedor.trim()) {
      toast({ title: 'Informe fornecedor/credor e valor maior que zero', variant: 'destructive' });
      return;
    }

    const novas = gerarParcelasContaPagar({
      tipo: formPagar.tipo,
      categoria: formPagar.categoria,
      fornecedor: formPagar.fornecedor,
      numero_nota: formPagar.numero_nota,
      descricao: formPagar.descricao || (formPagar.tipo === 'compra' ? `Nota de Compra ${formPagar.numero_nota}` : formPagar.categoria),
      valorTotal: valorNum,
      parcelas: Number(formPagar.parcelas) || 1,
      primeiroVencimento: formPagar.primeiroVencimento,
      intervaloDias: Number(formPagar.intervaloDias) || 30,
      linha_digitavel: formPagar.linha_digitavel,
      statusInicial: formPagar.statusInicial,
      dataPagamento: formPagar.dataPagamento,
      parcelasPagas: parcelasPagasManual ?? undefined,
    });

    const novasDespesas =
      formPagar.tipo === 'compra'
        ? gerarDespesasAcessoriaCompra({
            fornecedor: formPagar.fornecedor,
            numero_nota: formPagar.numero_nota,
            despesas: despesasDraftToInputs(despesasCompra, parseNum),
          })
        : [];

    const todosNovos = [...novas, ...novasDespesas];
    const qtdPagos = todosNovos.filter((item) => item.status === 'pago').length;
    const qtdEmAberto = todosNovos.length - qtdPagos;

    await inserirContasMutation.mutateAsync(todosNovos);
    toast({
      title: `${todosNovos.length} lançamento(s) salvo(s)!`,
      description: `${formPagar.tipo === 'compra' ? 'Nota de Compra' : 'Conta de Consumo'} · ${qtdPagos} pago(s), ${qtdEmAberto} em aberto${novasDespesas.length > 0 ? ` (${novasDespesas.length} despesa(s) acessória(s))` : ''}`,
    });
    setFormPagar({
      tipo: formPagar.tipo,
      categoria: formPagar.tipo === 'compra' ? CATEGORIAS_COMPRA[0] : CATEGORIAS_CONSUMO[0],
      fornecedor: '',
      numero_nota: '',
      descricao: '',
      valorTotal: '',
      parcelas: '1',
      primeiroVencimento: addDaysIsoDate(hoje, 30),
      intervaloDias: '30',
      linha_digitavel: '',
      statusInicial: 'pendente',
      dataPagamento: hoje,
    });
    setParcelasPagasManual(null);
    setDespesasCompra(createEmptyDespesasCompraDraft(hoje));
    setShowFormPagar(false);
  };

  const handleMarcarPagoConta = async (id: string, pagar: boolean) => {
    if (!isAdmin) return;
    const target = contasPagar.find((c) => c.id === id);
    if (!target) return;
    const dataPag = pagar ? dataPagamentoCustom[id] || hoje : null;
    const nextStatus: StatusBoleto = pagar ? 'pago' : calcularStatusEfetivo('pendente', target.data_vencimento);
    await atualizarContaMutation.mutateAsync({ id, patch: { status: nextStatus, data_pagamento: dataPag } });
    toast({ title: pagar ? `Pagamento registrado em ${fmtDate(dataPag)}` : 'Baixa de pagamento desfeita' });
  };

  const handleAlterarDataPagamentoConta = async (id: string, novaData: string) => {
    if (!isAdmin || !novaData) return;
    setDataPagamentoCustom((prev) => ({ ...prev, [id]: novaData }));
    const target = contasPagar.find((c) => c.id === id);
    if (target && target.status === 'pago') {
      await atualizarContaMutation.mutateAsync({ id, patch: { data_pagamento: novaData } });
      toast({ title: `Data de pagamento atualizada para ${fmtDate(novaData)}` });
    }
  };

  const handleExcluirConta = async (id: string) => {
    if (!isAdmin || !confirm('Excluir este lançamento/boleto?')) return;
    await excluirContaMutation.mutateAsync(id);
    toast({ title: 'Lançamento removido.' });
  };

  // Handlers Boletos Clientes
  const handleSelecionarClienteBoleto = (clienteId: string) => {
    const cli = clientesLista.find((c) => c.id === clienteId);
    if (!cli) {
      setFormBoleto((prev) => ({ ...prev, cliente_id: '' }));
      return;
    }
    setFormBoleto((prev) => ({
      ...prev,
      cliente_id: cli.id,
      cliente_nome: cli.nome,
      cliente_documento: cli.cpf_cnpj || '',
      cliente_email: cli.email || '',
      cliente_telefone: cli.whatsapp || cli.telefone || '',
    }));
  };

  const previewTaxaBoleto = useMemo(() => {
    return calcularTaxaPagamento(parseNum(formBoleto.valor_bruto), 'boleto', configFin);
  }, [formBoleto.valor_bruto, configFin]);

  const handleGerarBoletoCliente = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!configFin.gerador_boleto_ativo) {
      toast({
        title: 'Gerador de boletos desativado',
        description: 'Ative o gerador na aba "Gateway & Taxas" para emitir boletos.',
        variant: 'destructive',
      });
      return;
    }
    const valorNum = parseNum(formBoleto.valor_bruto);
    if (!formBoleto.cliente_nome.trim() || valorNum <= 0) {
      toast({ title: 'Informe o cliente e um valor maior que zero', variant: 'destructive' });
      return;
    }

    setGerandoBoleto(true);
    try {
      const { boleto, gatewayAviso } = await gerarBoletoParaCliente(
        {
          cliente_id: formBoleto.cliente_id || null,
          cliente_nome: formBoleto.cliente_nome,
          cliente_documento: formBoleto.cliente_documento,
          cliente_email: formBoleto.cliente_email,
          cliente_telefone: formBoleto.cliente_telefone,
          referencia: formBoleto.referencia,
          descricao: formBoleto.descricao || 'Venda de Peças / Serviços',
          valor_bruto: valorNum,
          data_vencimento: formBoleto.data_vencimento,
        },
        configFin,
      );

      const savedBoleto = await inserirBoletoMutation.mutateAsync(boleto);
      setBoletoModal(savedBoleto);
      toast({
        title: `Boleto ${savedBoleto.referencia} gerado!`,
        description: gatewayAviso || `Líquido após taxa: ${fmt(savedBoleto.valor_liquido)}`,
      });
      setFormBoleto({
        cliente_id: '',
        cliente_nome: '',
        cliente_documento: '',
        cliente_email: '',
        cliente_telefone: '',
        referencia: '',
        descricao: '',
        valor_bruto: '',
        data_vencimento: addDaysIsoDate(hoje, 7),
      });
    } finally {
      setGerandoBoleto(false);
    }
  };

  const handleMarcarPagoBoletoCliente = async (id: string, pagar: boolean) => {
    if (!isAdmin) return;
    const target = boletosClientes.find((b) => b.id === id);
    if (!target) return;
    const dataPag = pagar ? hoje : null;
    const nextStatus: StatusBoleto = pagar ? 'pago' : calcularStatusEfetivo('pendente', target.data_vencimento);
    await atualizarBoletoMutation.mutateAsync({ id, patch: { status: nextStatus, data_pagamento: dataPag } });
    toast({ title: pagar ? 'Boleto de cliente marcado como pago!' : 'Baixa desfeita' });
  };

  const handleExcluirBoletoCliente = async (id: string) => {
    if (!isAdmin || !confirm('Excluir este boleto de cliente?')) return;
    await excluirBoletoMutation.mutateAsync(id);
    toast({ title: 'Boleto removido.' });
  };

  // KPIs & filtros
  const contasFiltradas = useMemo(() => {
    return filtrarContasPagar(
      contasPagar,
      {
        tipo: filtroTipoPagar,
        categoria: filtroCategoriaPagar,
        status: filtroStatusPagar,
        busca: buscaPagar,
      },
      hoje,
    );
  }, [contasPagar, filtroTipoPagar, filtroCategoriaPagar, filtroStatusPagar, buscaPagar, hoje]);

  const resumoFiltrado = useMemo(() => resumirContasPagar(contasFiltradas, hoje), [contasFiltradas, hoje]);

  const temFiltroPagarAtivo =
    filtroTipoPagar !== 'todos' ||
    filtroCategoriaPagar !== 'todas' ||
    filtroStatusPagar !== 'todos' ||
    buscaPagar.trim() !== '';

  const boletosFiltrados = useMemo(() => {
    const q = buscaBoleto.trim().toLowerCase();
    return boletosClientes
      .map((b) => ({ ...b, status: calcularStatusEfetivo(b.status, b.data_vencimento, hoje) }))
      .filter((b) => {
        if (filtroStatusBoleto !== 'todos' && b.status !== filtroStatusBoleto) return false;
        if (q) {
          const alvo = `${b.cliente_nome} ${b.referencia} ${b.descricao} ${b.nosso_numero}`.toLowerCase();
          if (!alvo.includes(q)) return false;
        }
        return true;
      });
  }, [boletosClientes, filtroStatusBoleto, buscaBoleto, hoje]);

  const resumoPagar = useMemo(() => {
    let pendente = 0;
    let vencidoValor = 0;
    let vencidoQtd = 0;
    let pago = 0;
    for (const c of contasPagar) {
      const st = calcularStatusEfetivo(c.status, c.data_vencimento, hoje);
      if (st === 'pago') pago += Number(c.valor || 0);
      else if (st === 'vencido') {
        pendente += Number(c.valor || 0);
        vencidoValor += Number(c.valor || 0);
        vencidoQtd += 1;
      } else if (st === 'pendente') {
        pendente += Number(c.valor || 0);
      }
    }
    return { pendente, vencidoValor, vencidoQtd, pago };
  }, [contasPagar, hoje]);

  const resumoBoletos = useMemo(() => {
    let aReceber = 0;
    let recebido = 0;
    let recebidoQtd = 0;
    for (const b of boletosClientes) {
      const st = calcularStatusEfetivo(b.status, b.data_vencimento, hoje);
      if (st === 'pago') {
        recebido += Number(b.valor_liquido || b.valor_bruto || 0);
        recebidoQtd += 1;
      } else if (st !== 'cancelado') {
        aReceber += Number(b.valor_bruto || 0);
      }
    }
    return { aReceber, recebido, recebidoQtd };
  }, [boletosClientes, hoje]);

  // Dados Comissões / Vendas
  const vendas = vendasData?.vendas ?? [];
  const profileMap = vendasData?.profileMap ?? new Map<string, string>();
  const comissaoPercentual = vendasData?.comissaoPercentual ?? DEFAULT_COMISSAO;

  const vendedorMap = new Map<string, VendedorStats>();
  let totalFaturamento = 0;
  let totalTaxasEstimadas = 0;

  for (const v of vendas) {
    const val = Number(v.total || 0);
    totalFaturamento += val;
    const formaKey = mapearFormaPagamentoParaTaxa(v.forma_pagamento);
    const fee = calcularTaxaPagamento(val, formaKey, configFin);
    totalTaxasEstimadas += fee.taxaValor;

    const key = v.created_by ?? 'desconhecido';
    const nome = v.created_by ? profileMap.get(v.created_by) ?? 'Sem nome' : 'Desconhecido';
    const existing = vendedorMap.get(key);
    if (existing) {
      existing.qtdVendas += 1;
      existing.totalFaturamento += val;
      existing.comissao += (val * comissaoPercentual) / 100;
    } else {
      vendedorMap.set(key, {
        nome,
        userId: key,
        qtdVendas: 1,
        totalFaturamento: val,
        comissao: (val * comissaoPercentual) / 100,
      });
    }
  }
  const vendedores = Array.from(vendedorMap.values()).sort((a, b) => b.totalFaturamento - a.totalFaturamento);
  const totalComissoes = vendedores.reduce((s, v) => s + v.comissao, 0);
  const faturamentoLiquido = Math.max(0, totalFaturamento - totalTaxasEstimadas);
  const faturamentoPorForma = useMemo(
    () => resumirFaturamentoPorFormaPagamento(vendas),
    [vendas],
  );

  const inputClass =
    'w-full rounded-lg border bg-background px-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary';

  const isLoading = loadingVendas || loadingContas || loadingBoletos || loadingConfig;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Administração Financeira</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Notas de compra e consumo, boletos com baixa, gerador para clientes, gateway e taxas de pagamento
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border font-semibold',
              configFin.gerador_boleto_ativo
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                : 'bg-muted text-muted-foreground border-border',
            )}
          >
            <Power size={13} />
            Gerador de Boletos: {configFin.gerador_boleto_ativo ? `Ativo (${GATEWAY_LABELS[configFin.gateway]})` : 'Desativado'}
          </span>
        </div>
      </div>

      {!isAdmin && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-5 py-3.5 flex items-center gap-3">
          <Lock size={16} className="text-destructive flex-shrink-0" />
          <p className="text-sm text-destructive font-medium">
            Modo leitura: apenas Administradores podem lançar boletos, dar baixa de pagamentos ou alterar gateway/taxas.
          </p>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="kpi-card">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">Boletos a Pagar</p>
              <p className="text-2xl font-bold">{fmt(resumoPagar.pendente)}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {resumoPagar.vencidoQtd > 0 ? (
                  <span className="text-destructive font-semibold">
                    {resumoPagar.vencidoQtd} vencido(s) ({fmt(resumoPagar.vencidoValor)})
                  </span>
                ) : (
                  'Nenhum boleto vencido'
                )}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 flex-shrink-0">
              <FileText size={18} className="text-amber-600" />
            </div>
          </div>
        </div>

        <div className="kpi-card">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">Total Pago (Notas)</p>
              <p className="text-2xl font-bold text-emerald-600">{fmt(resumoPagar.pago)}</p>
              <p className="text-xs text-muted-foreground mt-1">Compras & consumo quitados</p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 flex-shrink-0">
              <CheckCircle2 size={18} className="text-emerald-600" />
            </div>
          </div>
        </div>

        <div className="kpi-card">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">Boletos Clientes</p>
              <p className="text-2xl font-bold">{fmt(resumoBoletos.aReceber)}</p>
              <p className="text-xs text-muted-foreground mt-1">
                Recebido líquido: {fmt(resumoBoletos.recebido)} ({resumoBoletos.recebidoQtd})
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 flex-shrink-0">
              <Barcode size={18} className="text-primary" />
            </div>
          </div>
        </div>

        <div className="kpi-card">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">Faturamento Vendas</p>
              <p className="text-2xl font-bold">{fmt(totalFaturamento)}</p>
              <p className="text-xs text-muted-foreground mt-1">
                Líquido est.: {fmt(faturamentoLiquido)} (taxas {fmt(totalTaxasEstimadas)})
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 flex-shrink-0">
              <DollarSign size={18} className="text-primary" />
            </div>
          </div>
        </div>
      </div>

      {/* Navegação por Abas */}
      <div className="flex flex-wrap gap-2 border-b pb-2">
        {[
          { id: 'pagar', label: 'Contas a Pagar (Compras & Consumo)', icon: FileText },
          { id: 'boletos', label: 'Boletos Clientes', icon: Barcode },
          { id: 'gateway', label: 'Gateway & Taxas', icon: Settings2 },
          { id: 'comissoes', label: 'Vendas & Comissões', icon: Award },
        ].map(({ id, label, icon: Icon }) => {
          const active = aba === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setAba(id as AbaFinanceiro)}
              className={cn(
                'inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all border',
                active
                  ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                  : 'bg-card text-muted-foreground border-border hover:text-foreground hover:bg-muted/40',
              )}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : (
        <>
          {/* ABA 1: CONTAS A PAGAR (COMPRAS & CONSUMO) */}
          {aba === 'pagar' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3.5 shadow-sm">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                  <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <input
                      value={buscaPagar}
                      onChange={(e) => setBuscaPagar(e.target.value)}
                      placeholder="Buscar fornecedor, nota ou descrição..."
                      className="w-full rounded-lg border bg-background pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                  </div>
                  <select
                    aria-label="Filtrar por tipo"
                    value={filtroTipoPagar}
                    onChange={(e) => setFiltroTipoPagar(e.target.value as 'todos' | TipoNotaFinanceira)}
                    className="rounded-lg border bg-background px-2.5 py-1.5 text-xs font-medium"
                  >
                    <option value="todos">Tipo: Todos</option>
                    <option value="compra">Notas de Compra</option>
                    <option value="consumo">Notas de Consumo</option>
                  </select>
                  <select
                    aria-label="Filtrar por categoria"
                    value={filtroCategoriaPagar}
                    onChange={(e) => setFiltroCategoriaPagar(e.target.value)}
                    className="rounded-lg border bg-background px-2.5 py-1.5 text-xs font-medium max-w-[260px]"
                  >
                    <option value="todas">Categoria: Todas</option>
                    <option value={FILTRO_DESPESAS_COMPRA}>Despesas da Compra (Frete / Custas / Outras)</option>
                    <optgroup label="Compra">
                      {CATEGORIAS_COMPRA.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Consumo">
                      {CATEGORIAS_CONSUMO.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  <select
                    aria-label="Filtrar por status"
                    value={filtroStatusPagar}
                    onChange={(e) => setFiltroStatusPagar(e.target.value as FiltroStatusContaPagar)}
                    className="rounded-lg border bg-background px-2.5 py-1.5 text-xs font-medium"
                  >
                    <option value="todos">Status: Todos</option>
                    <option value="em_aberto">Não pagos (Em aberto)</option>
                    <option value="pendente">A vencer</option>
                    <option value="vencido">Vencidos</option>
                    <option value="pago">Pagos</option>
                  </select>
                  {temFiltroPagarAtivo && (
                    <button
                      type="button"
                      onClick={() => {
                        setFiltroTipoPagar('todos');
                        setFiltroCategoriaPagar('todas');
                        setFiltroStatusPagar('todos');
                        setBuscaPagar('');
                      }}
                      className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted"
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setShowFormPagar((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm"
                    style={{ background: 'hsl(var(--primary))' }}
                  >
                    <Plus size={15} />
                    {showFormPagar ? 'Fechar Lançamento' : 'Lançar Nota / Boletos'}
                  </button>
                )}
              </div>

              {/* Formulário Lançar Nota de Compra / Consumo */}
              {isAdmin && showFormPagar && (
                <form onSubmit={handleLancarContaPagar} className="rounded-xl border bg-card p-4 shadow-sm space-y-4">
                  <div className="flex items-center justify-between border-b pb-2">
                    <h3 className="font-bold text-sm flex items-center gap-2">
                      <Calendar size={15} className="text-primary" />
                      Novo Lançamento Financeiro (Boletos / Parcelas)
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Tipo de Nota</label>
                      <select
                        value={formPagar.tipo}
                        onChange={(e) => {
                          const tipo = e.target.value as TipoNotaFinanceira;
                          setFormPagar((prev) => ({
                            ...prev,
                            tipo,
                            categoria: tipo === 'compra' ? CATEGORIAS_COMPRA[0] : CATEGORIAS_CONSUMO[0],
                          }));
                        }}
                        className={inputClass}
                      >
                        <option value="compra">Nota de Compra (Mercadoria)</option>
                        <option value="consumo">Nota de Consumo (Despesa)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Categoria</label>
                      <select
                        value={formPagar.categoria}
                        onChange={(e) => setFormPagar((prev) => ({ ...prev, categoria: e.target.value }))}
                        className={inputClass}
                      >
                        {(formPagar.tipo === 'compra' ? CATEGORIAS_COMPRA : CATEGORIAS_CONSUMO).map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        Fornecedor / Credor *
                      </label>
                      <input
                        value={formPagar.fornecedor}
                        onChange={(e) => setFormPagar((prev) => ({ ...prev, fornecedor: e.target.value }))}
                        placeholder="Ex: DPK, Energisa, Águas Guariroba..."
                        className={inputClass}
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Nº Nota / Doc.</label>
                      <input
                        value={formPagar.numero_nota}
                        onChange={(e) => setFormPagar((prev) => ({ ...prev, numero_nota: e.target.value }))}
                        placeholder="Ex: 241332"
                        className={inputClass}
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Descrição</label>
                      <input
                        value={formPagar.descricao}
                        onChange={(e) => setFormPagar((prev) => ({ ...prev, descricao: e.target.value }))}
                        placeholder="Ex: Compra de pastilhas e filtros / Conta de energia mês 11"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Valor Total (R$) *</label>
                      <input
                        value={formPagar.valorTotal}
                        onChange={(e) => setFormPagar((prev) => ({ ...prev, valorTotal: e.target.value }))}
                        placeholder="0,00"
                        className={inputClass}
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Qtd. Boletos / Parcelas</label>
                      <input
                        type="number"
                        min={1}
                        max={24}
                        value={formPagar.parcelas}
                        onChange={(e) => setFormPagar((prev) => ({ ...prev, parcelas: e.target.value }))}
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">1º Vencimento</label>
                      <input
                        type="date"
                        value={formPagar.primeiroVencimento}
                        onChange={(e) => setFormPagar((prev) => ({ ...prev, primeiroVencimento: e.target.value }))}
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">Intervalo (dias)</label>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={formPagar.intervaloDias}
                        onChange={(e) => setFormPagar((prev) => ({ ...prev, intervaloDias: e.target.value }))}
                        className={inputClass}
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        Linha Digitável / Código de Barras (opcional)
                      </label>
                      <input
                        value={formPagar.linha_digitavel}
                        onChange={(e) => setFormPagar((prev) => ({ ...prev, linha_digitavel: e.target.value }))}
                        placeholder="Cole o código de barras do 1º boleto"
                        className={cn(inputClass, 'font-mono')}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 border-t border-border/60">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        Situação inicial da nota / parcelas
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setFormPagar((prev) => ({ ...prev, statusInicial: 'pendente' }));
                            setParcelasPagasManual(null);
                          }}
                          className={cn(
                            'rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors',
                            formPagar.statusInicial === 'pendente' && parcelasPagasManual === null
                              ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-400'
                              : 'border-border bg-background text-muted-foreground hover:text-foreground',
                          )}
                        >
                          Não pago (Em aberto)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFormPagar((prev) => ({ ...prev, statusInicial: 'pago' }));
                            setParcelasPagasManual(null);
                          }}
                          className={cn(
                            'rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors',
                            formPagar.statusInicial === 'pago' && parcelasPagasManual === null
                              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                              : 'border-border bg-background text-muted-foreground hover:text-foreground',
                          )}
                        >
                          Já pago
                        </button>
                      </div>
                    </div>

                    {temParcelaPagaManual && (
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                          Data do pagamento
                        </label>
                        <input
                          type="date"
                          value={formPagar.dataPagamento}
                          onChange={(e) => setFormPagar((prev) => ({ ...prev, dataPagamento: e.target.value }))}
                          className={inputClass}
                        />
                      </div>
                    )}
                  </div>

                  {previewParcelas.length > 0 && (
                    <div className="rounded-lg border bg-muted/30 p-3 space-y-1.5">
                      <p className="text-[11px] font-bold uppercase text-muted-foreground">
                        Prévia dos {previewParcelas.length} boleto(s) — clique para marcar Pago / Não pago:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {previewParcelas.map((p) => {
                          const paga = p.status === 'pago';
                          return (
                            <button
                              key={p.parcela_numero}
                              type="button"
                              onClick={() => toggleParcelaPagaManual(p.parcela_numero)}
                              className={cn(
                                'px-2.5 py-1 rounded-md border text-xs transition-colors',
                                paga
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-800 dark:text-emerald-300'
                                  : 'bg-background border-border text-foreground hover:border-amber-500/50',
                              )}
                              title="Clique para alternar entre Pago e Não pago"
                            >
                              {p.parcela_numero}/{p.parcela_total} · {fmtDate(p.data_vencimento)} ·{' '}
                              <strong>{fmt(p.valor)}</strong> ·{' '}
                              <span className={paga ? 'font-bold text-emerald-700 dark:text-emerald-400' : 'font-semibold text-amber-700 dark:text-amber-400'}>
                                {paga ? 'Pago' : 'Não pago'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {formPagar.tipo === 'compra' && (
                    <DespesasCompraFields value={despesasCompra} onChange={setDespesasCompra} />
                  )}

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowFormPagar(false)}
                      className="px-4 py-2 rounded-lg border text-xs font-semibold hover:bg-muted"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={salvarContasMutation.isPending}
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg text-xs font-bold text-white"
                      style={{ background: 'hsl(var(--primary))' }}
                    >
                      {salvarContasMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                      Salvar Lançamentos no Financeiro
                    </button>
                  </div>
                </form>
              )}

              {/* Faixa de resumo filtrado */}
              {contasPagar.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-xl border bg-muted/20 px-4 py-2.5 text-xs">
                  <span className="font-semibold text-muted-foreground">
                    Exibindo <strong className="text-foreground">{resumoFiltrado.qtdTotal}</strong> lançamento(s)
                  </span>
                  <span>
                    Total filtrado: <strong>{fmt(resumoFiltrado.total)}</strong>
                  </span>
                  <span className="text-emerald-700 dark:text-emerald-400">
                    Pago: <strong>{fmt(resumoFiltrado.pago)}</strong> ({resumoFiltrado.qtdPago})
                  </span>
                  <span className={resumoFiltrado.vencidoQtd > 0 ? 'text-destructive' : 'text-amber-700 dark:text-amber-400'}>
                    Não pago: <strong>{fmt(resumoFiltrado.emAberto)}</strong> ({resumoFiltrado.qtdEmAberto})
                    {resumoFiltrado.vencidoQtd > 0 ? ` · ${resumoFiltrado.vencidoQtd} vencido(s)` : ''}
                  </span>
                </div>
              )}

              {/* Tabela de Boletos a Pagar */}
              {!contasFiltradas.length ? (
                <div className="rounded-xl border bg-card shadow-sm py-14 text-center">
                  <FileText size={38} className="mx-auto mb-2.5 text-muted-foreground/30" />
                  <p className="font-semibold text-muted-foreground">Nenhum boleto ou nota lançado</p>
                  <p className="text-xs text-muted-foreground/70 mt-1">
                    Lance notas de compra/consumo acima ou importe uma NF-e para gerar os boletos automaticamente.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Tipo</th>
                          <th>Fornecedor / Descrição</th>
                          <th>Parcela</th>
                          <th>Vencimento</th>
                          <th>Valor</th>
                          <th>Status</th>
                          <th>Data Pagamento</th>
                          {isAdmin && <th className="text-right">Ações</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {contasFiltradas.map((c) => {
                          const inputData = dataPagamentoCustom[c.id] || c.data_pagamento || hoje;
                          return (
                            <tr key={c.id}>
                              <td>
                                <span
                                  className={cn(
                                    'inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold',
                                    c.tipo === 'compra'
                                      ? 'bg-blue-500/10 text-blue-700 dark:text-blue-400'
                                      : 'bg-purple-500/10 text-purple-700 dark:text-purple-400',
                                  )}
                                >
                                  {c.tipo === 'compra' ? 'Compra' : 'Consumo'}
                                </span>
                                <p className="text-[10px] text-muted-foreground mt-0.5">{c.categoria}</p>
                              </td>
                              <td>
                                <p className="font-semibold text-xs sm:text-sm">{c.fornecedor}</p>
                                <p className="text-[11px] text-muted-foreground">
                                  {c.descricao}
                                  {c.numero_nota ? ` · NF ${c.numero_nota}` : ''}
                                </p>
                              </td>
                              <td className="text-xs font-mono">
                                {c.parcela_numero}/{c.parcela_total}
                              </td>
                              <td className={cn('text-xs font-semibold', c.status === 'vencido' && 'text-destructive')}>
                                {fmtDate(c.data_vencimento)}
                              </td>
                              <td className="font-bold text-xs sm:text-sm">{fmt(c.valor)}</td>
                              <td>
                                <StatusBadge status={c.status} />
                              </td>
                              <td>
                                {isAdmin ? (
                                  <input
                                    type="date"
                                    value={c.status === 'pago' ? c.data_pagamento || hoje : inputData}
                                    onChange={(e) => void handleAlterarDataPagamentoConta(c.id, e.target.value)}
                                    className="rounded-md border bg-background px-2 py-1 text-xs"
                                    title="Selecione a data de pagamento"
                                  />
                                ) : (
                                  <span className="text-xs text-muted-foreground">{fmtDate(c.data_pagamento)}</span>
                                )}
                              </td>
                              {isAdmin && (
                                <td className="text-right">
                                  <div className="flex items-center justify-end gap-1.5">
                                    {c.status !== 'pago' ? (
                                      <button
                                        type="button"
                                        onClick={() => void handleMarcarPagoConta(c.id, true)}
                                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-semibold"
                                        title="Marcar boleto como pago na data informada"
                                      >
                                        <CheckCircle2 size={12} /> Marcar Pago
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => void handleMarcarPagoConta(c.id, false)}
                                        className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                                        title="Desfazer baixa"
                                      >
                                        <Undo2 size={12} /> Estornar
                                      </button>
                                    )}
                                    {c.linha_digitavel && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          navigator.clipboard.writeText(c.linha_digitavel);
                                          toast({ title: 'Linha digitável copiada!' });
                                        }}
                                        className="p-1.5 rounded-lg border hover:bg-muted text-muted-foreground"
                                        title="Copiar linha digitável"
                                      >
                                        <Copy size={12} />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => void handleExcluirConta(c.id)}
                                      className="p-1.5 rounded-lg border hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                                      title="Excluir"
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </div>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ABA 2: BOLETOS PARA CLIENTES */}
          {aba === 'boletos' && (
            <div className="space-y-4">
              {/* Banner status do gerador */}
              <div
                className={cn(
                  'rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3',
                  configFin.gerador_boleto_ativo
                    ? 'bg-emerald-500/5 border-emerald-500/30'
                    : 'bg-amber-500/10 border-amber-500/30',
                )}
              >
                <div className="flex items-center gap-2.5 text-xs">
                  {configFin.gerador_boleto_ativo ? (
                    <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle size={16} className="text-amber-600 shrink-0" />
                  )}
                  <div>
                    <p className="font-bold text-foreground">
                      {configFin.gerador_boleto_ativo
                        ? `Gerador de Boletos Ativo · Gateway: ${GATEWAY_LABELS[configFin.gateway]}`
                        : 'Gerador de Boletos Desativado'}
                    </p>
                    <p className="text-muted-foreground">
                      Taxa de emissão configurada: {fmt(configFin.taxa_boleto_fixa)} + {configFin.taxa_boleto_pct}% sobre o valor
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAba('gateway')}
                  className="px-3 py-1.5 rounded-lg border bg-background text-xs font-semibold hover:bg-muted flex items-center gap-1.5"
                >
                  <Settings2 size={13} /> Configurar Gateway & Taxas
                </button>
              </div>

              {/* Formulário de Emissão de Boleto para Cliente */}
              {isAdmin && (
                <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowFormBoleto((v) => !v)}
                    className="w-full px-4 py-3 border-b bg-muted/20 flex items-center justify-between text-left"
                  >
                    <span className="font-bold text-sm flex items-center gap-2">
                      <Barcode size={16} className="text-primary" />
                      Gerar Novo Boleto para Cliente
                    </span>
                    <span className="text-xs text-primary font-semibold">
                      {showFormBoleto ? 'Ocultar' : 'Expandir'}
                    </span>
                  </button>

                  {showFormBoleto && (
                    <form onSubmit={handleGerarBoletoCliente} className="p-4 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                            Selecionar Cliente Cadastrado
                          </label>
                          <select
                            value={formBoleto.cliente_id}
                            onChange={(e) => handleSelecionarClienteBoleto(e.target.value)}
                            className={inputClass}
                          >
                            <option value="">-- Digitar manualmente ou escolher --</option>
                            {clientesLista.map((cli) => (
                              <option key={cli.id} value={cli.id}>
                                {cli.nome} {cli.cpf_cnpj ? `(${cli.cpf_cnpj})` : ''}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                            Nome do Cliente *
                          </label>
                          <input
                            value={formBoleto.cliente_nome}
                            onChange={(e) => setFormBoleto((prev) => ({ ...prev, cliente_nome: e.target.value }))}
                            placeholder="Nome / Razão Social"
                            className={inputClass}
                            required
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                            CPF / CNPJ
                          </label>
                          <input
                            value={formBoleto.cliente_documento}
                            onChange={(e) => setFormBoleto((prev) => ({ ...prev, cliente_documento: e.target.value }))}
                            placeholder="000.000.000-00"
                            className={inputClass}
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                            WhatsApp / Telefone
                          </label>
                          <input
                            value={formBoleto.cliente_telefone}
                            onChange={(e) => setFormBoleto((prev) => ({ ...prev, cliente_telefone: e.target.value }))}
                            placeholder="(67) 99999-9999"
                            className={inputClass}
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                            Valor do Boleto (R$) *
                          </label>
                          <input
                            value={formBoleto.valor_bruto}
                            onChange={(e) => setFormBoleto((prev) => ({ ...prev, valor_bruto: e.target.value }))}
                            placeholder="0,00"
                            className={inputClass}
                            required
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                            Data de Vencimento *
                          </label>
                          <input
                            type="date"
                            value={formBoleto.data_vencimento}
                            onChange={(e) => setFormBoleto((prev) => ({ ...prev, data_vencimento: e.target.value }))}
                            className={inputClass}
                            required
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                            Referência / Nº Pedido
                          </label>
                          <input
                            value={formBoleto.referencia}
                            onChange={(e) => setFormBoleto((prev) => ({ ...prev, referencia: e.target.value }))}
                            placeholder="Ex: VDA-2026-0010"
                            className={inputClass}
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                            E-mail do Pagador
                          </label>
                          <input
                            type="email"
                            value={formBoleto.cliente_email}
                            onChange={(e) => setFormBoleto((prev) => ({ ...prev, cliente_email: e.target.value }))}
                            placeholder="cliente@email.com"
                            className={inputClass}
                          />
                        </div>

                        <div className="sm:col-span-2 lg:col-span-4">
                          <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                            Descrição / Referente a
                          </label>
                          <input
                            value={formBoleto.descricao}
                            onChange={(e) => setFormBoleto((prev) => ({ ...prev, descricao: e.target.value }))}
                            placeholder="Ex: Peças automotivas — Orçamento #102"
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3.5 py-2.5 text-xs">
                        <div className="flex flex-wrap items-center gap-4">
                          <span>
                            Valor Cobrado: <strong>{fmt(previewTaxaBoleto.valorBruto)}</strong>
                          </span>
                          <span>
                            Taxa Gateway: <strong className="text-amber-600">-{fmt(previewTaxaBoleto.taxaValor)}</strong>
                          </span>
                          <span>
                            Líquido a Receber:{' '}
                            <strong className="text-emerald-600 text-sm">{fmt(previewTaxaBoleto.valorLiquido)}</strong>
                          </span>
                        </div>

                        <button
                          type="submit"
                          disabled={gerandoBoleto || !configFin.gerador_boleto_ativo}
                          className="inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold text-white disabled:opacity-50"
                          style={{ background: 'hsl(var(--primary))' }}
                        >
                          {gerandoBoleto ? <Loader2 size={14} className="animate-spin" /> : <Barcode size={14} />}
                          Gerar Boleto do Cliente
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* Filtro e lista de boletos emitidos */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px] max-w-xs">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    value={buscaBoleto}
                    onChange={(e) => setBuscaBoleto(e.target.value)}
                    placeholder="Buscar cliente, referência ou nosso nº..."
                    className="w-full rounded-lg border bg-background pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>
                <select
                  value={filtroStatusBoleto}
                  onChange={(e) => setFiltroStatusBoleto(e.target.value as any)}
                  className="rounded-lg border bg-background px-2.5 py-1.5 text-xs font-medium"
                >
                  <option value="todos">Status: Todos</option>
                  <option value="pendente">A vencer</option>
                  <option value="vencido">Vencidos</option>
                  <option value="pago">Pagos</option>
                </select>
              </div>

              {!boletosFiltrados.length ? (
                <div className="rounded-xl border bg-card shadow-sm py-14 text-center">
                  <Users size={38} className="mx-auto mb-2.5 text-muted-foreground/30" />
                  <p className="font-semibold text-muted-foreground">Nenhum boleto emitido para clientes ainda</p>
                  <p className="text-xs text-muted-foreground/70 mt-1">
                    Preencha os dados acima para emitir boletos conectados ao gateway de pagamento.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Referência</th>
                          <th>Cliente</th>
                          <th>Vencimento</th>
                          <th>Valor</th>
                          <th>Taxa / Líquido</th>
                          <th>Status</th>
                          <th>Pago em</th>
                          <th className="text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody>
                        {boletosFiltrados.map((b) => (
                          <tr key={b.id}>
                            <td>
                              <span className="font-mono text-xs font-bold text-primary">{b.referencia}</span>
                              <p className="text-[10px] text-muted-foreground font-mono">NN: {b.nosso_numero}</p>
                            </td>
                            <td>
                              <p className="font-semibold text-xs sm:text-sm">{b.cliente_nome}</p>
                              <p className="text-[11px] text-muted-foreground">{b.descricao}</p>
                            </td>
                            <td className={cn('text-xs font-semibold', b.status === 'vencido' && 'text-destructive')}>
                              {fmtDate(b.data_vencimento)}
                            </td>
                            <td className="font-bold text-xs sm:text-sm">{fmt(b.valor_bruto)}</td>
                            <td className="text-xs">
                              <span className="text-amber-600">-{fmt(b.taxa_valor)}</span>
                              <p className="font-semibold text-emerald-600">{fmt(b.valor_liquido)}</p>
                            </td>
                            <td>
                              <StatusBadge status={b.status} />
                            </td>
                            <td className="text-xs text-muted-foreground">{fmtDate(b.data_pagamento)}</td>
                            <td className="text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setBoletoModal(b)}
                                  className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold hover:bg-muted"
                                  title="Abrir / Imprimir / Enviar WhatsApp"
                                >
                                  <Barcode size={12} /> Boleto
                                </button>
                                {isAdmin && b.status !== 'pago' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleMarcarPagoBoletoCliente(b.id, true)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-semibold"
                                  >
                                    <CheckCircle2 size={12} /> Pago
                                  </button>
                                )}
                                {isAdmin && b.status === 'pago' && (
                                  <button
                                    type="button"
                                    onClick={() => void handleMarcarPagoBoletoCliente(b.id, false)}
                                    className="p-1.5 rounded-lg border text-muted-foreground hover:text-foreground"
                                    title="Estornar"
                                  >
                                    <Undo2 size={12} />
                                  </button>
                                )}
                                {isAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => void handleExcluirBoletoCliente(b.id)}
                                    className="p-1.5 rounded-lg border hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                                    title="Excluir"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ABA 3: GATEWAY DE PAGAMENTO & TAXAS */}
          {aba === 'gateway' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 space-y-4">
                <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
                  <div className="flex items-center justify-between border-b pb-3">
                    <div className="flex items-center gap-2">
                      <CreditCard size={18} className="text-primary" />
                      <div>
                        <h3 className="font-bold text-sm">Conexão com Sistema de Pagamento</h3>
                        <p className="text-xs text-muted-foreground">
                          Conecte seu gateway para ativar o gerador de boletos para clientes
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!isAdmin}
                      onClick={() =>
                        setCfgForm((prev) => ({
                          ...prev,
                          gerador_boleto_ativo: !prev.gerador_boleto_ativo,
                        }))
                      }
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all',
                        cfgForm.gerador_boleto_ativo
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-muted text-muted-foreground border-border',
                      )}
                    >
                      <Power size={13} />
                      {cfgForm.gerador_boleto_ativo ? 'Gerador Ativo' : 'Gerador Desativado'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        Gateway / Banco
                      </label>
                      <select
                        disabled={!isAdmin}
                        value={cfgForm.gateway}
                        onChange={(e) => setCfgForm((prev) => ({ ...prev, gateway: e.target.value as GatewayPagamento }))}
                        className={inputClass}
                      >
                        {Object.entries(GATEWAY_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        Ambiente
                      </label>
                      <select
                        disabled={!isAdmin}
                        value={cfgForm.ambiente}
                        onChange={(e) =>
                          setCfgForm((prev) => ({ ...prev, ambiente: e.target.value as 'producao' | 'sandbox' }))
                        }
                        className={inputClass}
                      >
                        <option value="producao">Produção (Validade Real)</option>
                        <option value="sandbox">Sandbox / Homologação (Testes)</option>
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        Access Token / API Key do Gateway
                      </label>
                      <div className="relative">
                        <input
                          disabled={!isAdmin}
                          type={showToken ? 'text' : 'password'}
                          value={cfgForm.access_token}
                          onChange={(e) => setCfgForm((prev) => ({ ...prev, access_token: e.target.value }))}
                          placeholder="APP_USR-... ou Chave API Asaas / Inter / PagBank"
                          className={cn(inputClass, 'pr-9 font-mono')}
                        />
                        <button
                          type="button"
                          onClick={() => setShowToken((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        >
                          {showToken ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        Client ID / Public Key
                      </label>
                      <input
                        disabled={!isAdmin}
                        value={cfgForm.client_id}
                        onChange={(e) => setCfgForm((prev) => ({ ...prev, client_id: e.target.value }))}
                        placeholder="Opcional"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        Chave PIX Recebimento
                      </label>
                      <input
                        disabled={!isAdmin}
                        value={cfgForm.chave_pix}
                        onChange={(e) => setCfgForm((prev) => ({ ...prev, chave_pix: e.target.value }))}
                        placeholder="CNPJ, E-mail ou Chave Aleatória"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        Nome Beneficiário (Boleto)
                      </label>
                      <input
                        disabled={!isAdmin}
                        value={cfgForm.beneficiario_nome}
                        onChange={(e) => setCfgForm((prev) => ({ ...prev, beneficiario_nome: e.target.value }))}
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        CNPJ Beneficiário
                      </label>
                      <input
                        disabled={!isAdmin}
                        value={cfgForm.beneficiario_cnpj}
                        onChange={(e) => setCfgForm((prev) => ({ ...prev, beneficiario_cnpj: e.target.value }))}
                        placeholder="00.000.000/0001-00"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        Multa por Atraso (%)
                      </label>
                      <input
                        disabled={!isAdmin}
                        type="number"
                        step="0.01"
                        value={cfgForm.multa_atraso_pct}
                        onChange={(e) => setCfgForm((prev) => ({ ...prev, multa_atraso_pct: Number(e.target.value) || 0 }))}
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        Juros ao Mês (%)
                      </label>
                      <input
                        disabled={!isAdmin}
                        type="number"
                        step="0.01"
                        value={cfgForm.juros_mensal_pct}
                        onChange={(e) => setCfgForm((prev) => ({ ...prev, juros_mensal_pct: Number(e.target.value) || 0 }))}
                        className={inputClass}
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        Instruções Impressas no Boleto
                      </label>
                      <input
                        disabled={!isAdmin}
                        value={cfgForm.instrucoes_boleto}
                        onChange={(e) => setCfgForm((prev) => ({ ...prev, instrucoes_boleto: e.target.value }))}
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>

                {/* Bloco Taxas de Pagamento */}
                <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
                  <div className="border-b pb-2">
                    <h3 className="font-bold text-sm flex items-center gap-2">
                      <DollarSign size={16} className="text-primary" />
                      Taxas de Pagamento (Boleto, PIX e Cartões)
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Defina as tarifas cobradas pelo seu gateway ou maquininha para cálculo automático do líquido recebido.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        Boleto Fixa (R$)
                      </label>
                      <input
                        disabled={!isAdmin}
                        type="number"
                        step="0.01"
                        value={cfgForm.taxa_boleto_fixa}
                        onChange={(e) => setCfgForm((prev) => ({ ...prev, taxa_boleto_fixa: Number(e.target.value) || 0 }))}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        Boleto (%)
                      </label>
                      <input
                        disabled={!isAdmin}
                        type="number"
                        step="0.01"
                        value={cfgForm.taxa_boleto_pct}
                        onChange={(e) => setCfgForm((prev) => ({ ...prev, taxa_boleto_pct: Number(e.target.value) || 0 }))}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        PIX (%)
                      </label>
                      <input
                        disabled={!isAdmin}
                        type="number"
                        step="0.01"
                        value={cfgForm.taxa_pix_pct}
                        onChange={(e) => setCfgForm((prev) => ({ ...prev, taxa_pix_pct: Number(e.target.value) || 0 }))}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        Cartão Débito (%)
                      </label>
                      <input
                        disabled={!isAdmin}
                        type="number"
                        step="0.01"
                        value={cfgForm.taxa_debito_pct}
                        onChange={(e) => setCfgForm((prev) => ({ ...prev, taxa_debito_pct: Number(e.target.value) || 0 }))}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        Crédito 1x (%)
                      </label>
                      <input
                        disabled={!isAdmin}
                        type="number"
                        step="0.01"
                        value={cfgForm.taxa_credito_1x_pct}
                        onChange={(e) => setCfgForm((prev) => ({ ...prev, taxa_credito_1x_pct: Number(e.target.value) || 0 }))}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        Crédito 2x–6x (%)
                      </label>
                      <input
                        disabled={!isAdmin}
                        type="number"
                        step="0.01"
                        value={cfgForm.taxa_credito_2_6x_pct}
                        onChange={(e) => setCfgForm((prev) => ({ ...prev, taxa_credito_2_6x_pct: Number(e.target.value) || 0 }))}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                        Crédito 7x–12x (%)
                      </label>
                      <input
                        disabled={!isAdmin}
                        type="number"
                        step="0.01"
                        value={cfgForm.taxa_credito_7_12x_pct}
                        onChange={(e) => setCfgForm((prev) => ({ ...prev, taxa_credito_7_12x_pct: Number(e.target.value) || 0 }))}
                        className={inputClass}
                      />
                    </div>
                  </div>

                  {isAdmin && (
                    <div className="flex justify-end pt-2">
                      <button
                        type="button"
                        disabled={salvarConfigMutation.isPending}
                        onClick={() => void salvarConfigMutation.mutateAsync(cfgForm)}
                        className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-white shadow-sm"
                        style={{ background: 'hsl(var(--primary))' }}
                      >
                        {salvarConfigMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                        Salvar Configurações de Gateway e Taxas
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Simulador de Taxas ao Vivo */}
              <div className="lg:col-span-5">
                <div className="rounded-xl border bg-card p-5 shadow-sm space-y-4 sticky top-4">
                  <div className="flex items-center gap-2 border-b pb-3">
                    <Calculator size={17} className="text-primary" />
                    <div>
                      <h3 className="font-bold text-sm">Simulador de Taxas de Pagamento</h3>
                      <p className="text-xs text-muted-foreground">Veja quanto cai líquido para cada modalidade</p>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                      Valor da Venda / Boleto (R$)
                    </label>
                    <input
                      value={simuladorValor}
                      onChange={(e) => setSimuladorValor(e.target.value)}
                      className={cn(inputClass, 'font-bold text-base')}
                    />
                  </div>

                  <div className="space-y-2 text-xs">
                    {[
                      { label: 'Boleto Bancário', forma: 'boleto' as const },
                      { label: 'PIX', forma: 'pix' as const },
                      { label: 'Cartão de Débito', forma: 'debito' as const },
                      { label: 'Crédito 1x', forma: 'credito_1x' as const },
                      { label: 'Crédito 2x a 6x', forma: 'credito_2_6x' as const },
                      { label: 'Crédito 7x a 12x', forma: 'credito_7_12x' as const },
                    ].map(({ label, forma }) => {
                      const sim = calcularTaxaPagamento(parseNum(simuladorValor), forma, cfgForm);
                      return (
                        <div key={forma} className="rounded-lg border bg-muted/20 px-3 py-2 flex items-center justify-between">
                          <div>
                            <p className="font-semibold text-foreground">{label}</p>
                            <p className="text-[11px] text-amber-600">
                              Taxa: -{fmt(sim.taxaValor)} ({sim.taxaPercentualEfetiva.toFixed(2)}%)
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-[10px] uppercase text-muted-foreground">Líquido</p>
                            <p className="font-bold text-emerald-600 text-sm">{fmt(sim.valorLiquido)}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ABA 4: VENDAS & COMISSÕES */}
          {aba === 'comissoes' && (
            <div className="space-y-4">
              {/* Resumo do Faturamento por Forma de Pagamento */}
              <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
                <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b">
                  <div className="flex items-center gap-2">
                    <CreditCard size={16} className="text-primary" />
                    <h2 className="font-semibold text-sm">Faturamento por Forma de Pagamento</h2>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Total: <strong className="text-foreground">{fmt(totalFaturamento)}</strong>
                  </span>
                </div>
                <div className="p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 gap-2.5">
                  {faturamentoPorForma.map((item) => (
                    <div key={item.key} className="rounded-xl border bg-muted/20 p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                          {item.label}
                        </span>
                        <span className="text-[10px] font-semibold text-primary">
                          {item.percentual.toFixed(0)}%
                        </span>
                      </div>
                      <p className="text-sm font-bold text-foreground truncate">{fmt(item.total)}</p>
                      <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${Math.min(100, item.percentual)}%` }}
                        />
                      </div>
                      <p className="text-[10px] text-muted-foreground">
                        {item.qtd} {item.qtd === 1 ? 'venda' : 'vendas'}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {!vendedores.length ? (
                <div className="rounded-xl border bg-card shadow-sm py-16 text-center">
                  <Award size={40} className="mx-auto mb-3 text-muted-foreground/30" />
                  <p className="font-semibold text-muted-foreground">Nenhuma venda registrada</p>
                  <p className="text-sm text-muted-foreground/70 mt-1">As comissões aparecerão quando houver vendas finalizadas</p>
                </div>
              ) : (
                <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
                  <div className="flex items-center gap-2 px-5 py-4 border-b">
                    <Award size={16} className="text-primary" />
                    <h2 className="font-semibold text-sm">Comissões por Vendedor</h2>
                    <span className="ml-auto inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-primary/10 text-primary">
                      {comissaoPercentual}% sobre faturamento (Total: {isAdmin ? fmt(totalComissoes) : '••••'})
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Vendedor</th>
                          <th>Qtd. Vendas</th>
                          <th>Faturamento</th>
                          {isAdmin && <th>Comissão ({comissaoPercentual}%)</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {vendedores.map((v, i) => (
                          <tr key={v.userId}>
                            <td>
                              <div className="flex items-center gap-3">
                                <div
                                  className="h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold text-primary-foreground flex-shrink-0"
                                  style={{ background: i === 0 ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))' }}
                                >
                                  {v.nome
                                    .split(' ')
                                    .map((n) => n[0])
                                    .join('')
                                    .slice(0, 2)
                                    .toUpperCase()}
                                </div>
                                <div>
                                  <p className="font-semibold text-sm">{v.nome}</p>
                                  {i === 0 && vendedores.length > 1 && (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-primary/10 text-primary">
                                      Top Vendedor
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td>{v.qtdVendas} vendas</td>
                            <td className="font-semibold">{fmt(v.totalFaturamento)}</td>
                            {isAdmin && (
                              <td>
                                <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-primary/10 text-primary">
                                  {fmt(v.comissao)}
                                </span>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {isAdmin && vendas.length > 0 && (
                <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
                  <div className="flex items-center gap-2 px-5 py-4 border-b">
                    <BarChart3 size={16} className="text-primary" />
                    <h2 className="font-semibold text-sm">Detalhamento de Vendas & Taxas</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Nº Venda</th>
                          <th>Cliente</th>
                          <th>Vendedor</th>
                          <th>Data</th>
                          <th>Bruto</th>
                          <th>Taxa Est.</th>
                          <th>Líquido</th>
                          <th>Comissão</th>
                          <th>Pagamento</th>
                        </tr>
                      </thead>
                      <tbody>
                        {vendas.map((v) => {
                          const total = Number(v.total);
                          const comissao = (total * comissaoPercentual) / 100;
                          const fee = calcularTaxaPagamento(total, mapearFormaPagamentoParaTaxa(v.forma_pagamento), configFin);
                          const vendedorNome = v.created_by ? profileMap.get(v.created_by) ?? 'Sem nome' : 'Desconhecido';
                          return (
                            <tr key={v.id}>
                              <td className="font-mono text-xs font-semibold text-primary">{v.numero}</td>
                              <td className="font-medium">{v.cliente_nome}</td>
                              <td className="text-muted-foreground">{vendedorNome}</td>
                              <td className="text-muted-foreground text-sm">{new Date(v.created_at).toLocaleDateString('pt-BR')}</td>
                              <td className="font-semibold">{fmt(total)}</td>
                              <td className="text-xs text-amber-600">-{fmt(fee.taxaValor)}</td>
                              <td className="font-semibold text-emerald-600">{fmt(fee.valorLiquido)}</td>
                              <td>
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-primary/10 text-primary">
                                  {fmt(comissao)}
                                </span>
                              </td>
                              <td>
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-muted text-muted-foreground">
                                  {v.forma_pagamento}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {boletoModal && (
        <BoletoClienteModal boleto={boletoModal} config={configFin} onClose={() => setBoletoModal(null)} />
      )}
    </div>
  );
}

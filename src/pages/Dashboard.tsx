import { useMemo } from 'react';
import {
  DollarSign, TrendingUp, AlertTriangle, FileText, Package,
  ShoppingCart, Users, Printer, Receipt, CalendarClock, ArrowRight,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAppContext } from '@/components/Layout';
import { cn } from '@/lib/utils';
import { supabase } from '@/integrations/supabase/client';
import { useQuery } from '@tanstack/react-query';
import { Skeleton } from '@/components/ui/skeleton';
import { carregarContasPagar, resumirContasPagar } from '@/services/financeiroService';
import { getVendaNFeRecord } from '@/services/nfeService';
import {
  contarContasVencendo,
  resumirFaturamentoPorFormaPagamento,
  resumirVendasDashboard,
  type VendaResumoItem,
} from '@/lib/dashboard-vendas-utils';

interface KpiCardProps {
  title: string;
  value: string;
  sub?: string;
  subClassName?: string;
  icon: React.ReactNode;
  iconBg: string;
  hidden?: boolean;
  loading?: boolean;
  compact?: boolean;
  onClick?: () => void;
}

function KpiCard({
  title, value, sub, subClassName, icon, iconBg, hidden, loading, compact, onClick,
}: KpiCardProps) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'kpi-card text-left w-full',
        compact && 'p-4',
        onClick && 'hover:border-primary/40 hover:shadow-md transition-all cursor-pointer group',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1">
            <span className="truncate">{title}</span>
            {onClick && (
              <ArrowRight size={11} className="opacity-0 group-hover:opacity-70 transition-opacity shrink-0" />
            )}
          </p>
          {loading ? (
            <Skeleton className={cn(compact ? 'h-6 w-20' : 'h-8 w-28', 'mb-1')} />
          ) : (
            <p className={cn(compact ? 'text-xl' : 'text-2xl', 'font-bold text-foreground truncate', hidden && 'blur-sm select-none')}>
              {hidden ? 'R$ ••••' : value}
            </p>
          )}
          {sub && (
            <p className={cn('text-xs mt-1 truncate', subClassName || 'text-muted-foreground')}>
              {sub}
            </p>
          )}
        </div>
        <div className={cn(
          'flex items-center justify-center rounded-xl flex-shrink-0',
          compact ? 'h-9 w-9' : 'h-11 w-11',
          iconBg,
        )}>
          {icon}
        </div>
      </div>
    </Tag>
  );
}

const currency = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function Dashboard() {
  const { userRole } = useAppContext();
  const isAdmin = userRole === 'admin';
  const navigate = useNavigate();

  const { data: vendas, isLoading: loadVendas } = useQuery({
    queryKey: ['dashboard-vendas'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('vendas')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as VendaResumoItem[];
    },
  });

  const { data: contasPagar, isLoading: loadContas } = useQuery({
    queryKey: ['dashboard-contas-pagar'],
    queryFn: carregarContasPagar,
    enabled: isAdmin,
  });

  const { data: produtos, isLoading: loadProd } = useQuery({
    queryKey: ['dashboard-produtos'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('produtos')
        .select('id, codigo, nome, marca, aplicacao, estoque_total, estoque_minimo, preco_venda, markup_percentual');
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: clientes, isLoading: loadCli } = useQuery({
    queryKey: ['dashboard-clientes'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('clientes')
        .select('id, nome, telefone, created_at');
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: nfes, isLoading: loadNfe } = useQuery({
    queryKey: ['dashboard-nfes'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('nfe_importadas')
        .select('id, numero, emitente_nome, valor_total, data_emissao, status');
      if (error) throw error;
      return data ?? [];
    },
  });

  const resumoVendas = useMemo(
    () => resumirVendasDashboard(vendas ?? [], new Date(), (id) => getVendaNFeRecord(id)),
    [vendas],
  );

  const faturamentoPorFormaMes = useMemo(() => {
    const agora = new Date();
    const mes = agora.getMonth();
    const ano = agora.getFullYear();
    const doMes = (vendas ?? []).filter((v) => {
      const dt = new Date(v.created_at);
      return !Number.isNaN(dt.getTime()) && dt.getMonth() === mes && dt.getFullYear() === ano;
    });
    return resumirFaturamentoPorFormaPagamento(doMes);
  }, [vendas]);

  const resumoContas = useMemo(
    () => resumirContasPagar(contasPagar ?? []),
    [contasPagar],
  );

  const contasVencendo = useMemo(
    () => contarContasVencendo(contasPagar ?? [], 7),
    [contasPagar],
  );

  const totalProdutos = produtos?.length ?? 0;
  const totalClientes = clientes?.length ?? 0;
  const estoqueBaixo = produtos?.filter(p => p.estoque_total <= p.estoque_minimo).length ?? 0;
  const totalNfes = nfes?.length ?? 0;
  const valorTotalNfes = nfes?.reduce((s, n) => s + Number(n.valor_total), 0) ?? 0;
  const produtosBaixos = produtos?.filter(p => p.estoque_total <= p.estoque_minimo) ?? [];
  const ultimasVendas = (vendas ?? []).slice(0, 5);
  const isLoading = loadProd || loadCli || loadNfe;

  const imprimirRelatorioEstoque = () => {
    const win = window.open('', '_blank', 'width=840,height=620');
    if (!win) return;

    const doc = win.document;
    doc.head.replaceChildren();
    doc.body.replaceChildren();

    const title = doc.createElement('title');
    title.textContent = 'Relatório de Curva de Demanda';
    const style = doc.createElement('style');
    style.textContent =
      'body{font-family:system-ui,sans-serif;padding:24px;color:#111}' +
      'h1{font-size:18px;margin:0 0 4px}' +
      'h2{font-size:13px;margin:0 0 16px;color:#666;font-weight:500}' +
      'table{width:100%;border-collapse:collapse;font-size:12px}' +
      'th,td{border:1px solid #ddd;padding:6px 8px;text-align:left}' +
      'th{background:#f5f5f5}' +
      '.num{text-align:right}' +
      '.bold{font-weight:600}' +
      'tfoot td{font-weight:700;background:#fafafa}';
    doc.head.append(title, style);

    const h1 = doc.createElement('h1');
    h1.textContent = 'Relatório de Curva de Demanda — Estoque Crítico';
    const h2 = doc.createElement('h2');
    const agora = new Date();
    h2.textContent = `Emitido em ${agora.toLocaleDateString('pt-BR')} ${agora.toLocaleTimeString('pt-BR')}`;

    const table = doc.createElement('table');
    const thead = doc.createElement('thead');
    const headerRow = doc.createElement('tr');
    const colunas = [
      { label: 'Código', right: false },
      { label: 'Marca', right: false },
      { label: 'Descrição', right: false },
      { label: 'Atual', right: true },
      { label: 'Mín', right: true },
      { label: 'Máx', right: true },
      { label: 'Sugestão de Compra', right: true },
    ];
    for (const col of colunas) {
      const th = doc.createElement('th');
      th.textContent = col.label;
      if (col.right) th.className = 'num';
      headerRow.appendChild(th);
    }
    thead.appendChild(headerRow);

    const tbody = doc.createElement('tbody');
    let totalSugestao = 0;

    if (produtosBaixos.length === 0) {
      const tr = doc.createElement('tr');
      const td = doc.createElement('td');
      td.colSpan = 7;
      td.style.textAlign = 'center';
      td.style.padding = '24px';
      td.textContent = 'Sem itens em estoque crítico';
      tr.appendChild(td);
      tbody.appendChild(tr);
    } else {
      for (const p of produtosBaixos) {
        const atual = p.estoque_total ?? 0;
        const min = p.estoque_minimo ?? 0;
        const max = min * 3;
        const sugestao = Math.max(0, max - atual);
        totalSugestao += sugestao;

        const tr = doc.createElement('tr');
        const cells = [
          { text: String((p as any).codigo || p.id.slice(0, 8)), cls: '' },
          { text: String((p as any).marca || '—'), cls: '' },
          { text: String(p.nome || ''), cls: '' },
          { text: String(atual), cls: 'num' },
          { text: String(min), cls: 'num' },
          { text: String(max), cls: 'num' },
          { text: String(sugestao), cls: 'num bold' },
        ];
        for (const c of cells) {
          const td = doc.createElement('td');
          td.textContent = c.text;
          if (c.cls) td.className = c.cls;
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
    }

    const tfoot = doc.createElement('tfoot');
    const footRow = doc.createElement('tr');
    const tdLabel = doc.createElement('td');
    tdLabel.colSpan = 6;
    tdLabel.className = 'num';
    tdLabel.textContent = `Total de itens críticos: ${produtosBaixos.length} — Total sugerido para compra`;
    const tdTotal = doc.createElement('td');
    tdTotal.className = 'num';
    tdTotal.textContent = String(totalSugestao);
    footRow.append(tdLabel, tdTotal);
    tfoot.appendChild(footRow);

    table.append(thead, tbody, tfoot);
    doc.body.append(h1, h2, table);

    win.focus();
    win.print();
  };

  const contasSub = !isAdmin
    ? 'Visível para administrador'
    : resumoContas.vencidoQtd > 0
      ? `${resumoContas.vencidoQtd} vencida(s) · ${currency(resumoContas.vencidoValor)}`
      : contasVencendo.qtd > 0
        ? `${contasVencendo.qtd} vencendo em 7d · ${currency(contasVencendo.valor)}`
        : `${resumoContas.qtdEmAberto} em aberto`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Resumo executivo de vendas, financeiro, fiscal e estoque
        </p>
      </div>

      {/* KPIs Executivos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title="Vendas Hoje"
          value={currency(resumoVendas.vendasHojeTotal)}
          sub={`${resumoVendas.vendasHojeQtd} ${resumoVendas.vendasHojeQtd === 1 ? 'venda hoje' : 'vendas hoje'}`}
          icon={<ShoppingCart className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />}
          iconBg="bg-emerald-500/15"
          hidden={!isAdmin}
          loading={loadVendas}
          onClick={() => navigate('/vendas')}
        />
        <KpiCard
          title="Faturamento do Mês"
          value={currency(resumoVendas.vendasMesTotal)}
          sub={`${resumoVendas.vendasMesQtd} ${resumoVendas.vendasMesQtd === 1 ? 'venda no mês' : 'vendas no mês'}`}
          icon={<TrendingUp className="h-5 w-5 text-primary" />}
          iconBg="bg-primary-light"
          hidden={!isAdmin}
          loading={loadVendas}
          onClick={() => navigate('/vendas')}
        />
        <KpiCard
          title="Contas a Pagar"
          value={currency(resumoContas.emAberto)}
          sub={contasSub}
          subClassName={
            isAdmin && resumoContas.vencidoQtd > 0
              ? 'text-destructive font-semibold'
              : isAdmin && contasVencendo.qtd > 0
                ? 'text-amber-600 dark:text-amber-400 font-semibold'
                : undefined
          }
          icon={
            isAdmin && resumoContas.vencidoQtd > 0
              ? <CalendarClock className="h-5 w-5 text-destructive" />
              : <DollarSign className="h-5 w-5 text-amber-600 dark:text-amber-400" />
          }
          iconBg={isAdmin && resumoContas.vencidoQtd > 0 ? 'bg-destructive/15' : 'bg-amber-500/15'}
          hidden={!isAdmin}
          loading={isAdmin && loadContas}
          onClick={() => navigate('/financeiro')}
        />
        <KpiCard
          title="Notas Emitidas (Mês)"
          value={`${resumoVendas.totalNotasAutorizadasMes}`}
          sub={`${resumoVendas.nfceAutorizadasMes} NFC-e · ${resumoVendas.nfeAutorizadasMes} NF-e`}
          icon={<Receipt className="h-5 w-5 text-blue-600 dark:text-blue-400" />}
          iconBg="bg-blue-500/15"
          loading={loadVendas}
          onClick={() => navigate('/vendas')}
        />
      </div>

      {/* KPIs Operacionais Compactos */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <KpiCard
          title="Produtos"
          value={`${totalProdutos}`}
          sub="Cadastrados"
          icon={<Package className="h-4 w-4 text-primary" />}
          iconBg="bg-primary-light"
          loading={loadProd}
          compact
          onClick={() => navigate('/produtos')}
        />
        <KpiCard
          title="Clientes"
          value={`${totalClientes}`}
          sub="Cadastrados"
          icon={<Users className="h-4 w-4 text-success" />}
          iconBg="bg-success-light"
          loading={loadCli}
          compact
          onClick={() => navigate('/clientes')}
        />
        <KpiCard
          title="Estoque Baixo"
          value={`${estoqueBaixo}`}
          sub="Abaixo do mínimo"
          subClassName={estoqueBaixo > 0 ? 'text-warning font-semibold' : undefined}
          icon={<AlertTriangle className="h-4 w-4 text-warning" />}
          iconBg="bg-warning-light"
          loading={loadProd}
          compact
          onClick={() => navigate('/produtos')}
        />
        <KpiCard
          title="NF-e Importadas"
          value={`${totalNfes}`}
          sub={isLoading ? '' : `Total: ${currency(valorTotalNfes)}`}
          icon={<FileText className="h-4 w-4 text-info" />}
          iconBg="bg-info-light"
          loading={loadNfe}
          compact
          onClick={() => navigate('/importar-nfe')}
        />
      </div>

      {/* Faturamento do Mês por Forma de Pagamento */}
      <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b">
          <div className="flex items-center gap-2">
            <DollarSign size={16} className="text-primary" />
            <h2 className="font-semibold text-sm">Faturamento do Mês por Forma de Pagamento</h2>
          </div>
          <span className="text-xs text-muted-foreground">Clique para filtrar em Vendas</span>
        </div>
        <div className="p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 gap-2.5">
          {faturamentoPorFormaMes.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => navigate(`/vendas?pagamento=${item.key}`)}
              className="rounded-xl border bg-background hover:border-primary/40 hover:bg-muted/30 transition-all p-3 text-left space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  {item.label}
                </span>
                <span className="text-[10px] font-semibold text-primary">
                  {item.percentual.toFixed(0)}%
                </span>
              </div>
              <p className={cn('text-sm font-bold text-foreground truncate', !isAdmin && 'blur-sm select-none')}>
                {isAdmin ? currency(item.total) : 'R$ ••••'}
              </p>
              <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${Math.min(100, item.percentual)}%` }}
                />
              </div>
              <p className="text-[10px] text-muted-foreground">
                {item.qtd} {item.qtd === 1 ? 'venda' : 'vendas'}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* Content Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Últimas Vendas */}
        <div className="xl:col-span-2 rounded-xl border bg-card shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b">
            <div className="flex items-center gap-2">
              <ShoppingCart size={16} className="text-primary" />
              <h2 className="font-semibold text-sm">Últimas Vendas</h2>
            </div>
            <button
              type="button"
              onClick={() => navigate('/vendas')}
              className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
            >
              Ver todas <ArrowRight size={12} />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Nº</th>
                  <th>Cliente</th>
                  <th>Data</th>
                  <th>Total</th>
                  <th>Fiscal</th>
                </tr>
              </thead>
              <tbody>
                {loadVendas ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i}>
                      {[1, 2, 3, 4, 5].map(j => (
                        <td key={j} className="px-4 py-3.5">
                          <Skeleton className="h-4 w-full" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : ultimasVendas.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-8 text-muted-foreground">
                      Nenhuma venda registrada ainda
                    </td>
                  </tr>
                ) : (
                  ultimasVendas.map(v => {
                    const rec = getVendaNFeRecord(v.id);
                    const status = rec?.status || v.nfe_status;
                    const tipo = rec?.tipo || v.tipo_documento_fiscal;
                    const num = rec?.numero || v.nfe_numero;
                    return (
                      <tr key={v.id} className="cursor-pointer" onClick={() => navigate('/vendas')}>
                        <td className="font-mono text-xs font-semibold text-primary">{v.numero}</td>
                        <td className="font-medium max-w-[180px] truncate">{v.cliente_nome}</td>
                        <td className="text-muted-foreground text-xs whitespace-nowrap">
                          {new Date(v.created_at).toLocaleDateString('pt-BR')}
                        </td>
                        <td className={cn('font-semibold whitespace-nowrap', !isAdmin && 'blur-sm select-none')}>
                          {isAdmin ? currency(Number(v.total)) : 'R$ ••••'}
                        </td>
                        <td>
                          {status === 'cancelada' ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-red-500/15 text-red-600">
                              Cancelada
                            </span>
                          ) : status === 'autorizada' ? (
                            <span className={cn(
                              'inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap',
                              tipo === 'nfce' ? 'bg-emerald-500/15 text-emerald-600' : 'bg-blue-500/15 text-blue-600',
                            )}>
                              {tipo === 'nfce' ? 'NFC-e' : 'NF-e'}{num ? ` Nº ${num}` : ''}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-muted text-muted-foreground whitespace-nowrap">
                              Sem nota
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Curva de Demanda */}
        <div className="rounded-xl border bg-card shadow-sm flex flex-col">
          <div className="flex items-center justify-between px-5 py-4 border-b">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-warning" />
              <h2 className="font-semibold text-sm">Curva de Demanda</h2>
            </div>
          </div>
          <div className="flex-1 px-5 py-6 flex flex-col items-center justify-center text-center gap-4">
            <div className="h-14 w-14 rounded-full bg-warning-light flex items-center justify-center">
              <Package size={26} className="text-warning" />
            </div>
            <div>
              <p className="text-2xl font-bold text-foreground">{loadProd ? '—' : produtosBaixos.length}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {produtosBaixos.length === 1 ? 'produto em estoque crítico' : 'produtos em estoque crítico'}
              </p>
            </div>
            <button
              type="button"
              onClick={imprimirRelatorioEstoque}
              disabled={loadProd}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
            >
              <Printer size={14} /> Gerar Relatório
            </button>
            <p className="text-[11px] text-muted-foreground max-w-[240px]">
              Análise de curva de demanda com estoque atual, mínimo, máximo e sugestão de compra.
            </p>
          </div>
        </div>
      </div>

      {/* NF-e Recentes */}
      {isAdmin && (
        <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b">
            <div className="flex items-center gap-2">
              <FileText size={16} className="text-info" />
              <h2 className="font-semibold text-sm">NF-e Recentes</h2>
            </div>
            <span className="badge-warning">{totalNfes} importadas</span>
          </div>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Número</th>
                  <th>Emitente</th>
                  <th>Data</th>
                  <th>Valor</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {loadNfe ? (
                  Array.from({ length: 3 }).map((_, i) => (
                    <tr key={i}>
                      {[1, 2, 3, 4, 5].map(j => (
                        <td key={j} className="px-4 py-3.5"><Skeleton className="h-4 w-full" /></td>
                      ))}
                    </tr>
                  ))
                ) : nfes?.length === 0 ? (
                  <tr><td colSpan={5} className="text-center py-8 text-muted-foreground">Nenhuma NF-e importada</td></tr>
                ) : (
                  nfes?.slice(0, 5).map(n => (
                    <tr key={n.id}>
                      <td className="font-mono text-xs font-medium text-primary">{n.numero}</td>
                      <td className="font-medium">{n.emitente_nome}</td>
                      <td className="text-muted-foreground">{new Date(n.data_emissao).toLocaleDateString('pt-BR')}</td>
                      <td className="font-semibold">{currency(Number(n.valor_total))}</td>
                      <td><span className="badge-green">{n.status}</span></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

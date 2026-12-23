import { useState, useRef, useEffect, useMemo } from 'react';
import {
  Upload, FileText, CheckCircle, AlertTriangle, XCircle, Loader2,
  Package, PlusCircle, ArrowUpCircle, Key, DownloadCloud, Search,
  RefreshCw, Copy, CheckCircle2, ShieldCheck, Landmark, Plus, Wrench,
  History, Trash2, Eye, Download, Building2, Calendar, DollarSign,
  Layers, ExternalLink, X, RotateCcw, Printer, Receipt, Truck
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import ProdutoModal, { ProdutoModalData } from '@/components/ProdutoModal';
import DevolucaoNFeModal from '@/components/DevolucaoNFeModal';
import { ConfirmLimparHistoricoModal, GradeCustosModal } from '@/features/nfe/GradeCustosModal';
import DanfeModal from '@/components/DanfeModal';
import DanfeNfceModal from '@/components/DanfeNfceModal';
import EtiquetaTransporteModal, { type EtiquetaTransporteProps } from '@/components/EtiquetaTransporteModal';
import { getAllVendaNFeRecords, type NFeResultado, type NFeVendaData } from '@/services/nfeService';
import {
  construirDocumentoParaImpressao,
  resolverStatusNotaEntrada,
  unificarHistoricoFiscal,
  type CategoriaDocumentoFiscal,
  type DocumentoFiscalHistorico,
} from '@/lib/historico-fiscal';
import {
  addDaysIsoDate,
  extrairDuplicatasXmlNFe,
  gerarDespesasAcessoriaCompra,
  gerarParcelasContaPagar,
  substituirContasPorChaveNfe,
  todayIsoDate,
  type ContaPagarBoleto,
  type DespesaCompraItemInput,
} from '@/services/financeiroService';
import DespesasCompraFields, {
  createEmptyDespesasCompraDraft,
  despesasDraftToInputs,
  type DespesasCompraDraft,
} from '@/features/financeiro/DespesasCompraFields';
import {
  decodificarChaveAcesso,
  formatarChave44,
  formatarCnpj,
  baixarXmlSefazPorChave,
  baixarXmlSefazEmLote,
  consultarNotasEmitidasContraCnpj,
  NotaRecebidaDFe,
  ResultadoConsultaDFe,
} from '@/services/sefazDownloadService';

import {
  lerArquivoXmlComEncoding,
  NFeData,
  NFeItem,
  parseNFeXML,
} from '@/lib/nfe-xml-parser';

interface ItemAcao {
  acao: 'criar' | 'atualizar' | 'ignorar';
  produtoId?: string;
  produtoNome?: string;
  aplicacao?: string;
  estoqueAtual?: number;
  estoqueNovo?: number;
  jaCadastradoNesteLote?: boolean;
}

type ImportStatus = 'idle' | 'parsing' | 'preview' | 'importing' | 'done' | 'error' | 'duplicate';
type MetodoEntrada = 'chave' | 'dfe_cnpj' | 'upload';

export default function ImportarNFe({ defaultTab = 'entrada' }: { defaultTab?: 'entrada' | 'historico' }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [tabPrincipal, setTabPrincipal] = useState<'entrada' | 'historico'>(defaultTab);
  const [metodo, setMetodo] = useState<MetodoEntrada>('chave');
  const [status, setStatus] = useState<ImportStatus>('idle');
  const [nfeData, setNfeData] = useState<NFeData | null>(null);
  const [xmlText, setXmlText] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [importedCount, setImportedCount] = useState(0);
  const [acoes, setAcoes] = useState<ItemAcao[]>([]);
  const [analisando, setAnalisando] = useState(false);
  const [baixandoSefaz, setBaixandoSefaz] = useState(false);
  const [erroSefaz, setErroSefaz] = useState<string | null>(null);
  const [chaveInput, setChaveInput] = useState('');
  const [listaDFe, setListaDFe] = useState<NotaRecebidaDFe[]>([]);
  const [carregandoDFe, setCarregandoDFe] = useState(false);
  const [metaDFe, setMetaDFe] = useState<Omit<ResultadoConsultaDFe, 'notas'> | null>(null);
  const [xmlsEmMemoria, setXmlsEmMemoria] = useState<Record<string, string>>({});
  const [selecionadasDFe, setSelecionadasDFe] = useState<Set<string>>(() => new Set());
  const [filtroDFe, setFiltroDFe] = useState('');
  const [filtroStatusDFe, setFiltroStatusDFe] = useState<'todas' | 'pendentes' | 'baixadas' | 'feitas'>('todas');
  const [manifestarCienciaLote, setManifestarCienciaLote] = useState(true);
  const [lancarBoletosLote, setLancarBoletosLote] = useState(true);
  const [processandoLote, setProcessandoLote] = useState<{
    acao: 'baixar' | 'importar' | 'download';
    atual: number;
    total: number;
    chaveAtual?: string;
  } | null>(null);
  const [resumoLote, setResumoLote] = useState<{
    acao: string;
    total: number;
    sucesso: number;
    jaImportadas: number;
    erros: Array<{ chave: string; numero?: string; motivo: string }>;
  } | null>(null);
  const [itemParaCadastrar, setItemParaCadastrar] = useState<{ item: NFeItem; index: number } | null>(null);
  const [isModalMinimizado, setIsModalMinimizado] = useState(false);
  const [savingModal, setSavingModal] = useState(false);
  const [lancarBoletosFinanceiro, setLancarBoletosFinanceiro] = useState(true);
  const [qtdBoletosNfe, setQtdBoletosNfe] = useState(1);
  const [primeiroVencimentoNfe, setPrimeiroVencimentoNfe] = useState(() => addDaysIsoDate(todayIsoDate(), 30));
  const [duplicatasXml, setDuplicatasXml] = useState<Array<{ numero: string; vencimento: string; valor: number }>>([]);
  const [statusInicialNfe, setStatusInicialNfe] = useState<'pendente' | 'pago'>('pendente');
  const [dataPagamentoNfe, setDataPagamentoNfe] = useState(() => todayIsoDate());
  const [parcelasPagasNfe, setParcelasPagasNfe] = useState<number[] | null>(null);
  const [despesasCompraNfe, setDespesasCompraNfe] = useState<DespesasCompraDraft>(() =>
    createEmptyDespesasCompraDraft(todayIsoDate()),
  );

  // Estados do Histórico de Notas e Grade de Custos
  const [filtroHistorico, setFiltroHistorico] = useState('');
  const [categoriaHistorico, setCategoriaHistorico] = useState<'todos' | CategoriaDocumentoFiscal>('todos');
  const [notaSelecionadaGrade, setNotaSelecionadaGrade] = useState<any | null>(null);
  const [deletandoNotaId, setDeletandoNotaId] = useState<string | null>(null);
  const [showConfirmLimparTudo, setShowConfirmLimparTudo] = useState(false);
  const [limpandoTudo, setLimpandoTudo] = useState(false);
  const [notaParaDevolucao, setNotaParaDevolucao] = useState<{ aberta: boolean; nota?: any | null }>({ aberta: false });
  const [danfeDevolucao, setDanfeDevolucao] = useState<{ dados: NFeVendaData; resultado: NFeResultado } | null>(null);
  const [cupomVisualizacao, setCupomVisualizacao] = useState<{ dados: NFeVendaData; resultado: NFeResultado } | null>(null);
  const [etiquetaHistorico, setEtiquetaHistorico] = useState<EtiquetaTransporteProps['dados'] | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const MAX_FILE_SIZE_MB = 5;
  const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

  // Atualiza tab principal caso prop mude
  useEffect(() => {
    if (defaultTab) setTabPrincipal(defaultTab);
  }, [defaultTab]);

  // Carrega configurações fiscais da empresa
  const { data: config } = useQuery({
    queryKey: ['configuracoes'],
    queryFn: async () => {
      const { data } = await supabase.from('configuracoes').select('chave, valor');
      const map: Record<string, string> = {};
      (data ?? []).forEach((r: any) => { map[r.chave] = r.valor; });
      return map;
    },
  });

  // Consulta todos os documentos fiscais: entradas, NF-e emitidas, devoluções e cupons NFC-e
  const { data: historicoBruto, isLoading: loadingHistorico, refetch: refetchHistorico } = useQuery({
    queryKey: ['nfe_importadas'],
    queryFn: async () => {
      const { data: nfeRows, error } = await (supabase as any)
        .from('nfe_importadas')
        .select('*')
        .order('data_emissao', { ascending: false });
      if (error) throw error;

      let vendasRows: any[] = [];
      let chavesLotes: string[] = [];
      let chavesFinanceiro: string[] = [];

      const [vendasRes, lotesRes, finRes] = await Promise.all([
        (async () => {
          try {
            return await (supabase as any)
              .from('vendas')
              .select('id, numero, cliente_nome, total, forma_pagamento, frete_transportadora, frete_valor, created_at, tipo_documento_fiscal, nfe_chave, nfe_numero, nfe_protocolo, nfe_status, nfe_xml')
              .not('nfe_chave', 'is', null)
              .order('created_at', { ascending: false });
          } catch {
            return { data: [] };
          }
        })(),
        (async () => {
          try {
            return await (supabase as any)
              .from('lotes')
              .select('nfe_chave')
              .not('nfe_chave', 'is', null);
          } catch {
            return { data: [] };
          }
        })(),
        (async () => {
          try {
            return await (supabase as any)
              .from('financeiro_contas_pagar')
              .select('nfe_chave')
              .not('nfe_chave', 'is', null);
          } catch {
            return { data: [] };
          }
        })(),
      ]);

      vendasRows = vendasRes?.data ?? [];
      chavesLotes = (lotesRes?.data ?? [])
        .map((r: any) => String(r?.nfe_chave || '').replace(/\D/g, ''))
        .filter((ch: string) => ch.length === 44);
      chavesFinanceiro = (finRes?.data ?? [])
        .map((r: any) => String(r?.nfe_chave || '').replace(/\D/g, ''))
        .filter((ch: string) => ch.length === 44);

      return { nfeRows: nfeRows ?? [], vendasRows, chavesLotes, chavesFinanceiro };
    },
  });

  const historicoNotas: DocumentoFiscalHistorico[] = useMemo(() => {
    return unificarHistoricoFiscal({
      nfeImportadas: historicoBruto?.nfeRows ?? [],
      vendasFiscais: historicoBruto?.vendasRows ?? [],
      registrosLocais: getAllVendaNFeRecords(),
      config: config || {},
    });
  }, [historicoBruto, config]);

  const cnpjEmpresa = config?.['empresa_cnpj'] || '';
  const ufEmpresa = config?.['empresa_uf'] || 'MS';
  const tokenFocus = config?.['nfe_focus_token'] || '';
  const ambienteSefaz = (config?.['nfe_ambiente'] || 'producao') as 'homologacao' | 'producao';

  const nfeImportadasPorChave = useMemo(() => {
    const map = new Map<string, any>();
    for (const row of historicoBruto?.nfeRows ?? []) {
      const ch = String(row.chave_acesso || '').replace(/\D/g, '');
      if (ch.length !== 44) continue;
      const prev = map.get(ch);
      if (!prev) {
        map.set(ch, row);
        continue;
      }
      // Prioriza status mais avançado: processada/cancelada > baixada
      const prevScore = prev.status === 'cancelada' ? 3 : prev.status === 'processada' ? 2 : 1;
      const nextScore = row.status === 'cancelada' ? 3 : row.status === 'processada' ? 2 : 1;
      if (nextScore >= prevScore) {
        map.set(ch, { ...prev, ...row, xml_raw: row.xml_raw || prev.xml_raw });
      }
    }
    return map;
  }, [historicoBruto]);

  const chavesComEntradaSet = useMemo(() => {
    const set = new Set<string>();
    for (const ch of historicoBruto?.chavesLotes ?? []) set.add(ch);
    for (const ch of historicoBruto?.chavesFinanceiro ?? []) set.add(ch);
    return set;
  }, [historicoBruto]);

  const obterStatusNotaDFe = (n: NotaRecebidaDFe) => {
    const ch = String(n.chaveAcesso || '').replace(/\D/g, '');
    const rowBanco = nfeImportadasPorChave.get(ch);
    const temEntradaCruzada = chavesComEntradaSet.has(ch);
    const temXml = Boolean(
      n.temXmlCompleto ||
        n.temXmlLocal ||
        n.baixadaNoBanco ||
        xmlsEmMemoria[ch] ||
        (rowBanco?.xml_raw && rowBanco.xml_raw.includes('<infNFe')),
    );
    return resolverStatusNotaEntrada({
      statusBanco: rowBanco?.status,
      statusDFe: n.status,
      importadaNoEstoque: Boolean(n.importadaNoEstoque),
      temLoteNoEstoque: temEntradaCruzada,
      temLancamentoFinanceiro: temEntradaCruzada,
      temXml,
      xmlRaw: xmlsEmMemoria[ch] || rowBanco?.xml_raw || n.xmlRaw,
      numero: n.numero || rowBanco?.numero,
      dataEmissao: n.dataEmissao || rowBanco?.data_emissao,
    });
  };

  // Decodificação em tempo real da chave digitada
  const chaveInfo = useMemo(() => {
    return decodificarChaveAcesso(chaveInput);
  }, [chaveInput]);

  const statusChaveDigitada = useMemo(() => {
    const ch = chaveInput.replace(/\D/g, '');
    if (ch.length !== 44) return null;
    const rowBanco = nfeImportadasPorChave.get(ch);
    const itemDFe = listaDFe.find((n) => String(n.chaveAcesso || '').replace(/\D/g, '') === ch);
    const temEntradaCruzada = chavesComEntradaSet.has(ch);
    const xmlLocal = xmlsEmMemoria[ch] || rowBanco?.xml_raw || itemDFe?.xmlRaw;
    return resolverStatusNotaEntrada({
      statusBanco: rowBanco?.status,
      statusDFe: itemDFe?.status,
      importadaNoEstoque: Boolean(itemDFe?.importadaNoEstoque),
      temLoteNoEstoque: temEntradaCruzada,
      temLancamentoFinanceiro: temEntradaCruzada,
      temXml: Boolean(itemDFe?.temXmlCompleto || itemDFe?.temXmlLocal || itemDFe?.baixadaNoBanco),
      xmlRaw: xmlLocal,
      numero: rowBanco?.numero || itemDFe?.numero,
      dataEmissao: rowBanco?.data_emissao || itemDFe?.dataEmissao,
    });
  }, [chaveInput, nfeImportadasPorChave, listaDFe, xmlsEmMemoria, chavesComEntradaSet]);

  // Carrega / sincroniza lista de notas emitidas contra o CNPJ na aba dfe_cnpj
  const carregarNotasDFe = async (opcoes?: { forcarSefaz?: boolean; reiniciarNsu?: boolean; ultNSU?: string }) => {
    setCarregandoDFe(true);
    try {
      const res = await consultarNotasEmitidasContraCnpj({
        cnpjDestinatario: cnpjEmpresa,
        ufEmitente: ufEmpresa,
        tokenFocus,
        ambiente: ambienteSefaz,
        forcarSefaz: opcoes?.forcarSefaz,
        reiniciarNsu: opcoes?.reiniciarNsu,
        ultNSU: opcoes?.ultNSU,
      });
      setListaDFe(res.notas);
      setMetaDFe({
        origem: res.origem,
        cStat: res.cStat,
        xMotivo: res.xMotivo,
        aviso: res.aviso,
        ultNSU: res.ultNSU,
        maxNSU: res.maxNSU,
        temMaisPaginas: res.temMaisPaginas,
        ultimaSync: res.ultimaSync,
        ponteLocalDisponivel: res.ponteLocalDisponivel,
      });

      const novosXmls: Record<string, string> = {};
      for (const n of res.notas) {
        if (n.xmlRaw && n.xmlRaw.includes('<infNFe')) {
          novosXmls[n.chaveAcesso] = n.xmlRaw;
        }
      }
      if (Object.keys(novosXmls).length > 0) {
        setXmlsEmMemoria(prev => ({ ...prev, ...novosXmls }));
      }

      if (opcoes?.forcarSefaz && res.origem !== 'cache_local') {
        toast({
          title: 'Consulta SEFAZ concluída',
          description: `${res.notas.length} nota(s) encontrada(s) · NSU ${res.ultNSU}/${res.maxNSU}${res.cStat ? ` (cStat ${res.cStat})` : ''}.`,
        });
      }
    } catch (e: any) {
      toast({ title: 'Aviso ao consultar notas contra o CNPJ', description: e.message, variant: 'destructive' });
    } finally {
      setCarregandoDFe(false);
    }
  };

  useEffect(() => {
    if (metodo === 'dfe_cnpj') {
      carregarNotasDFe({ forcarSefaz: false });
    }
  }, [metodo, cnpjEmpresa]);

  // Helper para abrir uma nota já com XML em memória ou baixar da SEFAZ
  const carregarXmlParaPreview = (xmlRetornado: string) => {
    setXmlText(xmlRetornado);
    const data = parseNFeXML(xmlRetornado);
    setNfeData(data);
    const dups = extrairDuplicatasXmlNFe(xmlRetornado);
    setDuplicatasXml(dups);
    if (dups.length > 0) {
      setQtdBoletosNfe(dups.length);
      setPrimeiroVencimentoNfe(dups[0].vencimento);
    } else {
      setQtdBoletosNfe(1);
      setPrimeiroVencimentoNfe(addDaysIsoDate(todayIsoDate(), 30));
    }
    const hoje = todayIsoDate();
    setStatusInicialNfe('pendente');
    setDataPagamentoNfe(hoje);
    setParcelasPagasNfe(null);
    setDespesasCompraNfe(createEmptyDespesasCompraDraft(hoje));
    setStatus('preview');
    return data;
  };

  // Baixar XML direto da SEFAZ pela Chave de Acesso
  const handleBaixarPorChave = async (chaveAlvo?: string) => {
    const chaveParaBuscar = (chaveAlvo || chaveInput).replace(/\D/g, '');
    if (chaveParaBuscar.length !== 44) {
      toast({ title: 'Chave incompleta', description: 'A Chave de Acesso deve conter 44 dígitos.', variant: 'destructive' });
      return;
    }

    const xmlEmCache = xmlsEmMemoria[chaveParaBuscar] || nfeImportadasPorChave.get(chaveParaBuscar)?.xml_raw;
    if (xmlEmCache && xmlEmCache.includes('<infNFe')) {
      setXmlsEmMemoria(prev => (prev[chaveParaBuscar] ? prev : { ...prev, [chaveParaBuscar]: xmlEmCache }));
      const data = carregarXmlParaPreview(xmlEmCache);
      toast({
        title: 'XML carregado instantaneamente!',
        description: `Nota Nº ${data.numero} emitida por ${data.emitenteNome} pronta para conferência.`,
      });
      return;
    }

    setBaixandoSefaz(true);
    setErroSefaz(null);
    setStatus('parsing');

    try {
      const { xmlText: xmlRetornado } = await baixarXmlSefazPorChave({
        chaveAcesso: chaveParaBuscar,
        cnpjDestinatario: cnpjEmpresa,
        ufEmitente: ufEmpresa,
        tokenFocus,
        ambiente: ambienteSefaz,
        manifestarCiencia: manifestarCienciaLote,
      });

      setXmlsEmMemoria(prev => ({ ...prev, [chaveParaBuscar]: xmlRetornado }));
      try {
        const { data: { user } } = await supabase.auth.getUser();
        await salvarXmlBaixadoNoBanco(xmlRetornado, user?.id);
        queryClient.invalidateQueries({ queryKey: ['nfe_importadas'] });
      } catch (saveErr) {
        console.warn('Falha não bloqueante ao marcar XML como baixado:', saveErr);
      }
      setListaDFe(prev =>
        prev.map(item =>
          item.chaveAcesso === chaveParaBuscar
            ? {
                ...item,
                temXmlCompleto: true,
                temXmlLocal: true,
                baixadaNoBanco: true,
                xmlRaw: xmlRetornado,
              }
            : item,
        ),
      );
      const data = carregarXmlParaPreview(xmlRetornado);

      toast({
        title: 'NF-e Baixada com Sucesso!',
        description: `Nota Nº ${data.numero} emitida por ${data.emitenteNome} marcada como Baixado e carregada para conferência.`,
      });
    } catch (err: any) {
      setErroSefaz(err.message);
      toast({ title: 'Não foi possível baixar o XML completo', description: err.message, variant: 'destructive' });
      setStatus('error');
    } finally {
      setBaixandoSefaz(false);
    }
  };

  const validarELerXmlArquivo = async (file: File): Promise<string> => {
    if (!file.name.toLowerCase().endsWith('.xml')) {
      throw new Error(`"${file.name}" não é um arquivo .xml válido.`);
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      throw new Error(`"${file.name}" excede o limite de ${MAX_FILE_SIZE_MB}MB.`);
    }
    const text = await lerArquivoXmlComEncoding(file);
    const detCount = (text.match(/<det[\s>]/g) || []).length;
    if (detCount > 1000) {
      throw new Error(`"${file.name}" contém muitos itens (máximo: 1000).`);
    }
    if (/<!DOCTYPE/i.test(text)) {
      throw new Error(`"${file.name}" contém declaração DOCTYPE não permitida.`);
    }
    return text;
  };

  const handleFile = async (file: File) => {
    setStatus('parsing');
    try {
      const text = await validarELerXmlArquivo(file);
      const data = carregarXmlParaPreview(text);
      toast({
        title: `NF-e Nº ${data.numero} carregada`,
        description: `${data.itens.length} item(ns) lido(s) de "${file.name}".`,
      });
    } catch (err: any) {
      toast({ title: 'Erro ao processar XML', description: err.message, variant: 'destructive' });
      setStatus('error');
    }
  };

  const handleFiles = async (filesInput: FileList | File[]) => {
    const arquivos = Array.from(filesInput).filter(f => f.name.toLowerCase().endsWith('.xml'));
    if (arquivos.length === 0) {
      toast({ title: 'Arquivo inválido', description: 'Selecione um ou mais arquivos .xml de NF-e.', variant: 'destructive' });
      return;
    }
    if (arquivos.length === 1) {
      await handleFile(arquivos[0]);
      return;
    }

    setResumoLote(null);
    setProcessandoLote({ acao: 'importar', atual: 0, total: arquivos.length });
    const erros: Array<{ chave: string; numero?: string; motivo: string }> = [];
    let sucesso = 0;
    let jaImportadas = 0;

    try {
      const { data: { user } } = await supabase.auth.getUser();
      const markupConfig = Number(config?.markup_padrao || 50) || 50;

      for (let i = 0; i < arquivos.length; i++) {
        const arq = arquivos[i];
        setProcessandoLote({ acao: 'importar', atual: i + 1, total: arquivos.length, chaveAtual: arq.name });
        try {
          const xml = await validarELerXmlArquivo(arq);
          const res = await processarEntradaXmlNoEstoque({
            xmlRaw: xml,
            lancarBoletos: lancarBoletosLote,
            markupConfig,
            userId: user?.id,
            forcarReprocessamento: false,
          });
          if (res.status === 'duplicate') {
            jaImportadas++;
          } else {
            sucesso++;
          }
        } catch (errArq: any) {
          erros.push({
            chave: arq.name,
            numero: arq.name,
            motivo: errArq?.message || 'Erro ao importar XML',
          });
        }
      }

      queryClient.invalidateQueries({ queryKey: ['nfe_importadas'] });
      queryClient.invalidateQueries({ queryKey: ['produtos'] });
      queryClient.invalidateQueries({ queryKey: ['produtos-search'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-produtos'] });
      queryClient.invalidateQueries({ queryKey: ['lotes'] });
      queryClient.invalidateQueries({ queryKey: ['financeiro-contas-pagar'] });

      setResumoLote({
        acao: 'Upload & Entrada de XMLs em Lote',
        total: arquivos.length,
        sucesso,
        jaImportadas,
        erros,
      });

      toast({
        title: 'Upload em lote concluído',
        description: `${sucesso} importada(s)${jaImportadas > 0 ? `, ${jaImportadas} já importada(s)` : ''}${erros.length > 0 ? `, ${erros.length} com falha` : ''}.`,
        variant: erros.length > 0 && sucesso === 0 ? 'destructive' : 'default',
      });
    } finally {
      setProcessandoLote(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  // Busca produto existente no catálogo com segurança (por código exato, case-insensitive, fábrica ou nome)
  const buscarProdutoExistente = async (cod?: string, nome?: string) => {
    const codLimpo = (cod || '').trim();
    if (codLimpo) {
      const { data: byCod } = await (supabase as any)
        .from('produtos')
        .select('id, codigo, codigo_fabrica, nome, aplicacao, estoque_total')
        .eq('codigo', codLimpo)
        .limit(1);
      if (byCod && byCod.length > 0) return byCod[0];

      const { data: byCodCi } = await (supabase as any)
        .from('produtos')
        .select('id, codigo, codigo_fabrica, nome, aplicacao, estoque_total')
        .ilike('codigo', codLimpo.replace(/[%_]/g, '\\$&'))
        .limit(1);
      if (byCodCi && byCodCi.length > 0) return byCodCi[0];

      const { data: byFab } = await (supabase as any)
        .from('produtos')
        .select('id, codigo, codigo_fabrica, nome, aplicacao, estoque_total')
        .eq('codigo_fabrica', codLimpo)
        .limit(1);
      if (byFab && byFab.length > 0) return byFab[0];
    }

    const nomeLimpo = (nome || '').trim();
    if (nomeLimpo) {
      const escapedNome = nomeLimpo.replace(/[%_]/g, '\\$&');
      const { data: byNome } = await (supabase as any)
        .from('produtos')
        .select('id, codigo, codigo_fabrica, nome, aplicacao, estoque_total')
        .ilike('nome', escapedNome)
        .limit(1);
      if (byNome && byNome.length > 0) return byNome[0];
    }

    return null;
  };

  // Analisa cada item: existe no catálogo? criar na entrada ou somar ao estoque?
  useEffect(() => {
    if (status !== 'preview' || !nfeData) return;
    let cancelled = false;
    (async () => {
      setAnalisando(true);
      const result: ItemAcao[] = [];
      for (let i = 0; i < nfeData.itens.length; i++) {
        const item = nfeData.itens[i];
        // Preserva caso já tenha sido cadastrado/somado manualmente durante este preview
        if (acoes[i]?.jaCadastradoNesteLote) {
          result.push(acoes[i]);
          continue;
        }

        const qtdItem = Math.max(1, Math.round(Number(item.qCom || 1)));
        const prod = await buscarProdutoExistente(item.cProd, item.xProd);

        if (prod) {
          const estoqueAtual = Number(prod.estoque_total ?? 0);
          const estoqueNovo = estoqueAtual + qtdItem;
          result.push({
            acao: 'atualizar',
            produtoId: prod.id,
            produtoNome: prod.nome,
            aplicacao: prod.aplicacao,
            estoqueAtual,
            estoqueNovo,
            jaCadastradoNesteLote: false,
          });
        } else {
          result.push({
            acao: 'criar',
            estoqueAtual: 0,
            estoqueNovo: qtdItem,
            jaCadastradoNesteLote: false,
          });
        }
      }
      if (!cancelled) {
        setAcoes(result);
        setAnalisando(false);
      }
    })();
    return () => { cancelled = true; };
  }, [status, nfeData?.chaveAcesso]);

  const handleSalvarProdutoModal = async (data: Record<string, any>) => {
    if (!itemParaCadastrar || !nfeData) return;
    setSavingModal(true);
    try {
      const item = itemParaCadastrar.item;
      const index = itemParaCadastrar.index;
      const loteModal = data._lote;
      delete data._lote;
      delete data.preco_custo;
      delete data.frete_custo;

      const qtdEntrada = Math.max(
        1,
        Math.round(Number(loteModal?.quantidade) > 0 ? Number(loteModal.quantidade) : Number(item.qCom || 1))
      );
      const custoUnit = Number(loteModal?.preco_custo) > 0 ? Number(loteModal.preco_custo) : Number(item.vUnCom || 0);
      const fornNome = (
        loteModal?.fornecedor ||
        data.marca ||
        (nfeData.emitenteNome && !nfeData.emitenteNome.includes('DISTRIBUIDORA / FORNECEDOR') ? nfeData.emitenteNome : '') ||
        '—'
      ).trim();

      const codItem = (data.codigo_fabrica || data.codigo || item.cProd || `PRD-${Date.now().toString().slice(-6)}`).trim();

      // Colunas permitidas na tabela produtos (remove frete_custo/preco_custo que pertencem a lotes)
      const COLUNAS_PRODUTOS = [
        'codigo', 'codigo_fabrica', 'codigo_interno', 'nome', 'marca', 'aplicacao',
        'ncm', 'preco_venda', 'markup_percentual', 'estoque_minimo', 'estoque_total',
        'categoria', 'tipo_veiculo', 'icms_percentual', 'ipi_percentual',
        'pis_percentual', 'cofins_percentual', 'localizacao', 'imagem_url', 'imagens'
      ];

      // Verifica se o produto já existe no catálogo para SOMAR ao estoque em vez de falhar por código duplicado
      const prodExistente = await buscarProdutoExistente(codItem, data.nome);
      const estoquePrevio = prodExistente ? Number(prodExistente.estoque_total || 0) : 0;
      const novoEstoque = estoquePrevio + qtdEntrada;

      const rawPayload: Record<string, any> = {
        codigo: prodExistente?.codigo || codItem,
        codigo_fabrica: (data.codigo_fabrica || codItem).trim(),
        codigo_interno: (data.codigo_interno || '').trim(),
        ...data,
        marca: (data.marca || fornNome || 'Geral').trim(),
        aplicacao: (data.aplicacao || 'A definir / Consultar catálogo').trim(),
        categoria: data.categoria || 'Geral',
        tipo_veiculo: data.tipo_veiculo || 'Carro',
        estoque_total: novoEstoque,
        estoque_minimo: Number(data.estoque_minimo || 1),
        markup_percentual: Number(data.markup_percentual || 50),
        localizacao: data.localizacao || 'Corredor A-Prateleira 01-G-01',
      };

      const payload: Record<string, any> = {};
      for (const col of COLUNAS_PRODUTOS) {
        if (rawPayload[col] !== undefined) {
          payload[col] = rawPayload[col];
        }
      }

      let savedProd: any = null;
      if (prodExistente) {
        const { data: updated, error: updErr } = await (supabase as any)
          .from('produtos')
          .update(payload)
          .eq('id', prodExistente.id)
          .select('id, codigo, nome, aplicacao, estoque_total')
          .single();
        if (updErr) throw updErr;
        savedProd = updated;
      } else {
        const { data: inserted, error: prodErr } = await (supabase as any)
          .from('produtos')
          .insert(payload)
          .select('id, codigo, nome, aplicacao, estoque_total')
          .single();
        if (prodErr) throw prodErr;
        savedProd = inserted;
      }

      // Registra o lote de entrada fiscal com preço de custo e chave da NF-e
      await (supabase as any).from('lotes').insert({
        produto_id: savedProd.id,
        fornecedor: fornNome,
        preco_custo: custoUnit,
        quantidade: qtdEntrada,
        data_entrada: (nfeData.dataEmissao || new Date().toISOString()).split('T')[0],
        nfe_chave: nfeData.chaveAcesso || null,
      });

      // Atualiza o item na nota fiscal em memória para refletir nome, código, custo, quantidade e fornecedor reais
      setNfeData(prev => {
        if (!prev) return prev;
        const novosItens = [...prev.itens];
        const itemAtualizado: NFeItem = {
          ...item,
          cProd: savedProd.codigo || codItem,
          xProd: savedProd.nome || data.nome,
          ncm: data.ncm || item.ncm || '',
          qCom: qtdEntrada,
          vUnCom: custoUnit,
          vProd: Math.round(qtdEntrada * custoUnit * 100) / 100,
          custoRealUnitario: custoUnit,
          custoRealTotal: Math.round(qtdEntrada * custoUnit * 100) / 100,
          pICMS: Number(data.icms_percentual ?? item.pICMS ?? 0),
          pIPI: Number(data.ipi_percentual ?? item.pIPI ?? 0),
          pPIS: Number(data.pis_percentual ?? item.pPIS ?? 0),
          pCOFINS: Number(data.cofins_percentual ?? item.pCOFINS ?? 0),
        };
        if (index < novosItens.length) {
          novosItens[index] = itemAtualizado;
        } else {
          novosItens.push(itemAtualizado);
        }
        const novoTotal = novosItens.reduce((acc, it) => acc + (Number(it.custoRealTotal || (it.qCom * it.vUnCom))), 0);
        const novoEmitente =
          prev.emitenteNome.includes('DISTRIBUIDORA / FORNECEDOR') && fornNome && fornNome !== '—'
            ? fornNome
            : prev.emitenteNome;
        return {
          ...prev,
          emitenteNome: novoEmitente,
          valorTotal: novoTotal > 0 ? novoTotal : prev.valorTotal,
          itens: novosItens,
        };
      });

      // Atualiza o status da linha na tabela para confirmar o cadastro e soma no estoque
      setAcoes(prev => {
        const copy = [...prev];
        copy[index] = {
          acao: 'atualizar',
          produtoId: savedProd.id,
          produtoNome: savedProd.nome,
          aplicacao: savedProd.aplicacao,
          estoqueAtual: estoquePrevio,
          estoqueNovo: novoEstoque,
          jaCadastradoNesteLote: true,
        };
        return copy;
      });

      // Invalida cache de produtos no React Query para aparecer imediatamente em /produtos
      queryClient.invalidateQueries({ queryKey: ['produtos'] });
      queryClient.invalidateQueries({ queryKey: ['produtos-search'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-produtos'] });
      queryClient.invalidateQueries({ queryKey: ['lotes'] });

      toast({
        title: prodExistente ? 'Estoque somado ao produto!' : 'Produto criado na entrada da NF-e!',
        description: `${savedProd.nome}: +${qtdEntrada} un somada(s) ao estoque (Total: ${novoEstoque} un).`,
      });

      setItemParaCadastrar(null);
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar produto da NF-e',
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setSavingModal(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) {
      handleFiles(e.dataTransfer.files);
    }
  };

  // Helper reutilizável para dar entrada no estoque (unitário e em lote)
  const processarEntradaXmlNoEstoque = async (opcoes: {
    xmlRaw: string;
    dadosParsed?: NFeData;
    acoesCustom?: ItemAcao[];
    duplicatasCustom?: Array<{ numero: string; vencimento: string; valor: number }>;
    qtdBoletosCustom?: number;
    primeiroVencimentoCustom?: string;
    lancarBoletos: boolean;
    statusInicialBoletos?: 'pendente' | 'pago';
    dataPagamentoBoletos?: string;
    parcelasPagasBoletos?: number[];
    despesasCompra?: DespesaCompraItemInput[];
    markupConfig: number;
    userId?: string;
    forcarReprocessamento?: boolean;
  }): Promise<{
    status: 'imported' | 'duplicate';
    processados: number;
    totalItensXml: number;
    falhasItens: Array<{ item: string; erro: string }>;
    data: NFeData;
  }> => {
    const data = opcoes.dadosParsed || parseNFeXML(opcoes.xmlRaw);

    const { data: existingList } = await (supabase as any)
      .from('nfe_importadas')
      .select('id, status')
      .eq('chave_acesso', data.chaveAcesso)
      .limit(1);
    const existing = existingList?.[0];

    if (existing && !opcoes.forcarReprocessamento) {
      const { data: lotesExistentes } = await (supabase as any)
        .from('lotes')
        .select('id')
        .eq('nfe_chave', data.chaveAcesso)
        .limit(1);

      const jaCadastrouNoPreview = (opcoes.acoesCustom || []).some(a => a?.jaCadastradoNesteLote);
      if (lotesExistentes && lotesExistentes.length > 0 && !jaCadastrouNoPreview) {
        if (existing.status !== 'processada') {
          try {
            await (supabase as any)
              .from('nfe_importadas')
              .update({ status: 'processada' })
              .eq('id', existing.id);
          } catch {}
        }
        return {
          status: 'duplicate',
          processados: 0,
          totalItensXml: data.itens.length,
          falhasItens: [],
          data,
        };
      }
    }

    let processados = 0;
    const falhasItens: Array<{ item: string; erro: string }> = [];

    for (let idx = 0; idx < data.itens.length; idx++) {
      const item = data.itens[idx];
      const acao = opcoes.acoesCustom?.[idx];
      const qtdItem = Math.max(1, Math.round(Number(item.qCom || 1)));
      if (acao?.acao === 'ignorar') continue;

      if (acao?.jaCadastradoNesteLote) {
        processados++;
        continue;
      }

      try {
        let produtoId: string;
        const codItem = (item.cProd || `PRD-${Date.now().toString().slice(-6)}-${idx + 1}`).trim();
        const custoUnitarioReal =
          Number(item.custoRealUnitario) > 0 ? Number(item.custoRealUnitario) : Number(item.vUnCom || 0);

        let prodExistente: any = null;
        if (acao?.produtoId) {
          const { data: byId } = await (supabase as any)
            .from('produtos')
            .select('id, estoque_total')
            .eq('id', acao.produtoId)
            .limit(1);
          prodExistente = byId?.[0] || null;
        }
        if (!prodExistente) {
          prodExistente = await buscarProdutoExistente(codItem, item.xProd);
        }

        const somarAoExistente = async (prod: any) => {
          const estoquePrevio = Number(prod.estoque_total || 0);
          const novoEstoque = estoquePrevio + qtdItem;
          const updateFields: Record<string, any> = {
            estoque_total: novoEstoque,
            icms_percentual: item.pICMS || 0,
            ipi_percentual: item.pIPI || 0,
            pis_percentual: item.pPIS || 0,
            cofins_percentual: item.pCOFINS || 0,
            updated_at: new Date().toISOString(),
          };
          if (item.cEan) {
            updateFields.codigo_interno = item.cEan;
          }
          const { error: updErr } = await (supabase as any)
            .from('produtos')
            .update(updateFields)
            .eq('id', prod.id);
          if (updErr) throw updErr;
          return prod.id as string;
        };

        if (prodExistente) {
          produtoId = await somarAoExistente(prodExistente);
        } else {
          const precoVendaSugerido =
            custoUnitarioReal > 0
              ? Math.round(custoUnitarioReal * (1 + opcoes.markupConfig / 100) * 100) / 100
              : 0;

          const { data: novoProd, error: insertErr } = await (supabase as any)
            .from('produtos')
            .insert({
              codigo: codItem,
              codigo_fabrica: codItem,
              codigo_interno: item.cEan || '',
              nome: (item.xProd || `Peça NF ${data.numero}`).trim(),
              ncm: item.ncm || '',
              marca: (data.emitenteNome && !data.emitenteNome.includes('DISTRIBUIDORA / FORNECEDOR') ? data.emitenteNome : 'Geral').trim(),
              aplicacao: 'A definir / Consultar compatibilidade',
              categoria: 'Geral',
              tipo_veiculo: 'Carro',
              estoque_total: qtdItem,
              estoque_minimo: 1,
              preco_venda: precoVendaSugerido,
              markup_percentual: opcoes.markupConfig,
              localizacao: 'Corredor A-Prateleira 01-G-01',
              icms_percentual: item.pICMS || 0,
              ipi_percentual: item.pIPI || 0,
              pis_percentual: item.pPIS || 0,
              cofins_percentual: item.pCOFINS || 0,
            })
            .select('id')
            .single();

          if (insertErr) {
            // Se houver colisão de código UNIQUE (ex.: mesmo cProd em outro item/case), localiza e soma sem abortar a nota
            const colidiuCodigo =
              insertErr.code === '23505' || String(insertErr.message || '').toLowerCase().includes('duplicate key');
            if (colidiuCodigo) {
              const encontrado = await buscarProdutoExistente(codItem, item.xProd);
              if (encontrado) {
                produtoId = await somarAoExistente(encontrado);
              } else {
                const codUnico = `${codItem}-${idx + 1}`;
                const { data: retryProd, error: retryErr } = await (supabase as any)
                  .from('produtos')
                  .insert({
                    codigo: codUnico,
                    codigo_fabrica: codItem,
                    codigo_interno: item.cEan || '',
                    nome: (item.xProd || `Peça NF ${data.numero}`).trim(),
                    ncm: item.ncm || '',
                    marca: (data.emitenteNome && !data.emitenteNome.includes('DISTRIBUIDORA / FORNECEDOR') ? data.emitenteNome : 'Geral').trim(),
                    aplicacao: 'A definir / Consultar compatibilidade',
                    categoria: 'Geral',
                    tipo_veiculo: 'Carro',
                    estoque_total: qtdItem,
                    estoque_minimo: 1,
                    preco_venda: precoVendaSugerido,
                    markup_percentual: opcoes.markupConfig,
                    localizacao: 'Corredor A-Prateleira 01-G-01',
                    icms_percentual: item.pICMS || 0,
                    ipi_percentual: item.pIPI || 0,
                    pis_percentual: item.pPIS || 0,
                    cofins_percentual: item.pCOFINS || 0,
                  })
                  .select('id')
                  .single();
                if (retryErr) throw retryErr;
                produtoId = (retryProd as any).id;
              }
            } else {
              throw insertErr;
            }
          } else {
            produtoId = (novoProd as any).id;
          }
        }

        await (supabase as any).from('lotes').insert({
          produto_id: produtoId,
          fornecedor: data.emitenteNome || '—',
          preco_custo: custoUnitarioReal,
          quantidade: qtdItem,
          data_entrada: (data.dataEmissao || new Date().toISOString()).split('T')[0],
          nfe_chave: data.chaveAcesso,
        });

        processados++;
      } catch (itemErr: any) {
        falhasItens.push({
          item: `${item.cProd || idx + 1} - ${item.xProd || 'Item'}`,
          erro: itemErr?.message || 'Erro ao gravar item',
        });
      }
    }

    const nfePayload = {
      chave_acesso: data.chaveAcesso,
      numero: data.numero,
      serie: data.serie,
      emitente_cnpj: data.emitenteCnpj,
      emitente_nome: data.emitenteNome,
      destinatario_cnpj: data.destinatarioCnpj || null,
      data_emissao: (data.dataEmissao || new Date().toISOString()).split('T')[0],
      valor_total: data.valorTotal,
      tipo: 'entrada',
      status: 'processada',
      xml_raw: opcoes.xmlRaw,
      imported_by: opcoes.userId,
    };

    if (existing) {
      await (supabase as any).from('nfe_importadas').update(nfePayload).eq('id', existing.id);
    } else {
      await (supabase as any).from('nfe_importadas').insert(nfePayload);
    }

    if (opcoes.lancarBoletos && data.valorTotal > 0) {
      try {
        const dups = opcoes.duplicatasCustom ?? extrairDuplicatasXmlNFe(opcoes.xmlRaw);
        const qtdParcelas = opcoes.qtdBoletosCustom ?? (dups.length > 0 ? dups.length : 1);
        const primeiroVenc = opcoes.primeiroVencimentoCustom ?? (dups[0]?.vencimento || addDaysIsoDate(todayIsoDate(), 30));
        const usarDupsXml = dups.length > 0 && dups.length === qtdParcelas;

        const novosBoletos: ContaPagarBoleto[] = usarDupsXml
          ? dups.map((dup, idx) => {
            const parcelaNumero = idx + 1;
            const estaPaga = opcoes.parcelasPagasBoletos
              ? opcoes.parcelasPagasBoletos.includes(parcelaNumero)
              : opcoes.statusInicialBoletos === 'pago';
            return {
              id:
                typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                  ? crypto.randomUUID()
                  : `nfe-dup-${Date.now()}-${idx}`,
              tipo: 'compra',
              categoria: 'Mercadoria / Estoque',
              fornecedor: data.emitenteNome || 'Fornecedor NF-e',
              numero_nota: data.numero || '',
              nfe_chave: data.chaveAcesso,
              descricao: `NF-e Compra Nº ${data.numero} (Dup ${dup.numero})`,
              parcela_numero: parcelaNumero,
              parcela_total: dups.length,
              valor: dup.valor,
              data_vencimento: dup.vencimento,
              data_pagamento: estaPaga ? (opcoes.dataPagamentoBoletos || todayIsoDate()) : null,
              status: estaPaga ? 'pago' : dup.vencimento < todayIsoDate() ? 'vencido' : 'pendente',
              linha_digitavel: '',
              created_at: new Date().toISOString(),
            };
          })
          : gerarParcelasContaPagar({
            tipo: 'compra',
            categoria: 'Mercadoria / Estoque',
            fornecedor: data.emitenteNome || 'Fornecedor NF-e',
            numero_nota: data.numero || '',
            nfe_chave: data.chaveAcesso,
            descricao: `NF-e Compra Nº ${data.numero}`,
            valorTotal: data.valorTotal,
            parcelas: qtdParcelas,
            primeiroVencimento: primeiroVenc,
            statusInicial: opcoes.statusInicialBoletos,
            dataPagamento: opcoes.dataPagamentoBoletos,
            parcelasPagas: opcoes.parcelasPagasBoletos,
          });

        const despesasGeradas = gerarDespesasAcessoriaCompra({
          fornecedor: data.emitenteNome || 'Fornecedor NF-e',
          numero_nota: data.numero || '',
          nfe_chave: data.chaveAcesso,
          despesas: opcoes.despesasCompra || [],
        });

        await substituirContasPorChaveNfe(data.chaveAcesso, [...novosBoletos, ...despesasGeradas]);
      } catch (finErr) {
        console.warn('Falha não bloqueante ao lançar boletos no financeiro:', finErr);
      }
    }

    return {
      status: 'imported',
      processados,
      totalItensXml: data.itens.length,
      falhasItens,
      data,
    };
  };

  const salvarXmlBaixadoNoBanco = async (xmlRaw: string, userId?: string) => {
    const data = parseNFeXML(xmlRaw);
    const [{ data: existingList }, loteRes, finRes] = await Promise.all([
      (supabase as any)
        .from('nfe_importadas')
        .select('id, status')
        .eq('chave_acesso', data.chaveAcesso)
        .limit(1),
      (async () => {
        try {
          return await (supabase as any).from('lotes').select('id').eq('nfe_chave', data.chaveAcesso).limit(1);
        } catch {
          return { data: [] };
        }
      })(),
      (async () => {
        try {
          return await (supabase as any)
            .from('financeiro_contas_pagar')
            .select('id')
            .eq('nfe_chave', data.chaveAcesso)
            .limit(1);
        } catch {
          return { data: [] };
        }
      })(),
    ]);
    const existing = existingList?.[0];
    const jaTemEntrada =
      existing?.status === 'processada' ||
      (Array.isArray(loteRes?.data) && loteRes.data.length > 0) ||
      (Array.isArray(finRes?.data) && finRes.data.length > 0);

    const payload = {
      chave_acesso: data.chaveAcesso,
      numero: data.numero,
      serie: data.serie,
      emitente_cnpj: data.emitenteCnpj,
      emitente_nome: data.emitenteNome,
      destinatario_cnpj: data.destinatarioCnpj || null,
      data_emissao: (data.dataEmissao || new Date().toISOString()).split('T')[0],
      valor_total: data.valorTotal,
      tipo: 'entrada',
      status: jaTemEntrada ? 'processada' : 'baixada',
      xml_raw: xmlRaw,
      imported_by: userId,
    };

    if (existing) {
      await (supabase as any).from('nfe_importadas').update(payload).eq('id', existing.id);
    } else {
      await (supabase as any).from('nfe_importadas').insert(payload);
    }
    return data;
  };

  const handleMarcarComoFeitoDFe = async (n: NotaRecebidaDFe) => {
    try {
      const ch = String(n.chaveAcesso || '').replace(/\D/g, '');
      const { data: { user } } = await supabase.auth.getUser();
      const { data: existingList } = await (supabase as any)
        .from('nfe_importadas')
        .select('id, xml_raw')
        .eq('chave_acesso', ch)
        .limit(1);
      const existing = existingList?.[0];
      const xmlAtual = existing?.xml_raw || xmlsEmMemoria[ch] || n.xmlRaw || null;
      const payload = {
        chave_acesso: ch,
        numero: String(n.numero || '1'),
        serie: String(n.serie || '1'),
        emitente_cnpj: String(n.emitenteCnpj || '').replace(/\D/g, ''),
        emitente_nome: n.emitenteNome || 'FORNECEDOR',
        destinatario_cnpj: String(cnpjEmpresa || n.destinatarioCnpj || '').replace(/\D/g, '') || null,
        data_emissao: (n.dataEmissao || todayIsoDate()).split('T')[0],
        valor_total: Number(n.valorTotal || 0),
        tipo: 'entrada',
        status: 'processada',
        xml_raw: xmlAtual,
        imported_by: user?.id,
      };
      if (existing) {
        await (supabase as any).from('nfe_importadas').update(payload).eq('id', existing.id);
      } else {
        await (supabase as any).from('nfe_importadas').insert(payload);
      }
      setListaDFe((prev) =>
        prev.map((item) =>
          item.chaveAcesso === n.chaveAcesso
            ? { ...item, importadaNoEstoque: true, baixadaNoBanco: true }
            : item,
        ),
      );
      queryClient.invalidateQueries({ queryKey: ['nfe_importadas'] });
      toast({
        title: `Nota Nº ${n.numero} marcada como Feito!`,
        description: 'Status salvo no banco de dados.',
      });
    } catch (err: any) {
      toast({
        title: 'Erro ao marcar nota como Feito',
        description: err?.message || 'Tente novamente.',
        variant: 'destructive',
      });
    }
  };

  const handleImport = async (forcarReprocessamento = false) => {
    if (!nfeData) return;
    setStatus('importing');

    try {
      const markupConfig = Number(config?.markup_padrao || 50) || 50;
      const { data: { user } } = await supabase.auth.getUser();
      const parseNumBr = (v: string): number => {
        const s = String(v || '').trim();
        const norm = s.includes(',') && s.includes('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(',', '.');
        return parseFloat(norm) || 0;
      };
      const res = await processarEntradaXmlNoEstoque({
        xmlRaw: xmlText,
        dadosParsed: nfeData,
        acoesCustom: acoes,
        duplicatasCustom: duplicatasXml,
        qtdBoletosCustom: qtdBoletosNfe,
        primeiroVencimentoCustom: primeiroVencimentoNfe,
        lancarBoletos: lancarBoletosFinanceiro,
        statusInicialBoletos: statusInicialNfe,
        dataPagamentoBoletos: dataPagamentoNfe,
        parcelasPagasBoletos: parcelasPagasNfe ?? undefined,
        despesasCompra: despesasDraftToInputs(despesasCompraNfe, parseNumBr),
        markupConfig,
        userId: user?.id,
        forcarReprocessamento,
      });

      if (res.status === 'duplicate') {
        setStatus('duplicate');
        return;
      }

      queryClient.invalidateQueries({ queryKey: ['financeiro-contas-pagar'] });
      queryClient.invalidateQueries({ queryKey: ['produtos'] });
      queryClient.invalidateQueries({ queryKey: ['produtos-search'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-produtos'] });
      queryClient.invalidateQueries({ queryKey: ['lotes'] });
      queryClient.invalidateQueries({ queryKey: ['nfe_importadas'] });

      setListaDFe(prev =>
        prev.map(item =>
          item.chaveAcesso === nfeData.chaveAcesso
            ? {
                ...item,
                importadaNoEstoque: true,
                baixadaNoBanco: true,
                temXmlCompleto: true,
                temXmlLocal: true,
              }
            : item,
        ),
      );

      setImportedCount(res.processados);
      setStatus('done');
      if (res.falhasItens.length > 0) {
        toast({
          title: `Entrada parcial (${res.processados}/${res.totalItensXml} itens)`,
          description: `${res.falhasItens.length} item(ns) falharam: ${res.falhasItens.map(f => `${f.item} (${f.erro})`).slice(0, 2).join('; ')}`,
          variant: 'destructive',
        });
      } else {
        toast({
          title: 'Entrada no estoque concluída!',
          description: `${res.processados} de ${res.totalItensXml} item(ns) criado(s)/somado(s) ao estoque com sucesso.`,
        });
      }
    } catch (err: any) {
      toast({ title: 'Erro ao importar', description: err.message, variant: 'destructive' });
      setStatus('error');
    }
  };

  const dispararDownloadArquivoXml = (xmlStr: string, numero: string, chave: string) => {
    const blob = new Blob([xmlStr], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `NFe-${numero || 'nota'}-${(chave || '').slice(-8)}.xml`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const contadoresDFe = useMemo(() => {
    let pendentes = 0;
    let baixadas = 0;
    let feitas = 0;
    for (const n of listaDFe) {
      const st = obterStatusNotaDFe(n).status;
      if (st === 'feito') feitas++;
      else if (st === 'baixado') baixadas++;
      else if (st === 'pendente') pendentes++;
    }
    return { todas: listaDFe.length, pendentes, baixadas, feitas };
  }, [listaDFe, nfeImportadasPorChave, xmlsEmMemoria]);

  const listaDFeFiltrada = useMemo(() => {
    const q = filtroDFe.trim().toLowerCase();
    return listaDFe.filter((n) => {
      const st = obterStatusNotaDFe(n).status;
      if (filtroStatusDFe === 'pendentes' && st !== 'pendente') return false;
      if (filtroStatusDFe === 'baixadas' && st !== 'baixado') return false;
      if (filtroStatusDFe === 'feitas' && st !== 'feito') return false;
      if (!q) return true;
      return (
        (n.numero || '').toLowerCase().includes(q) ||
        (n.emitenteNome || '').toLowerCase().includes(q) ||
        (n.emitenteCnpj || '').toLowerCase().includes(q) ||
        (n.chaveAcesso || '').toLowerCase().includes(q)
      );
    });
  }, [listaDFe, filtroDFe, filtroStatusDFe, nfeImportadasPorChave, xmlsEmMemoria]);

  const toggleSelecionadaDFe = (chave: string) => {
    setSelecionadasDFe(prev => {
      const next = new Set(prev);
      if (next.has(chave)) next.delete(chave);
      else next.add(chave);
      return next;
    });
  };

  const selecionarTodasVisiveisDFe = () => {
    const todasVisiveisMarcadas =
      listaDFeFiltrada.length > 0 && listaDFeFiltrada.every(n => selecionadasDFe.has(n.chaveAcesso));
    setSelecionadasDFe(prev => {
      const next = new Set(prev);
      if (todasVisiveisMarcadas) {
        listaDFeFiltrada.forEach(n => next.delete(n.chaveAcesso));
      } else {
        listaDFeFiltrada.forEach(n => next.add(n.chaveAcesso));
      }
      return next;
    });
  };

  const selecionarPendentesDFe = () => {
    const pendentes = listaDFeFiltrada.filter(n => {
      const st = obterStatusNotaDFe(n).status;
      return st !== 'feito' && st !== 'cancelada';
    });
    setSelecionadasDFe(new Set(pendentes.map(n => n.chaveAcesso)));
  };

  const valorTotalSelecionadasDFe = useMemo(() => {
    return listaDFe
      .filter(n => selecionadasDFe.has(n.chaveAcesso))
      .reduce((acc, n) => acc + Number(n.valorTotal || 0), 0);
  }, [listaDFe, selecionadasDFe]);

  const executarBaixaLote = async (modo: 'baixar' | 'importar' | 'download') => {
    const chaves = Array.from(selecionadasDFe);
    if (chaves.length === 0) return;

    setResumoLote(null);
    setProcessandoLote({ acao: modo, atual: 0, total: chaves.length });

    try {
      const lote = await baixarXmlSefazEmLote({
        chaves,
        cnpjDestinatario: cnpjEmpresa,
        ufEmitente: ufEmpresa,
        tokenFocus,
        ambiente: ambienteSefaz,
        manifestarCiencia: manifestarCienciaLote,
        xmlsEmMemoria,
        onProgress: (atual, total, chaveAtual) => {
          setProcessandoLote({ acao: modo, atual, total, chaveAtual });
        },
      });

      const novosXmls: Record<string, string> = {};
      const erros: Array<{ chave: string; numero?: string; motivo: string }> = [];
      let sucesso = 0;
      let jaImportadas = 0;

      const { data: { user } } = await supabase.auth.getUser();
      const markupConfig = Number(config?.markup_padrao || 50) || 50;

      for (const itemRes of lote.resultados) {
        const notaMeta = listaDFe.find(n => n.chaveAcesso === itemRes.chaveAcesso);
        if (!itemRes.ok || !itemRes.xmlText) {
          erros.push({
            chave: itemRes.chaveAcesso,
            numero: notaMeta?.numero,
            motivo: itemRes.erro || 'XML indisponível na SEFAZ',
          });
          continue;
        }

        novosXmls[itemRes.chaveAcesso] = itemRes.xmlText;

        try {
          if (modo === 'baixar') {
            await salvarXmlBaixadoNoBanco(itemRes.xmlText, user?.id);
            sucesso++;
          } else if (modo === 'importar') {
            const entRes = await processarEntradaXmlNoEstoque({
              xmlRaw: itemRes.xmlText,
              lancarBoletos: lancarBoletosLote,
              markupConfig,
              userId: user?.id,
              forcarReprocessamento: false,
            });
            if (entRes.status === 'duplicate') {
              jaImportadas++;
            } else {
              if (entRes.falhasItens.length > 0) {
                erros.push({
                  chave: itemRes.chaveAcesso,
                  numero: notaMeta?.numero || entRes.data.numero,
                  motivo: `${entRes.processados}/${entRes.totalItensXml} itens importados; falhas: ${entRes.falhasItens.map(f => f.item).slice(0, 2).join(', ')}`,
                });
              }
              sucesso++;
            }
          } else {
            const parsed = parseNFeXML(itemRes.xmlText);
            dispararDownloadArquivoXml(itemRes.xmlText, parsed.numero, itemRes.chaveAcesso);
            await salvarXmlBaixadoNoBanco(itemRes.xmlText, user?.id);
            sucesso++;
          }
        } catch (errProc: any) {
          erros.push({
            chave: itemRes.chaveAcesso,
            numero: notaMeta?.numero,
            motivo: errProc?.message || 'Erro ao processar XML',
          });
        }
      }

      if (Object.keys(novosXmls).length > 0) {
        setXmlsEmMemoria(prev => ({ ...prev, ...novosXmls }));
        setListaDFe(prev =>
          prev.map(n => {
            const xmlNovo = novosXmls[n.chaveAcesso];
            if (!xmlNovo) return n;
            const deuErro = erros.some(e => e.chave === n.chaveAcesso);
            return {
              ...n,
              temXmlLocal: true,
              temXmlCompleto: true,
              xmlRaw: xmlNovo,
              importadaNoEstoque: modo === 'importar' && !deuErro ? true : n.importadaNoEstoque,
              tipoDocumento: 'procNFe',
            };
          })
        );
      }

      queryClient.invalidateQueries({ queryKey: ['nfe_importadas'] });
      if (modo === 'importar') {
        queryClient.invalidateQueries({ queryKey: ['produtos'] });
        queryClient.invalidateQueries({ queryKey: ['produtos-search'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard-produtos'] });
        queryClient.invalidateQueries({ queryKey: ['lotes'] });
        queryClient.invalidateQueries({ queryKey: ['financeiro-contas-pagar'] });
      }

      const acaoLabel =
        modo === 'baixar'
          ? 'Download de XMLs em Lote'
          : modo === 'importar'
            ? 'Baixa + Entrada no Estoque em Lote'
            : 'Exportação de Arquivos .XML em Lote';

      setResumoLote({
        acao: acaoLabel,
        total: chaves.length,
        sucesso,
        jaImportadas,
        erros,
      });

      toast({
        title: `${acaoLabel} concluído`,
        description: `${sucesso} processada(s)${jaImportadas > 0 ? `, ${jaImportadas} já importada(s)` : ''}${erros.length > 0 ? `, ${erros.length} com erro` : ''}.`,
        variant: erros.length > 0 && sucesso === 0 ? 'destructive' : 'default',
      });
    } catch (err: any) {
      toast({ title: 'Falha na operação em lote', description: err.message, variant: 'destructive' });
    } finally {
      setProcessandoLote(null);
    }
  };

  const reset = () => {
    setStatus('idle');
    setNfeData(null);
    setXmlText('');
    setAcoes([]);
    setDuplicatasXml([]);
    setQtdBoletosNfe(1);
    const hoje = todayIsoDate();
    setStatusInicialNfe('pendente');
    setDataPagamentoNfe(hoje);
    setParcelasPagasNfe(null);
    setDespesasCompraNfe(createEmptyDespesasCompraDraft(hoje));
    setChaveInput('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const colarChave = async () => {
    try {
      const texto = await navigator.clipboard.readText();
      const apenasDigitos = texto.replace(/\D/g, '').slice(0, 44);
      setChaveInput(apenasDigitos);
      if (apenasDigitos.length === 44) {
        toast({ title: 'Chave colada!', description: '44 dígitos identificados com sucesso.' });
      }
    } catch {
      toast({ title: 'Permissão necessária', description: 'Cole manualmente com Ctrl+V.', variant: 'destructive' });
    }
  };

  // Itens da nota selecionada para exibição na Grade de Custos
  const itensGradeNota = useMemo<NFeItem[]>(() => {
    if (!notaSelecionadaGrade || !notaSelecionadaGrade.xml_raw) return [];
    try {
      const parsed = parseNFeXML(notaSelecionadaGrade.xml_raw);
      return parsed.itens || [];
    } catch (e) {
      console.error('Erro ao fazer parse do XML da nota:', e);
      return [];
    }
  }, [notaSelecionadaGrade]);

  const handleDownloadXml = (nota: Partial<DocumentoFiscalHistorico>) => {
    if (!nota?.xml_raw || !nota.xml_raw.trim().startsWith('<')) {
      toast({ title: 'XML não disponível', description: 'Este documento não possui o XML completo armazenado.', variant: 'destructive' });
      return;
    }
    const prefixo = nota.categoria === 'nfce' ? 'NFCe' : 'NFe';
    const blob = new Blob([nota.xml_raw], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${prefixo}-${nota.numero || 'nota'}-${(nota.chave_acesso || '').slice(-8)}.xml`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast({ title: 'Download iniciado', description: 'Arquivo XML baixado com sucesso.' });
  };

  const handleAbrirDocumentoFiscal = (nota: DocumentoFiscalHistorico) => {
    const doc = construirDocumentoParaImpressao(nota, config || {});
    if (doc.isNfce) {
      setCupomVisualizacao({ dados: doc.dados, resultado: doc.resultado });
    } else {
      setDanfeDevolucao({ dados: doc.dados, resultado: doc.resultado });
    }
  };

  const handleAbrirEtiquetaHistorico = (nota: DocumentoFiscalHistorico) => {
    const { dados, resultado, isNfce } = construirDocumentoParaImpressao(nota, config || {});
    setEtiquetaHistorico({
      numeroVenda: dados.vendaNumero,
      dataEmissao: dados.dataEmissao,
      chaveNfe: resultado.chaveAcesso,
      modelo: isNfce ? '65' : '55',
      numeroNfe: !isNfce ? String(dados.numero) : undefined,
      numeroNfce: isNfce ? String(dados.numero) : undefined,
      serie: dados.serie,
      protocolo: resultado.protocoloAutorizacao,
      finalidade: dados.finalidade,
      naturezaOperacao: dados.naturezaOperacao,
      valorTotal: dados.totalVenda,
      freteTransportadora: dados.freteTransportadora,
      freteValor: dados.freteValor,
      remetente: {
        nomeFantasia: dados.emitente.nomeFantasia || dados.emitente.razaoSocial || 'Emitente',
        razaoSocial: dados.emitente.razaoSocial,
        cnpj: dados.emitente.cnpj,
        ie: dados.emitente.ie,
        endereco: dados.emitente.endereco,
        cidade: dados.emitente.cidade,
        uf: dados.emitente.uf,
        cep: dados.emitente.cep,
        telefone: dados.emitente.telefone,
      },
      destinatario: {
        nome: dados.destinatario.nome,
        cpfCnpj: dados.destinatario.cpfCnpj,
        ie: dados.destinatario.ie,
        endereco: dados.destinatario.endereco,
        bairro: dados.destinatario.bairro,
        cidade: dados.destinatario.cidade,
        uf: dados.destinatario.uf,
        cep: dados.destinatario.cep,
        telefone: dados.destinatario.telefone,
      },
      itens: dados.itens.map((it) => ({
        codigo: it.codigo,
        descricao: it.descricao,
        quantidade: it.quantidade,
      })),
    });
  };

  const handleExcluirNota = async (nota: any) => {
    if (!confirm(`Deseja realmente excluir a NF-e nº ${nota.numero} do fornecedor ${nota.emitente_nome || '—'}? Os lotes de estoque vinculados a esta nota também serão removidos.`)) {
      return;
    }
    setDeletandoNotaId(nota.id);
    try {
      if (nota.chave_acesso) {
        await (supabase as any).from('lotes').delete().eq('nfe_chave', nota.chave_acesso);
      }
      const { error } = await (supabase as any).from('nfe_importadas').delete().eq('id', nota.id);
      if (error) throw error;

      toast({
        title: 'Nota fiscal excluída!',
        description: `NF-e nº ${nota.numero} e seus lotes foram removidos com sucesso.`,
      });
      refetchHistorico();
      if (notaSelecionadaGrade?.id === nota.id) {
        setNotaSelecionadaGrade(null);
      }
    } catch (err: any) {
      toast({ title: 'Erro ao excluir nota', description: err.message, variant: 'destructive' });
    } finally {
      setDeletandoNotaId(null);
    }
  };

  const handleLimparTodoHistorico = async () => {
    setLimpandoTudo(true);
    try {
      // 1. Remove lotes vinculados a entradas importadas
      await (supabase as any).from('lotes').delete().not('nfe_chave', 'is', null);

      // 2. Remove apenas notas de entrada importadas (preserva NF-e emitidas, devoluções e cupons NFC-e)
      const { error } = await (supabase as any)
        .from('nfe_importadas')
        .delete()
        .eq('tipo', 'entrada');
      if (error) throw error;

      toast({
        title: 'Histórico de entradas limpo!',
        description: 'Notas de compra e lotes removidos. Notas emitidas, devoluções e cupons foram preservados.',
      });
      setShowConfirmLimparTudo(false);
      refetchHistorico();
    } catch (err: any) {
      toast({ title: 'Erro ao limpar histórico', description: err.message, variant: 'destructive' });
    } finally {
      setLimpandoTudo(false);
    }
  };

  const contadoresHistorico = useMemo(() => {
    const counts = {
      todos: historicoNotas.length,
      nfe_emitida: 0,
      devolucao: 0,
      nfce: 0,
      entrada: 0,
    };
    for (const doc of historicoNotas) {
      counts[doc.categoria] += 1;
    }
    return counts;
  }, [historicoNotas]);

  const notasFiltradas = useMemo(() => {
    const base =
      categoriaHistorico === 'todos'
        ? historicoNotas
        : historicoNotas.filter(n => n.categoria === categoriaHistorico);

    if (!filtroHistorico.trim()) return base;
    const q = filtroHistorico.toLowerCase();
    return base.filter(n =>
      (n.numero || '').toLowerCase().includes(q) ||
      (n.chave_acesso || '').toLowerCase().includes(q) ||
      (n.emitente_nome || '').toLowerCase().includes(q) ||
      (n.emitente_cnpj || '').toLowerCase().includes(q) ||
      (n.destinatario_nome || '').toLowerCase().includes(q) ||
      (n.destinatario_cnpj || '').toLowerCase().includes(q)
    );
  }, [historicoNotas, categoriaHistorico, filtroHistorico]);

  const totalNotas = notasFiltradas.length;
  const totalEntradas = contadoresHistorico.entrada;
  const totalEmitidosProprios =
    contadoresHistorico.nfe_emitida + contadoresHistorico.devolucao + contadoresHistorico.nfce;
  const totalValorFiltrado = notasFiltradas
    .filter(n => n.status !== 'cancelada')
    .reduce((acc, n) => acc + Number(n.valor_total || 0), 0);

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Notas Fiscais de Entrada & SEFAZ</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Entrada de mercadorias no estoque, baixa direta da SEFAZ, histórico de notas e grade de custo por nota.
          </p>
        </div>

        {cnpjEmpresa && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-card border text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">Meu CNPJ:</span>
            <span className="font-mono">{formatarCnpj(cnpjEmpresa)}</span>
          </div>
        )}
      </div>

      {/* Abas Superiores de Navegação */}
      <div className="flex border-b border-border gap-2">
        <button
          type="button"
          onClick={() => setTabPrincipal('entrada')}
          className={cn(
            "flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors",
            tabPrincipal === 'entrada'
              ? "border-primary text-primary bg-primary/5 rounded-t-lg"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <Upload size={16} />
          Nova Entrada de NF-e
        </button>

        <button
          type="button"
          onClick={() => {
            setTabPrincipal('historico');
            refetchHistorico();
          }}
          className={cn(
            "flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors",
            tabPrincipal === 'historico'
              ? "border-primary text-primary bg-primary/5 rounded-t-lg"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <History size={16} />
          Histórico de Notas & Grade de Custos
          {historicoNotas.length > 0 && (
            <span className="ml-1 px-2 py-0.5 text-xs rounded-full bg-primary/20 text-primary font-bold">
              {historicoNotas.length}
            </span>
          )}
        </button>
      </div>

      {/* ABA 1: Entrada de NF-e */}
      {tabPrincipal === 'entrada' && (
        <div className="space-y-6">
          {/* Seletores de Método de Entrada (apenas quando não estiver em preview/done) */}
          {(status === 'idle' || status === 'parsing' || status === 'error' || status === 'duplicate') && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setMetodo('chave')}
                  className={cn(
                    "p-4 rounded-xl border text-left transition-all",
                    metodo === 'chave'
                      ? "border-primary bg-primary/10 ring-2 ring-primary/30"
                      : "border-border bg-card hover:bg-muted/50"
                  )}
                >
                  <div className="flex items-center gap-2 font-bold text-sm text-foreground">
                    <Key size={18} className="text-primary" />
                    Baixar por Chave de Acesso
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1.5">
                    Cole a chave de 44 dígitos da nota para baixar diretamente da SEFAZ.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setMetodo('dfe_cnpj')}
                  className={cn(
                    "p-4 rounded-xl border text-left transition-all",
                    metodo === 'dfe_cnpj'
                      ? "border-primary bg-primary/10 ring-2 ring-primary/30"
                      : "border-border bg-card hover:bg-muted/50"
                  )}
                >
                  <div className="flex items-center gap-2 font-bold text-sm text-foreground">
                    <DownloadCloud size={18} className="text-primary" />
                    Notas Emitidas Contra CNPJ
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1.5">
                    Consulte a lista de DF-e recebidos de fornecedores na Receita.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setMetodo('upload')}
                  className={cn(
                    "p-4 rounded-xl border text-left transition-all",
                    metodo === 'upload'
                      ? "border-primary bg-primary/10 ring-2 ring-primary/30"
                      : "border-border bg-card hover:bg-muted/50"
                  )}
                >
                  <div className="flex items-center gap-2 font-bold text-sm text-foreground">
                    <Upload size={18} className="text-primary" />
                    Upload de Arquivo XML
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1.5">
                    Arraste o arquivo .xml da NF-e salvo em seu computador.
                  </p>
                </button>
              </div>

              {/* MÉTODO 1: Baixar por Chave de Acesso de 44 dígitos */}
              {metodo === 'chave' && (
                <div className="rounded-xl border bg-card p-6 shadow-sm space-y-4 animate-fade-in">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Key size={18} className="text-primary" />
                      <h2 className="font-semibold text-sm">Chave de Acesso da Nota Fiscal (44 dígitos)</h2>
                    </div>
                    <button
                      type="button"
                      onClick={colarChave}
                      className="text-xs text-primary font-semibold hover:underline flex items-center gap-1"
                    >
                      <Copy size={13} /> Colar da Área de Transferência
                    </button>
                  </div>

                  <div>
                    <input
                      type="text"
                      value={chaveInput}
                      onChange={e => setChaveInput(e.target.value.replace(/\D/g, '').slice(0, 44))}
                      placeholder="0000 0000 0000 0000 0000 0000 0000 0000 0000 0000 0000"
                      maxLength={44}
                      className="w-full rounded-lg border bg-background px-4 py-3 text-sm font-mono tracking-wider focus:outline-none focus:ring-2 focus:ring-primary/40"
                      autoFocus
                    />
                    <div className="flex items-center justify-between mt-1.5 text-xs">
                      <span className={cn(
                        "font-mono font-medium",
                        chaveInput.length === 44 ? "text-emerald-600" : "text-muted-foreground"
                      )}>
                        {chaveInput.length} / 44 dígitos
                      </span>
                      {chaveInput.length === 44 && (
                        <span className={cn(
                          "font-semibold flex items-center gap-1",
                          chaveInfo.valida ? "text-emerald-600" : "text-destructive"
                        )}>
                          {chaveInfo.valida ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                          {chaveInfo.valida ? 'Chave Válida (Dígit. Verificador SEFAZ OK)' : 'Dígito Verificador Inválido'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Detalhes Decodificados em tempo real */}
                  {chaveInput.length >= 22 && (
                    <div className="rounded-lg border bg-muted/20 p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase">UF Emitente</span>
                        <span className="font-semibold text-foreground">{chaveInfo.ufSigla} (cMun {chaveInfo.cUF})</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase">Emissão</span>
                        <span className="font-semibold text-foreground">{chaveInfo.anoMes}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase">CNPJ Fornecedor</span>
                        <span className="font-semibold text-foreground font-mono truncate block">{chaveInfo.cnpjEmitente}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase">Modelo / Série / Nº</span>
                        <span className="font-semibold text-foreground">Mod {chaveInfo.modelo} · S.{chaveInfo.serie} · Nº {chaveInfo.numero || '—'}</span>
                      </div>
                    </div>
                  )}

                  {statusChaveDigitada && (statusChaveDigitada.status === 'feito' || statusChaveDigitada.status === 'baixado') && (
                    <div
                      className={cn(
                        'rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs animate-fade-in',
                        statusChaveDigitada.status === 'feito'
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                          : 'border-blue-500/40 bg-blue-500/10 text-blue-800 dark:text-blue-300',
                      )}
                    >
                      <div className="flex items-center gap-2 font-bold">
                        {statusChaveDigitada.status === 'feito' ? (
                          <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                        ) : (
                          <DownloadCloud size={16} className="text-blue-600 shrink-0" />
                        )}
                        <span>
                          {statusChaveDigitada.status === 'feito'
                            ? '✓ FEITO — Esta nota já foi baixada e lançada no estoque'
                            : '↓ BAIXADO — XML já salvo no sistema (falta dar entrada no estoque)'}
                        </span>
                      </div>
                      {statusChaveDigitada.status === 'feito' ? (
                        <button
                          type="button"
                          onClick={() => setTabPrincipal('historico')}
                          className="px-3 py-1 rounded-md border border-emerald-500/40 bg-background font-semibold hover:bg-emerald-500/10"
                        >
                          Ver no Histórico
                        </button>
                      ) : statusChaveDigitada.xmlRaw && statusChaveDigitada.xmlRaw.includes('<infNFe') ? (
                        <button
                          type="button"
                          onClick={() => carregarXmlParaPreview(statusChaveDigitada.xmlRaw!)}
                          className="px-3 py-1 rounded-md border border-blue-500/40 bg-background font-semibold hover:bg-blue-500/10"
                        >
                          Abrir XML Baixado
                        </button>
                      ) : null}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => handleBaixarPorChave()}
                    disabled={chaveInput.length !== 44 || baixandoSefaz}
                    className="w-full btn-primary py-3 flex items-center justify-center gap-2 rounded-lg font-semibold text-sm shadow-sm transition-all disabled:opacity-50"
                  >
                    {baixandoSefaz ? <Loader2 size={16} className="animate-spin" /> : <DownloadCloud size={16} />}
                    {baixandoSefaz ? 'Consultando e Baixando XML da SEFAZ…' : 'Baixar Nota Fiscal Direto da SEFAZ'}
                  </button>

                  {status === 'error' && erroSefaz && (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs space-y-3 animate-fade-in">
                      <div className="flex items-start gap-2.5 text-amber-800 dark:text-amber-300">
                        <AlertTriangle size={18} className="shrink-0 mt-0.5 text-amber-600" />
                        <div className="space-y-1">
                          <p className="font-bold text-sm">XML completo não disponível via chave neste momento</p>
                          <p className="leading-relaxed">{erroSefaz}</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => { setMetodo('upload'); setErroSefaz(null); setStatus('idle'); }}
                          className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground font-semibold hover:opacity-90 flex items-center gap-1.5"
                        >
                          <Upload size={13} /> Importar via Arquivo .XML
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate('/configuracao-fiscal')}
                          className="px-3 py-1.5 rounded-lg border bg-background hover:bg-muted font-semibold flex items-center gap-1.5"
                        >
                          <Landmark size={13} /> Configurar Token Focus NFe
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* MÉTODO 2: Notas Emitidas Contra o CNPJ (DFe) + Baixa por Lote */}
              {metodo === 'dfe_cnpj' && (
                <div className="rounded-xl border bg-card p-5 sm:p-6 shadow-sm space-y-4 animate-fade-in">
                  {/* Cabeçalho e Controles NSU / SEFAZ */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b pb-4">
                    <div className="flex items-start gap-2.5">
                      <DownloadCloud size={20} className="text-primary mt-0.5 shrink-0" />
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-semibold text-sm">DF-e: Notas Emitidas por Fornecedores Contra o CNPJ</h2>
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold',
                              metaDFe?.ponteLocalDisponivel
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                            )}
                          >
                            <span
                              className={cn(
                                'h-1.5 w-1.5 rounded-full',
                                metaDFe?.ponteLocalDisponivel ? 'bg-emerald-500' : 'bg-amber-500'
                              )}
                            />
                            {metaDFe?.ponteLocalDisponivel ? 'Ponte Local A1 HTTP/1.1 Online' : 'Ponte Local Offline'}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Selecione várias notas na lista abaixo para baixar os XMLs ou dar entrada no estoque em lote.
                          {metaDFe && (
                            <span className="ml-2 font-mono text-[11px] text-foreground/80">
                              · NSU {metaDFe.ultNSU}/{metaDFe.maxNSU}
                              {metaDFe.ultimaSync &&
                                ` · Sync ${new Date(metaDFe.ultimaSync).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => carregarNotasDFe({ forcarSefaz: true })}
                        disabled={carregandoDFe || Boolean(processandoLote)}
                        className="btn-primary px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                      >
                        <RefreshCw size={13} className={cn(carregandoDFe && 'animate-spin')} />
                        {carregandoDFe ? 'Consultando SEFAZ…' : 'Consultar SEFAZ'}
                      </button>

                      {metaDFe?.temMaisPaginas && (
                        <button
                          type="button"
                          onClick={() => carregarNotasDFe({ forcarSefaz: true, ultNSU: metaDFe.ultNSU })}
                          disabled={carregandoDFe || Boolean(processandoLote)}
                          className="px-3 py-1.5 rounded-lg border border-primary/40 bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/20 transition-colors flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Layers size={13} /> Próximo Lote NSU
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => carregarNotasDFe({ forcarSefaz: true, reiniciarNsu: true })}
                        disabled={carregandoDFe || Boolean(processandoLote)}
                        title="Consulta desde NSU 000000000000000 (últimos 90 dias disponíveis na SEFAZ)"
                        className="px-3 py-1.5 rounded-lg border text-xs font-semibold hover:bg-muted transition-colors flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <History size={13} /> Reconsultar do Início
                      </button>
                    </div>
                  </div>

                  {/* Aviso/Status da última consulta SEFAZ */}
                  {metaDFe?.aviso && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                      <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-600" />
                      <span>{metaDFe.aviso}</span>
                    </div>
                  )}

                  {/* Filtros & Atalhos de Seleção */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                    <div className="relative flex-1">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <input
                        type="text"
                        value={filtroDFe}
                        onChange={e => setFiltroDFe(e.target.value)}
                        placeholder="Filtrar por nº, fornecedor, CNPJ ou chave…"
                        className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border bg-background focus:outline-none focus:ring-2 focus:ring-primary/40"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {([
                        { id: 'todas', label: `Todas (${contadoresDFe.todas})` },
                        { id: 'pendentes', label: `Pendentes (${contadoresDFe.pendentes})` },
                        { id: 'baixadas', label: `Baixadas (${contadoresDFe.baixadas})` },
                        { id: 'feitas', label: `Feitas (${contadoresDFe.feitas})` },
                      ] as const).map(f => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setFiltroStatusDFe(f.id)}
                          className={cn(
                            'px-2.5 py-1 rounded-md font-semibold transition-colors',
                            filtroStatusDFe === f.id
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-muted/60 text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {f.label}
                        </button>
                      ))}

                      {listaDFeFiltrada.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={selecionarPendentesDFe}
                            className="px-2.5 py-1 rounded-md border text-xs font-semibold hover:bg-muted transition-colors"
                          >
                            Selecionar Pendentes
                          </button>
                          {selecionadasDFe.size > 0 && (
                            <button
                              type="button"
                              onClick={() => setSelecionadasDFe(new Set())}
                              className="px-2.5 py-1 rounded-md border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                            >
                              Limpar ({selecionadasDFe.size})
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Barra de Ações em Lote */}
                  {selecionadasDFe.size > 0 && (
                    <div className="rounded-xl border border-primary/40 bg-primary/5 p-4 space-y-3 animate-fade-in">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-xs sm:text-sm font-bold text-foreground">
                            {selecionadasDFe.size} nota(s) selecionada(s) · Valor Total:{' '}
                            <span className="text-primary">
                              {valorTotalSelecionadasDFe.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                            </span>
                          </p>
                          <div className="flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground">
                            <label className="flex items-center gap-1.5 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={manifestarCienciaLote}
                                onChange={e => setManifestarCienciaLote(e.target.checked)}
                                className="h-3.5 w-3.5 rounded accent-primary"
                              />
                              <span>Manifestar Ciência da Operação (210210) se necessário</span>
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={lancarBoletosLote}
                                onChange={e => setLancarBoletosLote(e.target.checked)}
                                className="h-3.5 w-3.5 rounded accent-primary"
                              />
                              <span>Lançar boletos no Financeiro ao dar entrada</span>
                            </label>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={Boolean(processandoLote)}
                            onClick={() => executarBaixaLote('baixar')}
                            className="px-3 py-1.5 rounded-lg border border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-semibold hover:bg-blue-500/20 transition-colors flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <DownloadCloud size={14} /> Baixar XMLs em Lote
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(processandoLote)}
                            onClick={() => executarBaixaLote('download')}
                            className="px-3 py-1.5 rounded-lg border bg-background hover:bg-muted text-xs font-semibold transition-colors flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <Download size={14} /> Salvar Arquivos .XML
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(processandoLote)}
                            onClick={() => executarBaixaLote('importar')}
                            className="btn-primary px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                          >
                            <Package size={14} /> Baixar + Dar Entrada em Lote
                          </button>
                        </div>
                      </div>

                      {processandoLote && (
                        <div className="space-y-1.5 pt-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="flex items-center gap-1.5 font-semibold text-primary">
                              <Loader2 size={13} className="animate-spin" />
                              Processando lote: {processandoLote.atual} de {processandoLote.total}…
                            </span>
                            {processandoLote.chaveAtual && (
                              <span className="font-mono text-[10px] text-muted-foreground">
                                Chave …{processandoLote.chaveAtual.slice(-12)}
                              </span>
                            )}
                          </div>
                          <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full bg-primary transition-all duration-300"
                              style={{
                                width: `${Math.min(100, Math.round((processandoLote.atual / Math.max(1, processandoLote.total)) * 100))}%`,
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Resumo da Última Operação em Lote */}
                  {resumoLote && (
                    <div className="rounded-xl border bg-muted/30 p-3.5 text-xs space-y-2 animate-fade-in">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-foreground flex items-center gap-1.5">
                          <CheckCircle2 size={15} className="text-emerald-600" />
                          {resumoLote.acao}: {resumoLote.sucesso} concluída(s) de {resumoLote.total}
                          {resumoLote.jaImportadas > 0 && ` · ${resumoLote.jaImportadas} já importada(s)`}
                          {resumoLote.erros.length > 0 && ` · ${resumoLote.erros.length} falha(s)`}
                        </span>
                        <button
                          type="button"
                          onClick={() => setResumoLote(null)}
                          className="text-muted-foreground hover:text-foreground"
                        >
                          <X size={14} />
                        </button>
                      </div>
                      {resumoLote.erros.length > 0 && (
                        <div className="space-y-1 max-h-32 overflow-y-auto pt-1 border-t">
                          {resumoLote.erros.map((err, i) => (
                            <p key={`${err.chave}-${i}`} className="text-[11px] text-destructive">
                              • NF {err.numero || err.chave.slice(-8)}: {err.motivo}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {carregandoDFe ? (
                    <div className="py-12 text-center text-muted-foreground">
                      <Loader2 size={24} className="animate-spin mx-auto mb-2 text-primary" />
                      <p className="text-sm">Consultando notas na SEFAZ (Ambiente Nacional HTTP/1.1)…</p>
                    </div>
                  ) : listaDFeFiltrada.length === 0 ? (
                    <div className="py-12 text-center text-muted-foreground space-y-2">
                      <CheckCircle2 size={32} className="mx-auto text-emerald-500/60" />
                      <p className="font-semibold text-foreground text-sm">
                        {listaDFe.length === 0
                          ? 'Nenhuma nota encontrada nesta consulta'
                          : 'Nenhuma nota corresponde aos filtros selecionados'}
                      </p>
                      <p className="text-xs max-w-md mx-auto">
                        Clique em <strong>"Consultar SEFAZ"</strong> (ou <strong>"Reconsultar do Início"</strong>) para sincronizar com o Ambiente Nacional, ou use a aba <strong>"Baixar por Chave de Acesso"</strong>.
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th className="w-9">
                              <input
                                type="checkbox"
                                aria-label="Selecionar todas as notas visíveis"
                                checked={
                                  listaDFeFiltrada.length > 0 &&
                                  listaDFeFiltrada.every(n => selecionadasDFe.has(n.chaveAcesso))
                                }
                                onChange={selecionarTodasVisiveisDFe}
                                className="h-4 w-4 rounded accent-primary cursor-pointer"
                              />
                            </th>
                            <th>Nº / Série</th>
                            <th>Emitente (Fornecedor)</th>
                            <th>Data</th>
                            <th>Valor Total</th>
                            <th>Situação</th>
                            <th className="text-right">Ações</th>
                          </tr>
                        </thead>
                        <tbody>
                          {listaDFeFiltrada.map(n => {
                            const selecionada = selecionadasDFe.has(n.chaveAcesso);
                            const infoStatus = obterStatusNotaDFe(n);
                            const temXml = infoStatus.status === 'baixado' || infoStatus.status === 'feito';
                            return (
                              <tr
                                key={n.chaveAcesso}
                                className={cn(
                                  'transition-colors',
                                  selecionada && 'bg-primary/5',
                                  !selecionada && infoStatus.status === 'feito' && 'bg-emerald-500/[0.05]',
                                  !selecionada && infoStatus.status === 'baixado' && 'bg-blue-500/[0.04]',
                                )}
                              >
                                <td>
                                  <input
                                    type="checkbox"
                                    aria-label={`Selecionar NF ${n.numero}`}
                                    checked={selecionada}
                                    onChange={() => toggleSelecionadaDFe(n.chaveAcesso)}
                                    className="h-4 w-4 rounded accent-primary cursor-pointer"
                                  />
                                </td>
                                <td className="font-mono text-xs font-semibold">
                                  <div>{n.numero}-{n.serie}</div>
                                  {n.nsu && (
                                    <span className="text-[10px] font-normal text-muted-foreground">
                                      NSU {parseInt(n.nsu, 10) || n.nsu}
                                    </span>
                                  )}
                                </td>
                                <td>
                                  <p className="font-medium text-xs">{n.emitenteNome}</p>
                                  <p className="text-[10px] text-muted-foreground font-mono">
                                    {formatarCnpj(n.emitenteCnpj)} · …{n.chaveAcesso.slice(-8)}
                                  </p>
                                </td>
                                <td className="text-xs text-muted-foreground">
                                  {new Date(n.dataEmissao + 'T12:00:00').toLocaleDateString('pt-BR')}
                                </td>
                                <td className="text-xs font-semibold">
                                  {n.valorTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                </td>
                                <td>
                                  {infoStatus.status === 'cancelada' ? (
                                    <span
                                      title={infoStatus.descricao}
                                      className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-destructive/15 text-destructive border border-destructive/30"
                                    >
                                      Cancelada
                                    </span>
                                  ) : infoStatus.status === 'feito' ? (
                                    <span
                                      title={infoStatus.descricao}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30"
                                    >
                                      <CheckCircle2 size={10} /> Feito
                                    </span>
                                  ) : infoStatus.status === 'baixado' ? (
                                    <span
                                      title={infoStatus.descricao}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30"
                                    >
                                      <DownloadCloud size={10} /> Baixado
                                    </span>
                                  ) : (
                                    <span
                                      title={infoStatus.descricao}
                                      className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30"
                                    >
                                      Pendente
                                    </span>
                                  )}
                                </td>
                                <td className="text-right">
                                  <div className="inline-flex items-center gap-1.5">
                                    {temXml && (
                                      <button
                                        type="button"
                                        title="Baixar arquivo .XML"
                                        onClick={async () => {
                                          const xmlMem = xmlsEmMemoria[n.chaveAcesso] || infoStatus.xmlRaw || n.xmlRaw;
                                          if (xmlMem) {
                                            dispararDownloadArquivoXml(xmlMem, n.numero, n.chaveAcesso);
                                          } else {
                                            try {
                                              const res = await baixarXmlSefazPorChave({
                                                chaveAcesso: n.chaveAcesso,
                                                cnpjDestinatario: cnpjEmpresa,
                                                ufEmitente: ufEmpresa,
                                                tokenFocus,
                                                ambiente: ambienteSefaz,
                                              });
                                              setXmlsEmMemoria(prev => ({ ...prev, [n.chaveAcesso]: res.xmlText }));
                                              try {
                                                const { data: { user } } = await supabase.auth.getUser();
                                                await salvarXmlBaixadoNoBanco(res.xmlText, user?.id);
                                                queryClient.invalidateQueries({ queryKey: ['nfe_importadas'] });
                                              } catch {}
                                              setListaDFe(prev =>
                                                prev.map(item =>
                                                  item.chaveAcesso === n.chaveAcesso
                                                    ? { ...item, temXmlCompleto: true, temXmlLocal: true, baixadaNoBanco: true, xmlRaw: res.xmlText }
                                                    : item,
                                                ),
                                              );
                                              dispararDownloadArquivoXml(res.xmlText, n.numero, n.chaveAcesso);
                                            } catch (err: any) {
                                              toast({ title: 'Erro ao baixar XML', description: err.message, variant: 'destructive' });
                                            }
                                          }
                                        }}
                                        className="p-1.5 rounded-md border hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                                      >
                                        <Download size={13} />
                                      </button>
                                    )}
                                    {(infoStatus.status === 'pendente' || infoStatus.status === 'baixado') && (
                                      <button
                                        type="button"
                                        title="Marcar manualmente como Feito (já lançada/faturada)"
                                        disabled={Boolean(processandoLote) || baixandoSefaz}
                                        onClick={() => void handleMarcarComoFeitoDFe(n)}
                                        className="px-2 py-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20 text-[11px] font-bold transition-colors disabled:opacity-50"
                                      >
                                        ✓ Feito
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={Boolean(processandoLote) || baixandoSefaz}
                                      onClick={() => handleBaixarPorChave(n.chaveAcesso)}
                                      className={cn(
                                        'px-3 py-1 rounded-md text-xs font-semibold transition-all disabled:opacity-50',
                                        infoStatus.status === 'feito'
                                          ? 'border bg-background text-muted-foreground hover:text-foreground hover:bg-muted'
                                          : 'bg-primary text-primary-foreground hover:opacity-90 shadow-sm',
                                      )}
                                    >
                                      {infoStatus.status === 'feito'
                                        ? 'Reabrir'
                                        : infoStatus.status === 'baixado'
                                          ? 'Dar Entrada'
                                          : 'Baixar e Conferir'}
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* MÉTODO 3: Upload tradicional de arquivo(s) XML */}
              {metodo === 'upload' && (
                <div className="space-y-4 animate-fade-in">
                  <div
                    className={cn(
                      'rounded-xl border-2 border-dashed p-12 text-center transition-colors cursor-pointer bg-card',
                      dragOver ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50 hover:bg-muted/30'
                    )}
                    onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={handleDrop}
                    onClick={() => fileRef.current?.click()}
                  >
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".xml"
                      multiple
                      className="hidden"
                      onChange={e => e.target.files?.length && handleFiles(e.target.files)}
                    />
                    {status === 'parsing' || processandoLote ? (
                      <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary mb-4" />
                    ) : (
                      <Upload className="mx-auto h-10 w-10 text-muted-foreground mb-4" />
                    )}
                    <p className="font-semibold text-foreground mb-1">
                      {processandoLote
                        ? `Importando XML ${processandoLote.atual} de ${processandoLote.total} (${processandoLote.chaveAtual || ''})…`
                        : status === 'parsing'
                          ? 'Processando XML…'
                          : 'Arraste um ou vários arquivos XML aqui ou clique para selecionar'}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Suporta XML oficial SEFAZ Layout 4.00 (1 arquivo abre conferência detalhada; 2+ arquivos importam em lote)
                    </p>
                  </div>

                  {resumoLote && (
                    <div className="rounded-xl border bg-muted/30 p-3.5 text-xs space-y-2 animate-fade-in">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-foreground flex items-center gap-1.5">
                          <CheckCircle2 size={15} className="text-emerald-600" />
                          {resumoLote.acao}: {resumoLote.sucesso} concluída(s) de {resumoLote.total}
                          {resumoLote.jaImportadas > 0 && ` · ${resumoLote.jaImportadas} já importada(s)`}
                          {resumoLote.erros.length > 0 && ` · ${resumoLote.erros.length} falha(s)`}
                        </span>
                        <button
                          type="button"
                          onClick={() => setResumoLote(null)}
                          className="text-muted-foreground hover:text-foreground"
                        >
                          <X size={14} />
                        </button>
                      </div>
                      {resumoLote.erros.length > 0 && (
                        <div className="space-y-1 max-h-32 overflow-y-auto pt-1 border-t">
                          {resumoLote.erros.map((err, i) => (
                            <p key={`${err.chave}-${i}`} className="text-[11px] text-destructive">
                              • {err.numero || err.chave}: {err.motivo}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Preview dos Produtos e Conferência de Entrada */}
          {status === 'preview' && nfeData && (
            <div className="space-y-4 animate-fade-in">
              <div className="rounded-xl border bg-card p-5 shadow-sm">
                <div className="flex items-center gap-2 mb-4">
                  <FileText size={18} className="text-primary" />
                  <h2 className="font-semibold">Dados da NF-e Recebida</h2>
                  <span className={cn('ml-auto text-xs font-semibold px-2.5 py-0.5 rounded-full', nfeData.tipo === 'entrada' ? 'badge-green' : 'badge-orange')}>
                    {nfeData.tipo === 'entrada' ? '↓ Entrada de Mercadoria' : '↑ Saída'}
                  </span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
                  {[
                    { label: 'Número da Nota', value: `${nfeData.numero} · Série ${nfeData.serie}` },
                    { label: 'Data de Emissão', value: new Date(nfeData.dataEmissao + 'T12:00:00').toLocaleDateString('pt-BR') },
                    { label: 'Valor Total', value: nfeData.valorTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) },
                    { label: 'Emitente (Fornecedor)', value: nfeData.emitenteNome },
                    { label: 'CNPJ do Fornecedor', value: formatarCnpj(nfeData.emitenteCnpj) },
                    { label: 'Quantidade de Itens', value: `${nfeData.itens.length} produto(s)` },
                  ].map(({ label, value }) => (
                    <div key={label}>
                      <p className="text-xs text-muted-foreground uppercase tracking-wider mb-0.5">{label}</p>
                      <p className="font-medium truncate">{value}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-3 pt-3 border-t space-y-2">
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs bg-muted/25 rounded-lg p-2.5">
                    <div>
                      <span className="text-[10px] uppercase text-muted-foreground block">Produtos</span>
                      <span className="font-semibold">{nfeData.vProdTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-muted-foreground block">Frete</span>
                      <span className="font-semibold">{nfeData.vFreteTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-muted-foreground block">ICMS-ST</span>
                      <span className="font-semibold">{nfeData.vSTTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-muted-foreground block">IPI</span>
                      <span className="font-semibold">{nfeData.vIPITotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-muted-foreground block">Desconto</span>
                      <span className="font-semibold text-amber-600">-{nfeData.vDescTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase text-muted-foreground block">Total NF-e</span>
                      <span className="font-bold text-emerald-600">{nfeData.valorTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground font-mono break-all">
                    Chave: {formatarChave44(nfeData.chaveAcesso)}
                    {nfeData.nProt && ` · Prot: ${nfeData.nProt}`}
                    {nfeData.transportadoraNome && ` · Transp: ${nfeData.transportadoraNome}`}
                  </p>
                </div>
              </div>

              {/* Aviso sobre produtos não cadastrados */}
              {acoes.some(a => a.acao === 'criar') && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs animate-fade-in">
                  <div className="flex items-center gap-2.5 text-amber-800 dark:text-amber-300">
                    <AlertTriangle size={18} className="shrink-0 text-amber-600" />
                    <span>
                      Existem <strong>{acoes.filter(a => a.acao === 'criar').length} produto(s) novo(s)</strong> nesta nota fiscal. <strong>Não é necessário criar o item antes:</strong> ao clicar em <em>"Confirmar e Dar Entrada no Estoque"</em> eles serão criados e somados automaticamente, ou clique no botão ao lado para já preencher a <strong>compatibilidade veicular e preço</strong> na própria entrada da nota.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const primeiroNovo = nfeData.itens.findIndex((_, i) => acoes[i]?.acao === 'criar');
                      if (primeiroNovo >= 0) {
                        setItemParaCadastrar({ item: nfeData.itens[primeiroNovo], index: primeiroNovo });
                      }
                    }}
                    className="shrink-0 px-3.5 py-2 rounded-lg bg-amber-600 text-white font-semibold hover:bg-amber-700 transition-colors flex items-center gap-1.5 shadow-sm"
                  >
                    <Plus size={14} /> Cadastrar Novo na Nota
                  </button>
                </div>
              )}

              {/* Lista de Produtos da Nota */}
              <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
                <div className="px-5 py-3.5 border-b flex flex-wrap items-center gap-2">
                  <Package size={16} className="text-primary" />
                  <h3 className="font-semibold text-sm">Produtos da Nota Fiscal</h3>
                  {analisando && <Loader2 size={14} className="animate-spin text-muted-foreground ml-auto" />}
                  {!analisando && (
                    <div className="ml-auto flex flex-wrap items-center gap-3 text-xs">
                      {acoes.length > 0 && (
                        <>
                          <span className="flex items-center gap-1 text-emerald-600 font-semibold">
                            <PlusCircle size={13} /> {acoes.filter(a => a.acao === 'criar').length} criar na entrada
                          </span>
                          <span className="flex items-center gap-1 text-blue-600 font-semibold">
                            <ArrowUpCircle size={13} /> {acoes.filter(a => a.acao === 'atualizar').length} somar ao estoque
                          </span>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setItemParaCadastrar({
                            item: {
                              nItem: nfeData.itens.length + 1,
                              cProd: `PRD-${nfeData.numero}-${nfeData.itens.length + 1}`,
                              xProd: '',
                              ncm: '',
                              cfop: '5102',
                              uCom: 'UN',
                              qCom: 1,
                              vUnCom: 0,
                              vProd: 0,
                              vDesc: 0,
                              vFrete: 0,
                              vSeg: 0,
                              vOutro: 0,
                              vICMS: 0,
                              pICMS: 0,
                              vICMSST: 0,
                              pICMSST: 0,
                              vIPI: 0,
                              pIPI: 0,
                              vPIS: 0,
                              pPIS: 0,
                              vCOFINS: 0,
                              pCOFINS: 0,
                              custoRealTotal: 0,
                              custoRealUnitario: 0,
                            },
                            index: nfeData.itens.length,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-primary/40 bg-primary/10 text-primary font-semibold hover:bg-primary/20 transition-colors"
                      >
                        <Plus size={13} /> Criar / Adicionar Item na Nota
                      </button>
                    </div>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Código</th>
                        <th>Descrição</th>
                        <th>Un / Qtd</th>
                        <th>CFOP</th>
                        <th>Vl. Unit.</th>
                        <th>Imp. / Frete</th>
                        <th>Custo Real Unit.</th>
                        <th>Total Real</th>
                        <th>Ação no Estoque & Compatibilidade</th>
                      </tr>
                    </thead>
                    <tbody>
                      {nfeData.itens.map((it, idx) => {
                        const acao = acoes[idx];
                        const extrasItem = it.vFrete + it.vSeg + it.vOutro + it.vIPI + it.vICMSST - it.vDesc;
                        return (
                          <tr key={idx} className="hover:bg-muted/40 transition-colors">
                            <td className="font-mono text-xs">
                              <div>{it.cProd}</div>
                              {it.cEan && <span className="text-[10px] text-muted-foreground">{it.cEan}</span>}
                            </td>
                            <td className="font-medium text-xs max-w-xs truncate" title={it.xProd}>{it.xProd}</td>
                            <td className="text-xs font-semibold">{it.qCom} {it.uCom || 'UN'}</td>
                            <td className="font-mono text-xs text-muted-foreground">{it.cfop || '—'}</td>
                            <td className="text-xs">{it.vUnCom.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
                            <td className="text-[11px] text-muted-foreground">
                              {extrasItem !== 0 ? extrasItem.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—'}
                            </td>
                            <td className="text-xs font-semibold text-emerald-600">
                              {(it.custoRealUnitario || it.vUnCom).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                            </td>
                            <td className="text-xs font-semibold">
                              {(it.custoRealTotal || (it.qCom * it.vUnCom)).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                            </td>
                            <td>
                              {acao?.acao === 'criar' && (
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded">
                                    <PlusCircle size={11} /> Criar na entrada (+{it.qCom} un)
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setItemParaCadastrar({ item: it, index: idx })}
                                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold bg-primary text-primary-foreground hover:bg-primary/90 px-2.5 py-1 rounded-md shadow-sm transition-all"
                                  >
                                    <Plus size={12} /> Cadastrar com Compatibilidade
                                  </button>
                                </div>
                              )}
                              {acao?.acao === 'atualizar' && (
                                <div className="flex flex-col gap-1 py-0.5">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className={cn(
                                      "inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded",
                                      acao.jaCadastradoNesteLote
                                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                                        : "bg-blue-500/10 text-blue-700 dark:text-blue-400"
                                    )}>
                                      {acao.jaCadastradoNesteLote ? <CheckCircle2 size={12} /> : <ArrowUpCircle size={12} />}
                                      {acao.jaCadastradoNesteLote ? 'Criado & Somado ao Estoque' : 'Já no catálogo (Somar)'}
                                    </span>
                                    <span className="text-[11px] text-muted-foreground font-mono">
                                      Estoque: {acao.estoqueAtual} ➔ <strong className="text-foreground">{acao.estoqueNovo}</strong> (+{it.qCom})
                                    </span>
                                    {!acao.jaCadastradoNesteLote && (
                                      <button
                                        type="button"
                                        onClick={() => setItemParaCadastrar({ item: it, index: idx })}
                                        className="text-[11px] font-semibold text-primary hover:underline"
                                      >
                                        Editar item
                                      </button>
                                    )}
                                  </div>
                                  {acao.aplicacao && (
                                    <span className="text-[10px] text-muted-foreground truncate max-w-sm" title={acao.aplicacao}>
                                      🚗 Compatibilidade: {acao.aplicacao}
                                    </span>
                                  )}
                                </div>
                              )}
                              {acao?.acao === 'ignorar' && (
                                <span className="text-[11px] text-muted-foreground">Ignorar</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-xl border bg-muted/20 p-3.5 space-y-2.5">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={lancarBoletosFinanceiro}
                    onChange={(e) => setLancarBoletosFinanceiro(e.target.checked)}
                    className="h-4 w-4 rounded accent-primary"
                  />
                  <span className="text-xs sm:text-sm font-bold text-foreground flex items-center gap-1.5">
                    <DollarSign size={14} className="text-primary" />
                    Lançar Boletos desta Nota de Compra no Financeiro ({nfeData.valorTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })})
                  </span>
                  {duplicatasXml.length > 0 && (
                    <span className="ml-auto text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                      {duplicatasXml.length} duplicata(s) lida(s) do XML
                    </span>
                  )}
                </label>

                {lancarBoletosFinanceiro && (() => {
                  const usarDups = duplicatasXml.length > 0 && duplicatasXml.length === qtdBoletosNfe;
                  const previewNfe = usarDups
                    ? duplicatasXml.map((dup, idx) => ({
                        numero: idx + 1,
                        total: duplicatasXml.length,
                        vencimento: dup.vencimento,
                        valor: dup.valor,
                      }))
                    : Array.from({ length: qtdBoletosNfe }, (_, idx) => ({
                        numero: idx + 1,
                        total: qtdBoletosNfe,
                        vencimento: addDaysIsoDate(primeiroVencimentoNfe, idx * 30),
                        valor: nfeData.valorTotal / qtdBoletosNfe,
                      }));
                  const isParcelaPaga = (num: number) =>
                    parcelasPagasNfe !== null ? parcelasPagasNfe.includes(num) : statusInicialNfe === 'pago';
                  const temPaga = previewNfe.some((p) => isParcelaPaga(p.numero));
                  const toggleParcela = (num: number) => {
                    const base =
                      parcelasPagasNfe ??
                      (statusInicialNfe === 'pago' ? previewNfe.map((p) => p.numero) : []);
                    const next = base.includes(num)
                      ? base.filter((n) => n !== num)
                      : [...base, num].sort((a, b) => a - b);
                    setParcelasPagasNfe(next);
                  };

                  return (
                    <div className="space-y-3 pt-1">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                            Qtd. Boletos / Parcelas
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={24}
                            value={qtdBoletosNfe}
                            onChange={(e) => setQtdBoletosNfe(Math.max(1, Math.min(24, Number(e.target.value) || 1)))}
                            className="w-full rounded-lg border bg-background px-2.5 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                            1º Vencimento
                          </label>
                          <input
                            type="date"
                            value={primeiroVencimentoNfe}
                            onChange={(e) => setPrimeiroVencimentoNfe(e.target.value)}
                            className="w-full rounded-lg border bg-background px-2.5 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                            Situação dos boletos
                          </label>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setStatusInicialNfe('pendente');
                                setParcelasPagasNfe(null);
                              }}
                              className={cn(
                                'flex-1 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition-colors',
                                statusInicialNfe === 'pendente' && parcelasPagasNfe === null
                                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-400'
                                  : 'border-border bg-background text-muted-foreground hover:text-foreground',
                              )}
                            >
                              Não pago
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setStatusInicialNfe('pago');
                                setParcelasPagasNfe(null);
                              }}
                              className={cn(
                                'flex-1 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition-colors',
                                statusInicialNfe === 'pago' && parcelasPagasNfe === null
                                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                  : 'border-border bg-background text-muted-foreground hover:text-foreground',
                              )}
                            >
                              Já pago
                            </button>
                          </div>
                        </div>
                        {temPaga && (
                          <div>
                            <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                              Data pagamento
                            </label>
                            <input
                              type="date"
                              value={dataPagamentoNfe}
                              onChange={(e) => setDataPagamentoNfe(e.target.value)}
                              className="w-full rounded-lg border bg-background px-2.5 py-1.5 text-xs"
                            />
                          </div>
                        )}
                      </div>

                      <div className="space-y-1">
                        <p className="text-[11px] text-muted-foreground">
                          {usarDups
                            ? 'Clique em cada duplicata para definir o que já está Pago / Não pago:'
                            : `Será dividido em ${qtdBoletosNfe}x de ${(nfeData.valorTotal / qtdBoletosNfe).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} — clique para marcar Pago / Não pago:`}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {previewNfe.map((p) => {
                            const paga = isParcelaPaga(p.numero);
                            return (
                              <button
                                key={p.numero}
                                type="button"
                                onClick={() => toggleParcela(p.numero)}
                                className={cn(
                                  'px-2.5 py-1 rounded-md border text-[11px] transition-colors',
                                  paga
                                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-800 dark:text-emerald-300'
                                    : 'bg-background border-border text-foreground hover:border-amber-500/50',
                                )}
                              >
                                {p.numero}/{p.total} · {new Date(`${p.vencimento}T12:00:00`).toLocaleDateString('pt-BR')} ·{' '}
                                <strong>{p.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong> ·{' '}
                                <span className={paga ? 'font-bold text-emerald-700 dark:text-emerald-400' : 'font-semibold text-amber-700 dark:text-amber-400'}>
                                  {paga ? 'Pago' : 'Não pago'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <DespesasCompraFields
                        value={despesasCompraNfe}
                        onChange={setDespesasCompraNfe}
                        freteXmlSugestao={nfeData.vFreteTotal}
                      />
                    </div>
                  );
                })()}
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={reset}
                  className="px-4 py-2.5 rounded-lg border text-sm font-semibold hover:bg-muted transition-colors"
                >
                  Cancelar / Escolher Outra
                </button>
                <button
                  type="button"
                  onClick={() => handleImport(false)}
                  className="btn-primary px-6 py-2.5 rounded-lg text-sm font-semibold shadow-sm flex items-center gap-2"
                >
                  <CheckCircle size={16} /> Confirmar e Dar Entrada no Estoque
                </button>
              </div>
            </div>
          )}

          {/* Modal de Cadastro de Produto com Compatibilidade Veicular */}
          {itemParaCadastrar && (
            <ProdutoModal
              isMinimized={isModalMinimizado}
              onMinimize={() => setIsModalMinimizado(true)}
              onRestore={() => setIsModalMinimizado(false)}
              produto={{
                codigo: itemParaCadastrar.item.cProd,
                codigo_fabrica: itemParaCadastrar.item.cProd,
                nome: itemParaCadastrar.item.xProd.includes('PECA AUTOMOTIVA RECEBIDA VIA SEFAZ') ? '' : itemParaCadastrar.item.xProd,
                marca: nfeData?.emitenteNome && !nfeData.emitenteNome.includes('DISTRIBUIDORA / FORNECEDOR') ? nfeData.emitenteNome : '',
                ncm: itemParaCadastrar.item.ncm || '',
                preco_custo: itemParaCadastrar.item.custoRealUnitario || itemParaCadastrar.item.vUnCom,
                preco_venda: Math.round((itemParaCadastrar.item.custoRealUnitario || itemParaCadastrar.item.vUnCom) * 1.5 * 100) / 100,
                markup_percentual: Number(config?.markup_padrao || 50) || 50,
                quantidade_inicial: Math.max(1, Math.round(Number(itemParaCadastrar.item.qCom || 1))),
                fornecedor_inicial: nfeData?.emitenteNome && !nfeData.emitenteNome.includes('DISTRIBUIDORA / FORNECEDOR') ? nfeData.emitenteNome : '',
                tipo_veiculo: 'Carro',
                categoria: 'Geral',
                aplicacao: '',
                icms_percentual: itemParaCadastrar.item.pICMS || 0,
                ipi_percentual: itemParaCadastrar.item.pIPI || 0,
                pis_percentual: itemParaCadastrar.item.pPIS || 0,
                cofins_percentual: itemParaCadastrar.item.pCOFINS || 0,
                estoque_minimo: 1,
              }}
              onClose={() => setItemParaCadastrar(null)}
              onSave={handleSalvarProdutoModal}
              saving={savingModal}
              markupPadrao={config?.markup_padrao || '50'}
              orcamentoLabel={`Importação NF-e ${nfeData?.numero || ''} • Item ${itemParaCadastrar.index + 1}`}
            />
          )}

          {/* Status: Concluído */}
          {status === 'done' && (
            <div className="rounded-xl border bg-card p-8 text-center space-y-4 shadow-sm animate-fade-in">
              <div className="h-12 w-12 rounded-full bg-emerald-500/10 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle size={28} />
              </div>
              <div>
                <h2 className="text-xl font-bold text-foreground">Entrada de Nota Fiscal Realizada com Sucesso!</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  {importedCount} item(ns) processado(s), lotes de entrada gerados e estoque atualizado.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => navigate('/produtos')}
                  className="btn-primary px-5 py-2.5 rounded-lg text-sm font-semibold flex items-center gap-2 shadow-sm"
                >
                  <Package size={16} /> Ver Produtos no Estoque
                </button>
                <button
                  type="button"
                  onClick={() => {
                    reset();
                    setTabPrincipal('historico');
                    refetchHistorico();
                  }}
                  className="px-5 py-2.5 rounded-lg border text-sm font-semibold hover:bg-muted transition-colors flex items-center gap-2"
                >
                  <History size={16} /> Grade de Custos da Nota
                </button>
                <button
                  type="button"
                  onClick={reset}
                  className="px-4 py-2.5 rounded-lg border text-sm font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                >
                  Importar Outra Nota Fiscal
                </button>
              </div>
            </div>
          )}

          {/* Status: Duplicada */}
          {status === 'duplicate' && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-6 text-center space-y-3 shadow-sm animate-fade-in">
              <AlertTriangle size={32} className="mx-auto text-amber-600" />
              <h2 className="text-lg font-bold text-foreground">Esta NF-e Já Consta no Histórico</h2>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                A chave de acesso desta nota fiscal já foi registrada anteriormente. Caso os itens ainda não tenham sido somados ao estoque, clique em <strong>Reprocessar e Somar ao Estoque</strong> abaixo.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={reset}
                  className="px-4 py-2 rounded-lg border text-sm font-semibold hover:bg-muted"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  onClick={() => handleImport(true)}
                  className="btn-primary px-5 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 shadow-sm"
                >
                  <RefreshCw size={15} /> Reprocessar e Somar Itens ao Estoque
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ABA 2: Histórico de Notas & Grade de Custos */}
      {tabPrincipal === 'historico' && (
        <div className="space-y-6 animate-fade-in">
          {/* Métricas do Histórico */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl border bg-card p-4 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-semibold uppercase">Documentos no Filtro</p>
                <p className="text-2xl font-bold text-foreground mt-1">{totalNotas}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {totalEmitidosProprios} emitidos/cupons · {totalEntradas} entradas
                </p>
              </div>
              <div className="h-10 w-10 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                <FileText size={20} />
              </div>
            </div>

            <div className="rounded-xl border bg-card p-4 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-semibold uppercase">Total Movimentado</p>
                <p className="text-2xl font-bold text-emerald-600 mt-1">
                  {totalValorFiltrado.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">Documentos autorizados no filtro</p>
              </div>
              <div className="h-10 w-10 rounded-full bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
                <DollarSign size={20} />
              </div>
            </div>

            <div className="rounded-xl border bg-card p-4 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-semibold uppercase">Emitidos por Mim</p>
                <p className="text-2xl font-bold text-blue-600 mt-1">{totalEmitidosProprios}</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {contadoresHistorico.nfe_emitida} NF-e · {contadoresHistorico.devolucao} dev. · {contadoresHistorico.nfce} NFC-e
                </p>
              </div>
              <div className="h-10 w-10 rounded-full bg-blue-500/10 text-blue-600 flex items-center justify-center">
                <Layers size={20} />
              </div>
            </div>
          </div>

          {/* Filtro por Tipo de Documento */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'todos', label: 'Todos', count: contadoresHistorico.todos },
                { id: 'nfe_emitida', label: 'NF-e Emitidas', count: contadoresHistorico.nfe_emitida },
                { id: 'devolucao', label: 'Devoluções', count: contadoresHistorico.devolucao },
                { id: 'nfce', label: 'Cupons (NFC-e)', count: contadoresHistorico.nfce },
                { id: 'entrada', label: 'Entradas / Compras', count: contadoresHistorico.entrada },
              ] as const
            ).map(pill => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setCategoriaHistorico(pill.id)}
                className={cn(
                  'px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors flex items-center gap-1.5',
                  categoriaHistorico === pill.id
                    ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                    : 'bg-card text-muted-foreground hover:text-foreground border-border'
                )}
              >
                <span>{pill.label}</span>
                <span
                  className={cn(
                    'px-1.5 py-0.5 rounded-full text-[10px] font-bold',
                    categoriaHistorico === pill.id ? 'bg-white/20 text-white' : 'bg-muted text-foreground'
                  )}
                >
                  {pill.count}
                </span>
              </button>
            ))}
          </div>

          {/* Barra de Filtros e Ação de Limpar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={filtroHistorico}
                onChange={e => setFiltroHistorico(e.target.value)}
                placeholder="Buscar por número, chave de 44 dígitos, cliente, fornecedor ou CNPJ/CPF..."
                className="w-full pl-9 pr-4 py-2 text-sm rounded-lg border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <button
              type="button"
              onClick={() => setNotaParaDevolucao({ aberta: true, nota: null })}
              className="px-3.5 py-2 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-colors text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0"
            >
              <RotateCcw size={14} />
              Emitir NF-e de Devolução (CFOP {config?.['nfe_devolucao_cfop_estadual'] || '5411'})
            </button>

            {totalEntradas > 0 && (
              <button
                type="button"
                onClick={() => setShowConfirmLimparTudo(true)}
                className="px-3.5 py-2 rounded-lg border border-red-500/40 text-red-600 hover:bg-red-500/10 transition-colors text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0"
              >
                <Trash2 size={14} />
                Limpar Entradas Importadas
              </button>
            )}
          </div>

          {/* Tabela de Notas Fiscais */}
          <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
            {loadingHistorico ? (
              <div className="py-16 text-center text-muted-foreground flex flex-col items-center gap-2">
                <Loader2 className="animate-spin text-primary" size={28} />
                <span className="text-sm">Carregando notas importadas...</span>
              </div>
            ) : notasFiltradas.length === 0 ? (
              <div className="py-16 text-center text-muted-foreground space-y-3">
                <FileText size={36} className="mx-auto text-muted-foreground/40" />
                <p className="text-sm font-semibold">Nenhuma nota fiscal encontrada no histórico.</p>
                <p className="text-xs max-w-sm mx-auto">
                  {filtroHistorico ? 'Nenhum resultado para a busca informada.' : 'Importe suas notas fiscais de entrada para visualizar os custos e lotes aqui.'}
                </p>
                <button
                  type="button"
                  onClick={() => setTabPrincipal('entrada')}
                  className="btn-primary text-xs px-4 py-2 rounded-lg font-semibold inline-flex items-center gap-1.5 mt-2"
                >
                  <Upload size={14} /> Importar Primeira Nota
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Documento / Série</th>
                      <th>Destinatário / Fornecedor</th>
                      <th>Data Emissão</th>
                      <th>Valor Total</th>
                      <th>Chave de Acesso</th>
                      <th className="text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {notasFiltradas.map((nota) => {
                      const ehEntrada = nota.categoria === 'entrada';
                      const nomeParte = ehEntrada
                        ? nota.emitente_nome || 'Fornecedor não identificado'
                        : nota.destinatario_nome || (nota.categoria === 'nfce' ? 'Consumidor Final' : 'Destinatário não identificado');
                      const docParte = ehEntrada ? nota.emitente_cnpj : nota.destinatario_cnpj;

                      return (
                      <tr key={nota.id} className="hover:bg-muted/40 transition-colors">
                        <td>
                          <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                            <span
                              className={cn(
                                'px-1.5 py-0.5 rounded text-[10px] font-bold uppercase',
                                nota.categoria === 'nfe_emitida' && 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
                                nota.categoria === 'devolucao' && 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
                                nota.categoria === 'nfce' && 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
                                nota.categoria === 'entrada' && 'bg-slate-500/15 text-slate-700 dark:text-slate-300'
                              )}
                            >
                              {nota.categoria === 'nfe_emitida'
                                ? 'NF-e Emitida'
                                : nota.categoria === 'devolucao'
                                  ? 'Devolução'
                                  : nota.categoria === 'nfce'
                                    ? 'Cupom NFC-e'
                                    : 'Entrada'}
                            </span>
                            {nota.status === 'cancelada' && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-red-500/15 text-red-600">
                                Cancelada
                              </span>
                            )}
                            {ehEntrada && nota.status === 'processada' && (
                              <span
                                title="Nota já baixada e lançada no estoque"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30"
                              >
                                <CheckCircle2 size={10} /> Feito
                              </span>
                            )}
                            {ehEntrada && nota.status === 'baixada' && (
                              <span
                                title="XML já baixado no sistema (aguardando dar entrada)"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30"
                              >
                                <DownloadCloud size={10} /> Baixado
                              </span>
                            )}
                          </div>
                          <div className="font-semibold text-xs text-foreground">
                            Nº {nota.numero}
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            Série {nota.serie || '1'}
                          </div>
                        </td>
                        <td>
                          <div className="font-medium text-xs text-foreground max-w-xs truncate" title={nomeParte}>
                            {nomeParte}
                          </div>
                          <div className="text-[10px] text-muted-foreground font-mono">
                            {docParte ? formatarCnpj(docParte) : ehEntrada ? '—' : 'CPF/CNPJ não informado'}
                          </div>
                        </td>
                        <td className="text-xs">
                          {nota.data_emissao ? new Date(nota.data_emissao + 'T12:00:00').toLocaleDateString('pt-BR') : '—'}
                        </td>
                        <td className="text-xs font-bold text-foreground">
                          {Number(nota.valor_total || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                        </td>
                        <td>
                          <div className="flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
                            <span title={nota.chave_acesso}>
                              ...{nota.chave_acesso?.slice(-12) || '—'}
                            </span>
                            {nota.chave_acesso && (
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(nota.chave_acesso);
                                  toast({ title: 'Chave copiada!', description: 'Chave de 44 dígitos copiada.' });
                                }}
                                title="Copiar chave de acesso"
                                className="p-1 hover:text-primary transition-colors"
                              >
                                <Copy size={12} />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {ehEntrada ? (
                              <>
                                {nota.status === 'baixada' && nota.xml_raw && nota.xml_raw.includes('<infNFe') && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setTabPrincipal('entrada');
                                      carregarXmlParaPreview(nota.xml_raw!);
                                    }}
                                    className="px-2.5 py-1 text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 rounded-md transition-colors flex items-center gap-1"
                                    title="Abrir XML baixado e concluir entrada no estoque"
                                  >
                                    <Package size={13} />
                                    Dar Entrada
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => setNotaParaDevolucao({ aberta: true, nota })}
                                  className="px-2.5 py-1 text-xs font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 rounded-md transition-colors flex items-center gap-1"
                                  title="Emitir NF-e de Devolução (CFOP 5411/6411) referenciando esta nota"
                                >
                                  <RotateCcw size={13} />
                                  Devolver
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setNotaSelecionadaGrade(nota)}
                                  className="px-2.5 py-1 text-xs font-semibold bg-primary/10 text-primary hover:bg-primary/20 rounded-md transition-colors flex items-center gap-1"
                                  title="Visualizar grade de custos dos produtos da nota"
                                >
                                  <Eye size={13} />
                                  Grade de Custo
                                </button>
                              </>
                            ) : nota.categoria === 'nfce' ? (
                              <button
                                type="button"
                                onClick={() => handleAbrirDocumentoFiscal(nota)}
                                className="px-2.5 py-1 text-xs font-semibold bg-blue-500/10 text-blue-700 dark:text-blue-300 hover:bg-blue-500/20 rounded-md transition-colors flex items-center gap-1"
                                title="Visualizar / Imprimir Cupom Fiscal (NFC-e)"
                              >
                                <Receipt size={13} />
                                Ver Cupom
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleAbrirDocumentoFiscal(nota)}
                                  className="px-2.5 py-1 text-xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 rounded-md transition-colors flex items-center gap-1"
                                  title="Visualizar / Imprimir DANFE da NF-e"
                                >
                                  <Printer size={13} />
                                  DANFE / Imprimir
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleAbrirEtiquetaHistorico(nota)}
                                  className="px-2.5 py-1 text-xs font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 rounded-md transition-colors flex items-center gap-1"
                                  title="Imprimir Etiqueta Reduzida para Caixa (Padrão Mercado Livre)"
                                >
                                  <Truck size={13} />
                                  Etiqueta
                                </button>
                              </>
                            )}

                            {nota.xml_raw && nota.xml_raw.trim().startsWith('<') && (
                              <button
                                type="button"
                                onClick={() => handleDownloadXml(nota)}
                                className="p-1.5 text-muted-foreground hover:text-foreground rounded-md hover:bg-muted transition-colors"
                                title="Baixar arquivo XML"
                              >
                                <Download size={14} />
                              </button>
                            )}

                            {ehEntrada && nota.origem === 'nfe_importadas' && (
                              <button
                                type="button"
                                onClick={() => handleExcluirNota(nota)}
                                disabled={deletandoNotaId === nota.id}
                                className="p-1.5 text-red-500 hover:text-red-700 rounded-md hover:bg-red-500/10 transition-colors disabled:opacity-50"
                                title="Excluir nota e seus lotes"
                              >
                                {deletandoNotaId === nota.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );})}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Grade de Custos Completa da NF-e */}
      {notaSelecionadaGrade && (
        <GradeCustosModal
          nota={notaSelecionadaGrade}
          itens={itensGradeNota}
          onClose={() => setNotaSelecionadaGrade(null)}
          onDownloadXml={handleDownloadXml}
        />
      )}

      {/* Modal: Confirmar Limpar Todo Histórico de Notas */}
      {showConfirmLimparTudo && (
        <ConfirmLimparHistoricoModal
          totalEntradas={totalEntradas}
          limpando={limpandoTudo}
          onCancel={() => setShowConfirmLimparTudo(false)}
          onConfirm={handleLimparTodoHistorico}
        />
      )}

      {/* Modal: Emissão de NF-e de Devolução (CFOP 5411 / 6411) */}
      {notaParaDevolucao.aberta && (
        <DevolucaoNFeModal
          notaOrigem={notaParaDevolucao.nota}
          config={config || {}}
          onClose={() => setNotaParaDevolucao({ aberta: false })}
          onEmitida={(dados, resultado) => {
            setNotaParaDevolucao({ aberta: false });
            setDanfeDevolucao({ dados, resultado });
            refetchHistorico();
          }}
        />
      )}

      {/* DANFE da NF-e Emitida / Devolvida */}
      {danfeDevolucao && (
        <DanfeModal
          dados={danfeDevolucao.dados}
          resultado={danfeDevolucao.resultado}
          onClose={() => setDanfeDevolucao(null)}
        />
      )}

      {/* Cupom Fiscal (NFC-e) */}
      {cupomVisualizacao && (
        <DanfeNfceModal
          dados={cupomVisualizacao.dados}
          resultado={cupomVisualizacao.resultado}
          onClose={() => setCupomVisualizacao(null)}
        />
      )}

      {/* Etiqueta de Transporte (DANFE Simplificado - Caixa) */}
      {etiquetaHistorico && (
        <EtiquetaTransporteModal
          dados={etiquetaHistorico}
          onClose={() => setEtiquetaHistorico(null)}
        />
      )}
    </div>
  );
}

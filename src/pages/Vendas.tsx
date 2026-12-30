import { useAppContext } from '@/components/Layout';
import { ShoppingCart, Loader2, Eye, X, FileText, Printer, Download, CheckCircle, AlertCircle, Send, Receipt, UserCheck, XCircle, Truck, Search } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import {
  filtrarVendasLista,
  resumirFaturamentoPorFormaPagamento,
  type CategoriaFormaPagamento,
  type PeriodoFiltroVendas,
  type StatusFiscalFiltroVendas,
} from '@/lib/dashboard-vendas-utils';
import {
  NFeVendaData,
  NFeResultado,
  TipoDocumentoFiscal,
  ModeloFiscal,
  getVendaNFeRecord,
  emitirDocumentoFiscal,
  cancelarDocumentoFiscal,
  baixarXmlNFe,
} from '@/services/nfeService';
import DanfeModal from '@/components/DanfeModal';
import DanfeNfceModal from '@/components/DanfeNfceModal';
import EtiquetaTransporteModal, { EtiquetaTransporteProps } from '@/components/EtiquetaTransporteModal';
import CepInput from '@/components/CepInput';
import { parseEnderecoCompleto } from '@/services/cepService';

interface VendaDB {
  id: string;
  numero: string;
  cliente_id: string | null;
  cliente_nome: string;
  total: number;
  forma_pagamento: string;
  created_by: string | null;
  created_at: string;
  frete_transportadora: string;
  frete_valor: number;
  frete_modalidade?: number;
  frete_volumes?: number;
  frete_especie?: string;
  frete_peso_bruto?: number;
  frete_peso_liquido?: number;
  tipo_documento_fiscal?: string;
  nfe_chave?: string;
  nfe_numero?: string;
  nfe_protocolo?: string;
  nfe_status?: string;
  nfe_xml?: string;
}

interface ItemVendaDB {
  id: string;
  produto_id: string | null;
  produto_nome: string;
  produto_codigo: string;
  quantidade: number;
  preco_unitario: number;
  subtotal: number;
}

const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function useVendas() {
  return useQuery({
    queryKey: ['vendas'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('vendas')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as VendaDB[];
    },
  });
}

function useItensVenda(vendaId: string | null) {
  return useQuery({
    queryKey: ['itens_venda', vendaId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('itens_venda')
        .select('*')
        .eq('venda_id', vendaId!);
      if (error) throw error;
      return (data ?? []) as ItemVendaDB[];
    },
    enabled: !!vendaId,
  });
}

function useConfiguracoes() {
  return useQuery({
    queryKey: ['configuracoes'],
    queryFn: async () => {
      const { data, error } = await supabase.from('configuracoes').select('chave, valor');
      if (error) throw error;
      const map: Record<string, string> = {};
      (data ?? []).forEach((r: any) => { map[r.chave] = r.valor; });
      return map;
    },
  });
}

export default function Vendas() {
  const { userRole } = useAppContext();
  const isAdmin = userRole === 'admin';
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: vendas, isLoading } = useVendas();
  const { data: config } = useConfiguracoes();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data: itensDetail } = useItensVenda(selectedId);

  // Filtros do histórico de vendas
  const [searchParams] = useSearchParams();
  const pagamentoUrl = searchParams.get('pagamento') || '';
  const pagamentosValidos: CategoriaFormaPagamento[] = ['pix', 'debito', 'link', 'boleto', 'dinheiro', 'credito', 'outros'];
  const [busca, setBusca] = useState('');
  const [periodoFiltro, setPeriodoFiltro] = useState<PeriodoFiltroVendas>('todos');
  const [statusFiscalFiltro, setStatusFiscalFiltro] = useState<StatusFiscalFiltroVendas>('todos');
  const [formaPagamentoFiltro, setFormaPagamentoFiltro] = useState<'todas' | CategoriaFormaPagamento>(
    pagamentosValidos.includes(pagamentoUrl as CategoriaFormaPagamento)
      ? (pagamentoUrl as CategoriaFormaPagamento)
      : 'todas',
  );

  // Estados para Emissão e Visualização
  const [vendaParaEmitir, setVendaParaEmitir] = useState<VendaDB | null>(null);
  const [tipoDocumentoEmissao, setTipoDocumentoEmissao] = useState<TipoDocumentoFiscal>('nfce');
  const { data: itensParaEmitir } = useItensVenda(vendaParaEmitir?.id ?? null);
  const [danfeAtivo, setDanfeAtivo] = useState<{ dados: NFeVendaData; resultado: NFeResultado } | null>(null);
  const [emitindo, setEmitindo] = useState(false);
  const [observacaoNota, setObservacaoNota] = useState('');
  const [transporteForm, setTransporteForm] = useState({
    transportadora: '',
    modalidade: 9,
    volumes: '',
    especie: 'CAIXA',
    pesoBruto: '',
    pesoLiquido: '',
  });
  const [docParaCancelar, setDocParaCancelar] = useState<{ venda: VendaDB; nfeRecord?: NFeResultado | null } | null>(null);
  const [justificativaCancelamento, setJustificativaCancelamento] = useState('');
  const [cancelando, setCancelando] = useState(false);
  const [etiquetaAtiva, setEtiquetaAtiva] = useState<EtiquetaTransporteProps['dados'] | null>(null);

  // Formulário do destinatário para emissão (permite conferir/editar dados no modal)
  const [destinatarioForm, setDestinatarioForm] = useState({
    nome: '',
    cpfCnpj: '',
    endereco: '',
    bairro: 'Centro',
    cidade: 'Campo Grande',
    uf: 'MS',
    cep: '79000-000',
    telefone: '',
  });

  const selectedVenda = vendas?.find(v => v.id === selectedId);

  const vendasFiltradas = useMemo(
    () =>
      filtrarVendasLista(
        vendas ?? [],
        {
          busca,
          periodo: periodoFiltro,
          statusFiscal: statusFiscalFiltro,
          formaPagamento: formaPagamentoFiltro,
        },
        (id) => getVendaNFeRecord(id),
      ),
    [vendas, busca, periodoFiltro, statusFiscalFiltro, formaPagamentoFiltro],
  );

  const resumoPagamentosFiltrado = useMemo(
    () => resumirFaturamentoPorFormaPagamento(vendasFiltradas.lista),
    [vendasFiltradas.lista],
  );

  const temFiltroAtivo =
    busca.trim() !== '' ||
    periodoFiltro !== 'todos' ||
    statusFiscalFiltro !== 'todos' ||
    formaPagamentoFiltro !== 'todas';

  // Iniciar fluxo de emissão
  const handleAbrirEmissao = async (venda: VendaDB, tipoPref: TipoDocumentoFiscal = 'nfce') => {
    setVendaParaEmitir(venda);
    setTipoDocumentoEmissao(tipoPref);
    setObservacaoNota('');
    setTransporteForm({
      transportadora: venda.frete_transportadora || '',
      modalidade:
        venda.frete_modalidade !== undefined && venda.frete_modalidade !== null
          ? Number(venda.frete_modalidade)
          : (Number(venda.frete_valor || 0) > 0 || venda.frete_transportadora?.trim() ? 0 : 9),
      volumes: venda.frete_volumes && Number(venda.frete_volumes) > 0 ? String(venda.frete_volumes) : '',
      especie: venda.frete_especie || 'CAIXA',
      pesoBruto: venda.frete_peso_bruto && Number(venda.frete_peso_bruto) > 0 ? String(venda.frete_peso_bruto) : '',
      pesoLiquido: venda.frete_peso_liquido && Number(venda.frete_peso_liquido) > 0 ? String(venda.frete_peso_liquido) : '',
    });

    // Carrega dados do cliente se cadastrado por ID ou busca por nome
    let cliData: any = null;
    if (venda.cliente_id) {
      const { data: cli } = await supabase.from('clientes').select('*').eq('id', venda.cliente_id).maybeSingle();
      cliData = cli;
    } else if (venda.cliente_nome && venda.cliente_nome !== 'Cliente Balcão') {
      const { data: cli } = await supabase.from('clientes').select('*').ilike('nome', venda.cliente_nome).maybeSingle();
      cliData = cli;
    }

    if (cliData) {
      const parsedEnd = parseEnderecoCompleto(cliData.endereco);
      const ruaNum = [cliData.rua || parsedEnd.rua, cliData.numero || parsedEnd.numero].filter(Boolean).join(', ');
      setDestinatarioForm({
        nome: cliData.nome || venda.cliente_nome,
        cpfCnpj: cliData.cpf_cnpj || '',
        endereco: ruaNum || cliData.endereco || 'Logradouro principal',
        bairro: cliData.bairro || parsedEnd.bairro || 'Centro',
        cidade: cliData.cidade || parsedEnd.cidade || config?.['empresa_cidade'] || 'Campo Grande',
        uf: (cliData.uf || parsedEnd.uf || config?.['empresa_uf'] || 'MS').toUpperCase(),
        cep: cliData.cep || parsedEnd.cep || config?.['empresa_cep'] || '79000-000',
        telefone: cliData.telefone || '',
      });
      return;
    }

    setDestinatarioForm({
      nome: venda.cliente_nome || 'Consumidor Final',
      cpfCnpj: '',
      endereco: 'Logradouro principal',
      bairro: 'Centro',
      cidade: config?.['empresa_cidade'] || 'Campo Grande',
      uf: config?.['empresa_uf'] || 'MS',
      cep: config?.['empresa_cep'] || '79000-000',
      telefone: '',
    });
  };

  // Disparo da transmissão da NFC-e ou NF-e
  const handleConfirmarEmissao = async () => {
    if (!vendaParaEmitir || !itensParaEmitir) return;

    const isNfce = tipoDocumentoEmissao === 'nfce';

    if (!isNfce && !destinatarioForm.nome.trim()) {
      toast({ title: 'Nome do cliente é obrigatório para emissão de NF-e', variant: 'destructive' });
      return;
    }

    const cnpjEmpresa = config?.['empresa_cnpj'] || '';
    if (!cnpjEmpresa) {
      toast({
        title: 'CNPJ da empresa não configurado',
        description: 'Acesse Configurações e preencha os dados da sua empresa antes de emitir.',
        variant: 'destructive',
      });
      return;
    }

    setEmitindo(true);

    try {
      const serie = isNfce ? (config?.['nfce_serie'] || '1') : (config?.['nfe_serie'] || '1');
      const proximoNum = parseInt(isNfce ? (config?.['nfce_proximo_numero'] || '1') : (config?.['nfe_proximo_numero'] || '1'), 10);
      const ambiente = (config?.['nfe_ambiente'] || 'producao') as 'homologacao' | 'producao';
      const natOp = isNfce ? 'VENDA AO CONSUMIDOR' : (config?.['nfe_natureza_operacao'] || 'Venda de mercadoria adquirida de terceiros');
      const cfopPadrao = config?.['nfe_cfop_padrao'] || '5102';
      const tokenFocus = config?.['nfe_focus_token'] || '';

      const freteVal = Number(vendaParaEmitir.frete_valor) || 0;
      const totalItens = itensParaEmitir.reduce((acc, it) => acc + Number(it.subtotal), 0);
      const freteVolNum = Math.max(0, Math.round(Number(transporteForm.volumes || 0)));
      const fretePesoBNum = Math.max(0, Number(String(transporteForm.pesoBruto || '').replace(',', '.')) || 0);
      const fretePesoLNum = Math.max(0, Number(String(transporteForm.pesoLiquido || '').replace(',', '.')) || 0);
      const freteTranspNome = transporteForm.transportadora.trim();
      const freteEspNome = transporteForm.especie.trim().toUpperCase();
      const freteModNum = Number(transporteForm.modalidade ?? 9);

      // Salva dados atualizados de transporte/volumes na venda
      await (supabase as any)
        .from('vendas')
        .update({
          frete_transportadora: freteTranspNome,
          frete_modalidade: freteModNum,
          frete_volumes: freteVolNum,
          frete_especie: freteEspNome,
          frete_peso_bruto: fretePesoBNum,
          frete_peso_liquido: fretePesoLNum,
        })
        .eq('id', vendaParaEmitir.id);

      const docData: NFeVendaData = {
        vendaId: vendaParaEmitir.id,
        vendaNumero: vendaParaEmitir.numero,
        dataEmissao: new Date(),
        naturezaOperacao: natOp,
        serie,
        numero: proximoNum,
        modelo: isNfce ? '65' : '55',
        tipo: tipoDocumentoEmissao,
        ambiente,
        formaPagamento: vendaParaEmitir.forma_pagamento || 'Dinheiro',
        freteModalidade: freteModNum,
        freteTransportadora: freteTranspNome || undefined,
        freteValor: freteVal,
        freteVolumes: freteVolNum || undefined,
        freteEspecie: freteEspNome || undefined,
        fretePesoBruto: fretePesoBNum || undefined,
        fretePesoLiquido: fretePesoLNum || undefined,
        totalProdutos: totalItens,
        totalVenda: Number(vendaParaEmitir.total),
        informacoesAdicionais: observacaoNota.trim() || undefined,
        cscId: ambiente === 'homologacao'
          ? (config?.['nfce_id_csc_homologacao'] || config?.['nfce_id_csc'] || '000001')
          : (config?.['nfce_id_csc'] || '000001'),
        cscToken: ambiente === 'homologacao'
          ? (config?.['nfce_csc_homologacao'] || config?.['nfce_csc'] || 'ffa0a4ef9c0175f8e08893a1b45c5ef39661')
          : (config?.['nfce_csc'] || '801f32f748c67f2b31b530e515983c469c37'),
        emitente: {
          cnpj: cnpjEmpresa,
          razaoSocial: config?.['empresa_nome'] || 'G Autopeças & Acessórios',
          nomeFantasia: config?.['empresa_nome_fantasia'] || 'G Autopeças & Acessórios',
          ie: config?.['empresa_ie'] || 'ISENTO',
          endereco: config?.['empresa_endereco'] || 'Rua Principal',
          numero: config?.['empresa_numero'] || 'S/N',
          bairro: config?.['empresa_bairro'] || 'Centro',
          cidade: config?.['empresa_cidade'] || 'Campo Grande',
          cmun: config?.['empresa_cmun'] || '5002704',
          uf: config?.['empresa_uf'] || 'MS',
          cep: config?.['empresa_cep'] || '79000-000',
          telefone: config?.['empresa_telefone'] || '',
          email: config?.['empresa_email'] || '',
          regimeTributario: config?.['nfe_regime_tributario'] || '1',
        },
        destinatario: {
          nome: destinatarioForm.nome.trim() || 'CONSUMIDOR FINAL',
          cpfCnpj: destinatarioForm.cpfCnpj,
          endereco: destinatarioForm.endereco,
          bairro: destinatarioForm.bairro,
          cidade: destinatarioForm.cidade,
          uf: destinatarioForm.uf,
          cep: destinatarioForm.cep,
          telefone: destinatarioForm.telefone,
        },
        itens: itensParaEmitir.map((it, idx) => ({
          id: it.id,
          codigo: it.produto_codigo || `COD-${idx + 1}`,
          descricao: it.produto_nome,
          ncm: '87082999',
          cfop: cfopPadrao,
          unidade: 'UN',
          quantidade: it.quantidade,
          valorUnitario: Number(it.quantidade) > 0
            ? Number((Number(it.subtotal) / Number(it.quantidade)).toFixed(4))
            : Number(it.preco_unitario),
          valorTotal: Number(it.subtotal),
          icmsAliquota: Number(config?.['icms_percentual'] || 17),
          pisAliquota: Number(config?.['pis_percentual'] || 1.65),
          cofinsAliquota: Number(config?.['cofins_percentual'] || 7.6),
        })),
      };

      const resultado = await emitirDocumentoFiscal(docData, tokenFocus);

      queryClient.invalidateQueries({ queryKey: ['configuracoes'] });
      queryClient.invalidateQueries({ queryKey: ['vendas'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-nfes'] });

      toast({
        title: isNfce ? 'Cupom Fiscal (NFC-e) Emitido com Sucesso!' : 'NF-e Autorizada com Sucesso!',
        description: `Chave: ${resultado.chaveAcesso.slice(0, 15)}... Pronto para impressão.`,
      });

      setVendaParaEmitir(null);
      // Abre o DANFE/Cupom diretamente para conferência e impressão
      setDanfeAtivo({ dados: docData, resultado });
    } catch (err: any) {
      toast({
        title: 'Erro na emissão fiscal',
        description: err.message || 'Verifique os dados cadastrais da empresa e tente novamente.',
        variant: 'destructive',
      });
    } finally {
      setEmitindo(false);
    }
  };

  const handleConfirmarCancelamento = async () => {
    if (!docParaCancelar) return;
    const just = justificativaCancelamento.trim();
    if (just.length < 15) {
      toast({
        title: 'Justificativa muito curta',
        description: 'A SEFAZ exige no mínimo 15 caracteres para cancelar NF-e ou NFC-e.',
        variant: 'destructive',
      });
      return;
    }

    setCancelando(true);
    try {
      const { venda, nfeRecord } = docParaCancelar;
      const tipoDoc: TipoDocumentoFiscal = (nfeRecord?.tipo || venda.tipo_documento_fiscal) === 'nfce' ? 'nfce' : 'nfe';
      const ambiente = (config?.['nfe_ambiente'] || 'producao') as 'homologacao' | 'producao';
      const res = await cancelarDocumentoFiscal({
        vendaId: venda.id,
        vendaNumero: venda.numero,
        chaveAcesso: nfeRecord?.chaveAcesso || venda.nfe_chave || '',
        numero: nfeRecord?.numero || Number(venda.nfe_numero || 1),
        serie: nfeRecord?.serie || '1',
        tipo: tipoDoc,
        justificativa: just,
        ambiente,
        tokenFocus: config?.['nfe_focus_token'],
        protocoloAutorizacao: nfeRecord?.protocoloAutorizacao || venda.nfe_protocolo || '',
        cnpjEmitente: config?.['empresa_cnpj'] || '',
        uf: config?.['empresa_uf'] || 'MS',
      });

      queryClient.invalidateQueries({ queryKey: ['vendas'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-nfes'] });
      queryClient.invalidateQueries({ queryKey: ['nfe_importadas'] });

      toast({
        title: tipoDoc === 'nfce' ? 'Cupom Fiscal (NFC-e) cancelado!' : 'NF-e cancelada!',
        description: `Protocolo: ${res.protocoloCancelamento}`,
      });
      setDocParaCancelar(null);
      setJustificativaCancelamento('');
    } catch (err: any) {
      toast({
        title: 'Erro ao cancelar documento fiscal',
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setCancelando(false);
    }
  };

  const handleAbrirEtiquetaTransporte = async (venda: VendaDB, nfeRecord?: NFeResultado | null) => {
    const [{ data: itens }, clienteRes] = await Promise.all([
      supabase.from('itens_venda').select('produto_codigo, produto_nome, quantidade').eq('venda_id', venda.id),
      venda.cliente_id
        ? (supabase as any).from('clientes').select('nome, cpf_cnpj, endereco, rua, numero, bairro, cidade, uf, cep, telefone').eq('id', venda.cliente_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const cli = (clienteRes as any)?.data;
    const cliParsed = cli ? parseEnderecoCompleto(cli.endereco) : null;
    const cliRuaNum = cli ? [cli.rua || cliParsed?.rua, cli.numero || cliParsed?.numero].filter(Boolean).join(', ') : '';
    const cliEnd = [cliRuaNum, cli?.bairro || cliParsed?.bairro].filter(Boolean).join(' - ') || cli?.endereco || '';
    const isMod55 = (nfeRecord?.tipo || venda.tipo_documento_fiscal) === 'nfe';
    const numDoc = String(nfeRecord?.numero || venda.nfe_numero || '') || undefined;
    setEtiquetaAtiva({
      numeroVenda: venda.numero,
      dataEmissao: new Date(venda.created_at),
      chaveNfe: nfeRecord?.chaveAcesso || venda.nfe_chave || undefined,
      modelo: isMod55 ? '55' : '65',
      numeroNfe: isMod55 ? numDoc : undefined,
      numeroNfce: !isMod55 ? numDoc : undefined,
      protocolo: nfeRecord?.protocoloAutorizacao || venda.nfe_protocolo || undefined,
      valorTotal: Number(venda.total),
      freteTransportadora: venda.frete_transportadora || undefined,
      freteValor: Number(venda.frete_valor || 0),
      freteVolumes: venda.frete_volumes && Number(venda.frete_volumes) > 0 ? Number(venda.frete_volumes) : undefined,
      freteEspecie: venda.frete_especie || undefined,
      fretePesoBruto: venda.frete_peso_bruto && Number(venda.frete_peso_bruto) > 0 ? Number(venda.frete_peso_bruto) : undefined,
      remetente: {
        nomeFantasia: config?.['empresa_nome_fantasia'] || 'G Autopeças & Acessórios',
        razaoSocial: config?.['empresa_nome'] || '',
        cnpj: config?.['empresa_cnpj'] || '',
        ie: config?.['empresa_ie'] || '',
        endereco: config?.['empresa_endereco'] || '',
        cidade: config?.['empresa_cidade'] || 'Campo Grande',
        uf: config?.['empresa_uf'] || 'MS',
        cep: config?.['empresa_cep'] || '',
        telefone: config?.['empresa_telefone'] || '',
      },
      destinatario: {
        nome: cli?.nome || venda.cliente_nome || 'Consumidor Final',
        cpfCnpj: cli?.cpf_cnpj || '',
        endereco: cliEnd,
        cidade: cli?.cidade || cliParsed?.cidade || config?.['empresa_cidade'] || 'Campo Grande',
        uf: (cli?.uf || cliParsed?.uf || config?.['empresa_uf'] || 'MS').toUpperCase(),
        cep: cli?.cep || cliParsed?.cep || '',
        telefone: cli?.telefone || '',
      },
      itens: (itens ?? []).map((it: any) => ({
        codigo: it.produto_codigo || '',
        descricao: it.produto_nome || 'Peça Automotiva',
        quantidade: Number(it.quantidade || 1),
      })),
    });
  };

  // Abrir documento já emitido anteriormente (NFC-e ou NF-e)
  const handleAbrirDanfeExistente = (venda: VendaDB, nfeRecord?: NFeResultado | null) => {
    const isNfce = (nfeRecord?.tipo || venda.tipo_documento_fiscal) === 'nfce';
    const freteVal = Number(venda.frete_valor) || 0;
    const xmlStr = nfeRecord?.xml || venda.nfe_xml || '';
    const infCplMatch = xmlStr.match(/<infCpl>([\s\S]*?)<\/infCpl>/i);
    const informacoesAdicionais = infCplMatch
      ? infCplMatch[1]
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&amp;/g, '&')
          .trim()
      : undefined;

    const extractTag = (tag: string) => {
      const m = xmlStr.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i'));
      return m ? m[1].trim() : '';
    };
    const volQtdXml = Number(extractTag('qVol') || 0);
    const volEspXml = extractTag('esp');
    const volPesoBXml = Number(extractTag('pesoB') || 0);
    const volPesoLXml = Number(extractTag('pesoL') || 0);
    const modFreteXml = extractTag('modFrete');
    const transpXml = extractTag('xNome');

    const nfeData: NFeVendaData = {
      vendaId: venda.id,
      vendaNumero: venda.numero,
      dataEmissao: new Date(nfeRecord?.dataAutorizacao || venda.created_at),
      naturezaOperacao: isNfce ? 'VENDA AO CONSUMIDOR' : (config?.['nfe_natureza_operacao'] || 'Venda de mercadoria adquirida de terceiros'),
      serie: nfeRecord?.serie || '1',
      numero: nfeRecord?.numero || Number(venda.nfe_numero || 1),
      modelo: isNfce ? '65' : '55',
      tipo: isNfce ? 'nfce' : 'nfe',
      ambiente: (config?.['nfe_ambiente'] || 'producao') as 'homologacao' | 'producao',
      formaPagamento: venda.forma_pagamento || 'Dinheiro',
      freteModalidade:
        venda.frete_modalidade !== undefined && venda.frete_modalidade !== null
          ? Number(venda.frete_modalidade)
          : (modFreteXml ? Number(modFreteXml) : (freteVal > 0 ? 0 : 9)),
      freteTransportadora: venda.frete_transportadora || transpXml || undefined,
      freteValor: freteVal,
      freteVolumes: Number(venda.frete_volumes || volQtdXml || 0) || undefined,
      freteEspecie: venda.frete_especie || volEspXml || undefined,
      fretePesoBruto: Number(venda.frete_peso_bruto || volPesoBXml || 0) || undefined,
      fretePesoLiquido: Number(venda.frete_peso_liquido || volPesoLXml || 0) || undefined,
      totalProdutos: Number(venda.total) - freteVal,
      totalVenda: Number(venda.total),
      informacoesAdicionais,
      emitente: {
        cnpj: config?.['empresa_cnpj'] || '00.000.000/0000-00',
        razaoSocial: config?.['empresa_nome'] || 'G Autopeças & Acessórios',
        nomeFantasia: config?.['empresa_nome_fantasia'] || 'G Autopeças & Acessórios',
        ie: config?.['empresa_ie'] || 'ISENTO',
        endereco: config?.['empresa_endereco'] || 'Rua Principal',
        cidade: config?.['empresa_cidade'] || 'Campo Grande',
        uf: config?.['empresa_uf'] || 'MS',
        cep: config?.['empresa_cep'] || '79000-000',
        telefone: config?.['empresa_telefone'] || '',
        email: config?.['empresa_email'] || '',
        regimeTributario: config?.['nfe_regime_tributario'] || '1',
      },
      destinatario: {
        nome: venda.cliente_nome || 'CONSUMIDOR FINAL',
        cpfCnpj: (venda as any).cliente_cpf_cnpj || '',
      },
      itens: [
        {
          id: '1',
          codigo: 'PRD-01',
          descricao: `Itens da Venda ${venda.numero}`,
          ncm: '87082999',
          cfop: config?.['nfe_cfop_padrao'] || '5102',
          unidade: 'UN',
          quantidade: 1,
          valorUnitario: Number(venda.total) - freteVal,
          valorTotal: Number(venda.total) - freteVal,
          icmsAliquota: Number(config?.['icms_percentual'] || 17),
        },
      ],
    };

    const resultado: NFeResultado = nfeRecord || {
      sucesso: true,
      status: 'autorizada',
      modelo: isNfce ? '65' : '55',
      tipo: isNfce ? 'nfce' : 'nfe',
      chaveAcesso: venda.nfe_chave || '50260000000000000000000000000000000000000000',
      numero: Number(venda.nfe_numero || 1),
      serie: '1',
      protocoloAutorizacao: venda.nfe_protocolo || '150260000000000',
      dataAutorizacao: venda.created_at,
      mensagem: isNfce ? 'NFC-e Autorizada' : 'NF-e Autorizada',
      xml: venda.nfe_xml,
    };

    setDanfeAtivo({ dados: nfeData, resultado });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Vendas e Emissão Fiscal</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {vendas?.length ?? 0} vendas realizadas · Emissão de Cupom Fiscal (NFC-e) e NF-e
          </p>
        </div>

        {config?.['empresa_cnpj'] && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-card border text-xs text-muted-foreground">
            <span className={cn(
              "h-2 w-2 rounded-full",
              config?.['nfe_ambiente'] === 'producao' ? "bg-emerald-500" : "bg-amber-500"
            )} />
            <span>SEFAZ: {config?.['nfe_ambiente'] === 'producao' ? 'Produção (Real)' : 'Homologação (Testes)'}</span>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : !vendas?.length ? (
        <div className="rounded-xl border bg-card shadow-sm py-16 text-center">
          <ShoppingCart size={40} className="mx-auto mb-3 text-muted-foreground/30" />
          <p className="font-semibold text-muted-foreground">Nenhuma venda registrada</p>
          <p className="text-sm text-muted-foreground/70 mt-1">As vendas aparecerão aqui quando orçamentos forem finalizados</p>
        </div>
      ) : (
        <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShoppingCart size={16} className="text-primary" />
                <h2 className="font-semibold text-sm">Histórico de Vendas & Documentos Fiscais</h2>
              </div>
              <p className="text-xs text-muted-foreground">
                Exibindo <strong className="text-foreground">{vendasFiltradas.qtd}</strong> de {vendas.length} vendas ·{' '}
                Total: <strong className="text-foreground">{fmt(vendasFiltradas.totalValor)}</strong>
              </p>
            </div>

            <div className="flex flex-col lg:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={busca}
                  onChange={e => setBusca(e.target.value)}
                  placeholder="Buscar por cliente, VDA-..., nº da nota ou chave..."
                  className="w-full rounded-lg border bg-background pl-9 pr-8 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
                {busca && (
                  <button
                    type="button"
                    onClick={() => setBusca('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    title="Limpar busca"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {([
                  { id: 'hoje', label: 'Hoje' },
                  { id: '7d', label: '7 dias' },
                  { id: 'mes', label: 'Mês' },
                  { id: 'todos', label: 'Todos' },
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPeriodoFiltro(opt.id)}
                    className={cn(
                      'px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors',
                      periodoFiltro === opt.id
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {([
                  { id: 'todos', label: 'Todas' },
                  { id: 'emitidas', label: 'Emitidas' },
                  { id: 'sem_nota', label: 'Sem Nota' },
                  { id: 'canceladas', label: 'Canceladas' },
                ] as const).map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatusFiscalFiltro(opt.id)}
                    className={cn(
                      'px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors',
                      statusFiscalFiltro === opt.id
                        ? 'bg-foreground text-background border-foreground'
                        : 'bg-background text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {opt.label}
                  </button>
                ))}

                {temFiltroAtivo && (
                  <button
                    type="button"
                    onClick={() => {
                      setBusca('');
                      setPeriodoFiltro('todos');
                      setStatusFiscalFiltro('todos');
                      setFormaPagamentoFiltro('todas');
                    }}
                    className="px-2 py-1.5 text-xs font-semibold text-primary hover:underline"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>

            {/* Filtro e Resumo por Forma de Pagamento */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mr-1">
                Pagamento:
              </span>
              {([
                { id: 'todas', label: 'Todas' },
                { id: 'pix', label: 'Pix' },
                { id: 'debito', label: 'Débito' },
                { id: 'link', label: 'Link' },
                { id: 'boleto', label: 'Boleto' },
                { id: 'dinheiro', label: 'Dinheiro' },
                { id: 'credito', label: 'Crédito' },
              ] as const).map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFormaPagamentoFiltro(opt.id)}
                  className={cn(
                    'px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors',
                    formaPagamentoFiltro === opt.id
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-background text-muted-foreground hover:text-foreground',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 gap-2">
              {resumoPagamentosFiltrado.map((fp) => (
                <button
                  key={fp.key}
                  type="button"
                  onClick={() => setFormaPagamentoFiltro(prev => (prev === fp.key ? 'todas' : fp.key))}
                  className={cn(
                    'rounded-lg border px-2.5 py-2 text-left transition-colors',
                    formaPagamentoFiltro === fp.key
                      ? 'border-emerald-500 bg-emerald-500/10'
                      : 'bg-muted/20 hover:bg-muted/40',
                  )}
                >
                  <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase text-muted-foreground">
                    <span>{fp.label}</span>
                    <span>{fp.qtd}x</span>
                  </div>
                  <p className="text-xs font-bold text-foreground mt-0.5 truncate">{fmt(fp.total)}</p>
                </button>
              ))}
            </div>
          </div>

          {vendasFiltradas.lista.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              Nenhuma venda encontrada para os filtros selecionados.
            </div>
          ) : (
            <>
              {/* Visualização em Cards (Mobile / PWA) */}
              <div className="md:hidden divide-y">
                {vendasFiltradas.lista.map(v => {
                  const nfeRecord = getVendaNFeRecord(v.id);
                  const isCancelada = nfeRecord?.status === 'cancelada' || v.nfe_status === 'cancelada';
                  const isEmitida = !isCancelada && (nfeRecord?.status === 'autorizada' || v.nfe_status === 'autorizada');
                  const isNfce = (nfeRecord?.tipo || v.tipo_documento_fiscal) === 'nfce';
                  const numDoc = nfeRecord?.numero || v.nfe_numero;

                  return (
                    <div key={v.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-semibold text-primary">{v.numero}</p>
                          <p className="font-semibold text-sm truncate">{v.cliente_nome}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {new Date(v.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                            {' · '}{v.forma_pagamento}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-bold text-sm">{fmt(v.total)}</p>
                          {isCancelada ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 mt-1 rounded-md text-[10px] font-semibold bg-red-500/15 text-red-600">
                              <XCircle size={10} /> {isNfce ? 'NFC-e' : 'NF-e'} Nº {numDoc} Canc.
                            </span>
                          ) : isEmitida ? (
                            <span className={cn(
                              'inline-flex items-center gap-1 px-2 py-0.5 mt-1 rounded-md text-[10px] font-semibold',
                              isNfce ? 'bg-emerald-500/15 text-emerald-600' : 'bg-blue-500/15 text-blue-600',
                            )}>
                              {isNfce ? <Receipt size={10} /> : <FileText size={10} />}
                              {isNfce ? 'NFC-e' : 'NF-e'} Nº {numDoc}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 mt-1 rounded-md text-[10px] font-medium bg-muted text-muted-foreground">
                              Sem nota
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {(isEmitida || isCancelada) ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAbrirDanfeExistente(v, nfeRecord)}
                              className={cn(
                                'px-3 py-2 text-xs font-semibold rounded-lg text-white flex items-center gap-1.5',
                                isCancelada ? 'bg-slate-600' : isNfce ? 'bg-emerald-600' : 'bg-blue-600',
                              )}
                            >
                              {isNfce ? <Receipt size={13} /> : <Printer size={13} />}
                              {isNfce ? 'Cupom' : 'DANFE'}
                            </button>
                            {(nfeRecord?.xml || v.nfe_xml) && (
                              <button
                                type="button"
                                onClick={() => baixarXmlNFe(nfeRecord?.chaveAcesso || v.nfe_chave || '', nfeRecord?.xml || v.nfe_xml, isNfce ? 'nfce' : 'nfe')}
                                className="px-2.5 py-2 text-xs font-semibold rounded-lg border flex items-center gap-1"
                              >
                                <Download size={13} /> XML
                              </button>
                            )}
                            {isEmitida && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDocParaCancelar({ venda: v, nfeRecord });
                                  setJustificativaCancelamento('');
                                }}
                                className="px-2.5 py-2 text-xs font-semibold rounded-lg border border-red-500/40 text-red-600 flex items-center gap-1"
                              >
                                <XCircle size={13} /> Cancelar
                              </button>
                            )}
                            {isCancelada && (
                              <button
                                type="button"
                                onClick={() => handleAbrirEmissao(v, isNfce ? 'nfce' : 'nfe')}
                                className="px-2.5 py-2 text-xs font-semibold rounded-lg border"
                              >
                                Reemitir
                              </button>
                            )}
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAbrirEmissao(v, 'nfce')}
                              className="px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white flex items-center gap-1.5"
                            >
                              <Receipt size={13} /> Cupom (NFC-e)
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAbrirEmissao(v, 'nfe')}
                              className="px-3 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white flex items-center gap-1.5"
                            >
                              <FileText size={13} /> NF-e (55)
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleAbrirEtiquetaTransporte(v, nfeRecord)}
                          className="px-2.5 py-2 text-xs font-semibold rounded-lg border border-amber-500/40 text-amber-700 dark:text-amber-400 flex items-center gap-1"
                        >
                          <Truck size={13} /> Etiqueta
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedId(v.id)}
                          className="px-2.5 py-2 text-xs font-semibold rounded-lg border text-muted-foreground flex items-center gap-1"
                        >
                          <Eye size={13} /> Ver
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Visualização em Tabela (Desktop) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Nº Venda</th>
                      <th>Cliente</th>
                      <th>Data</th>
                      <th>Total</th>
                      <th>Pagamento</th>
                      <th>Documento Fiscal</th>
                      <th className="text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vendasFiltradas.lista.map(v => {
                      const nfeRecord = getVendaNFeRecord(v.id);
                      const isCancelada = nfeRecord?.status === 'cancelada' || v.nfe_status === 'cancelada';
                      const isEmitida = !isCancelada && (nfeRecord?.status === 'autorizada' || v.nfe_status === 'autorizada');
                      const isNfce = (nfeRecord?.tipo || v.tipo_documento_fiscal) === 'nfce';
                      const numDoc = nfeRecord?.numero || v.nfe_numero;

                      return (
                        <tr key={v.id}>
                          <td className="font-mono text-xs font-semibold text-primary">{v.numero}</td>
                          <td className="font-medium">{v.cliente_nome}</td>
                          <td className="text-muted-foreground text-sm">
                            {new Date(v.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </td>
                          <td className="font-semibold">{fmt(v.total)}</td>
                          <td>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-muted text-muted-foreground">
                              {v.forma_pagamento}
                            </span>
                          </td>

                          {/* Coluna de Status do Documento Fiscal */}
                          <td>
                            {isCancelada ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-red-500/15 text-red-600">
                                <XCircle size={12} />
                                {isNfce ? 'NFC-e' : 'NF-e'} Nº {numDoc} Cancelada
                              </span>
                            ) : isEmitida ? (
                              <div className="flex items-center gap-1.5">
                                {isNfce ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-emerald-500/15 text-emerald-600">
                                    <Receipt size={12} />
                                    NFC-e Nº {numDoc}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-blue-500/15 text-blue-600">
                                    <FileText size={12} />
                                    NF-e Nº {numDoc}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-slate-500/10 text-muted-foreground">
                                Não emitida
                              </span>
                            )}
                          </td>

                          {/* Botões de Ação */}
                          <td className="text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {(isEmitida || isCancelada) ? (
                                <>
                                  <button
                                    onClick={() => handleAbrirDanfeExistente(v, nfeRecord)}
                                    className={cn(
                                      "px-2.5 py-1 text-xs font-semibold rounded-md text-white transition-colors flex items-center gap-1 shadow-sm",
                                      isCancelada ? "bg-slate-600 hover:bg-slate-500" : isNfce ? "bg-emerald-600 hover:bg-emerald-500" : "bg-blue-600 hover:bg-blue-500"
                                    )}
                                    title={isNfce ? "Visualizar e Imprimir Cupom Fiscal (80mm)" : "Visualizar e Imprimir DANFE A4"}
                                  >
                                    {isNfce ? <Receipt size={13} /> : <Printer size={13} />}
                                    {isNfce ? 'Cupom Fiscal' : 'DANFE'}
                                  </button>
                                  {(nfeRecord?.xml || v.nfe_xml) && (
                                    <button
                                      onClick={() => baixarXmlNFe(nfeRecord?.chaveAcesso || v.nfe_chave || '', nfeRecord?.xml || v.nfe_xml, isNfce ? 'nfce' : 'nfe')}
                                      className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                                      title="Baixar XML oficial"
                                    >
                                      <Download size={14} />
                                    </button>
                                  )}
                                  {isEmitida && (
                                    <button
                                      onClick={() => {
                                        setDocParaCancelar({ venda: v, nfeRecord });
                                        setJustificativaCancelamento('');
                                      }}
                                      className="px-2 py-1 text-xs font-semibold rounded-md border border-red-500/40 text-red-600 hover:bg-red-500/10 transition-colors flex items-center gap-1"
                                      title={`Cancelar ${isNfce ? 'Cupom Fiscal (NFC-e)' : 'Nota Fiscal (NF-e)'} na SEFAZ`}
                                    >
                                      <XCircle size={13} />
                                      Cancelar
                                    </button>
                                  )}
                                  {isCancelada && (
                                    <button
                                      onClick={() => handleAbrirEmissao(v, isNfce ? 'nfce' : 'nfe')}
                                      className="px-2 py-1 text-xs font-semibold rounded-md border hover:bg-muted transition-colors"
                                      title="Emitir novo documento fiscal para esta venda"
                                    >
                                      Reemitir
                                    </button>
                                  )}
                                </>
                              ) : (
                                <div className="flex items-center gap-1">
                                  <button
                                    onClick={() => handleAbrirEmissao(v, 'nfce')}
                                    className="px-2.5 py-1 text-xs font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-500 transition-colors flex items-center gap-1 shadow-sm"
                                    title="Emitir Cupom Fiscal (NFC-e · Mod 65)"
                                  >
                                    <Receipt size={13} />
                                    Cupom (NFC-e)
                                  </button>
                                  <button
                                    onClick={() => handleAbrirEmissao(v, 'nfe')}
                                    className="px-2.5 py-1 text-xs font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-500 transition-colors flex items-center gap-1 shadow-sm"
                                    title="Emitir Nota Fiscal Completa (NF-e · Mod 55)"
                                  >
                                    <FileText size={13} />
                                    NF-e
                                  </button>
                                </div>
                              )}

                              <button
                                onClick={() => handleAbrirEtiquetaTransporte(v, nfeRecord)}
                                className="px-2 py-1 text-xs font-semibold rounded-md border border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 transition-colors flex items-center gap-1"
                                title="Gerar Nota Resumida / Etiqueta de Transporte"
                              >
                                <Truck size={13} />
                                Etiqueta
                              </button>

                              <button
                                onClick={() => setSelectedId(v.id)}
                                className="p-1.5 rounded-md hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                                title="Ver detalhes da venda"
                              >
                                <Eye size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Modal de Confirmação e Emissão Fiscal */}
      {vendaParaEmitir && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
          <div className="relative bg-background rounded-2xl shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto border">
            <div className="flex items-center justify-between px-6 py-4 border-b sticky top-0 bg-background z-10">
              <div className="flex items-center gap-2">
                {tipoDocumentoEmissao === 'nfce' ? (
                  <Receipt className="text-emerald-500" size={20} />
                ) : (
                  <FileText className="text-primary" size={20} />
                )}
                <h2 className="font-bold text-lg">
                  Emitir {tipoDocumentoEmissao === 'nfce' ? 'Cupom Fiscal (NFC-e)' : 'Nota Fiscal (NF-e)'} · Venda {vendaParaEmitir.numero}
                </h2>
              </div>
              <button
                onClick={() => setVendaParaEmitir(null)}
                disabled={emitindo}
                className="p-1.5 rounded-lg hover:bg-muted transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Seletor de Documento Fiscal: NFC-e (65) ou NF-e (55) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setTipoDocumentoEmissao('nfce')}
                  className={cn(
                    'p-3.5 rounded-xl border text-left transition-all',
                    tipoDocumentoEmissao === 'nfce'
                      ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/40'
                      : 'bg-background hover:bg-muted/40',
                  )}
                >
                  <div className="flex items-center gap-2 font-bold text-sm text-foreground">
                    <Receipt size={16} className="text-emerald-600" />
                    Cupom Fiscal (NFC-e · Mod 65)
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Balcão / bobina térmica 80mm com QR Code oficial.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setTipoDocumentoEmissao('nfe')}
                  className={cn(
                    'p-3.5 rounded-xl border text-left transition-all',
                    tipoDocumentoEmissao === 'nfe'
                      ? 'border-blue-500 bg-blue-500/10 ring-1 ring-blue-500/40'
                      : 'bg-background hover:bg-muted/40',
                  )}
                >
                  <div className="flex items-center gap-2 font-bold text-sm text-foreground">
                    <FileText size={16} className="text-blue-600" />
                    Nota Fiscal (NF-e · Mod 55)
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    DANFE A4 completo para empresas, oficinas e despacho.
                  </p>
                </button>
              </div>

              {/* Alerta de Ambiente SEFAZ */}
              <div className={cn(
                "p-3 rounded-xl border text-xs flex items-center justify-between",
                config?.['nfe_ambiente'] === 'producao'
                  ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-400"
                  : "bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-400"
              )}>
                <div className="flex items-center gap-2">
                  <AlertCircle size={16} />
                  <span>
                    Ambiente:{' '}
                    <strong>{config?.['nfe_ambiente'] === 'producao' ? 'Produção SEFAZ Oficial (Nota Real)' : 'Homologação SEFAZ (Ambiente de Testes)'}</strong>
                  </span>
                </div>
                <span className="font-mono text-[11px]">
                  {tipoDocumentoEmissao === 'nfce' ? (
                    `NFC-e Série ${config?.['nfce_serie'] || '1'} · Nº ${config?.['nfce_proximo_numero'] || '1'}`
                  ) : (
                    `NF-e Série ${config?.['nfe_serie'] || '1'} · Nº ${config?.['nfe_proximo_numero'] || '1'}`
                  )}
                </span>
              </div>

              {/* Dados do Destinatário / Consumidor */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {tipoDocumentoEmissao === 'nfce' ? 'Dados do Consumidor (Opcional)' : 'Dados do Destinatário (Cliente)'}
                  </h3>
                  {tipoDocumentoEmissao === 'nfce' && (
                    <button
                      type="button"
                      onClick={() => setDestinatarioForm(f => ({ ...f, nome: 'CONSUMIDOR FINAL', cpfCnpj: '' }))}
                      className="text-[11px] text-primary hover:underline flex items-center gap-1"
                    >
                      <UserCheck size={12} /> Consumidor Não Identificado
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium mb-1">Nome / Razão Social</label>
                    <input
                      type="text"
                      value={destinatarioForm.nome}
                      onChange={e => setDestinatarioForm(f => ({ ...f, nome: e.target.value }))}
                      className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                      placeholder={tipoDocumentoEmissao === 'nfce' ? "CONSUMIDOR FINAL ou Nome" : "Nome do cliente ou empresa"}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">
                      CPF ou CNPJ {tipoDocumentoEmissao === 'nfce' && '(Opcional no cupom)'}
                    </label>
                    <input
                      type="text"
                      value={destinatarioForm.cpfCnpj}
                      onChange={e => setDestinatarioForm(f => ({ ...f, cpfCnpj: e.target.value }))}
                      className="w-full rounded-lg border bg-background px-3 py-2 text-sm font-mono"
                      placeholder="000.000.000-00"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Telefone</label>
                    <input
                      type="text"
                      value={destinatarioForm.telefone}
                      onChange={e => setDestinatarioForm(f => ({ ...f, telefone: e.target.value }))}
                      className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                      placeholder="(00) 00000-0000"
                    />
                  </div>

                  {tipoDocumentoEmissao === 'nfe' && (
                    <>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium mb-1">Endereço de Entrega</label>
                        <input
                          type="text"
                          value={destinatarioForm.endereco}
                          onChange={e => setDestinatarioForm(f => ({ ...f, endereco: e.target.value }))}
                          className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                          placeholder="Rua, número, bairro"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Cidade</label>
                        <input
                          type="text"
                          value={destinatarioForm.cidade}
                          onChange={e => setDestinatarioForm(f => ({ ...f, cidade: e.target.value }))}
                          className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-xs font-medium mb-1">UF</label>
                          <input
                            type="text"
                            maxLength={2}
                            value={destinatarioForm.uf}
                            onChange={e => setDestinatarioForm(f => ({ ...f, uf: e.target.value.toUpperCase() }))}
                            className="w-full rounded-lg border bg-background px-3 py-2 text-sm uppercase text-center"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium mb-1">CEP</label>
                          <CepInput
                            name="dest_cep"
                            value={destinatarioForm.cep}
                            onChange={cep => setDestinatarioForm(f => ({ ...f, cep }))}
                            inputClassName="py-2 text-sm font-mono"
                            onEnderecoEncontrado={end => {
                              const endMontado = [end.logradouro, end.bairro].filter(Boolean).join(' - ');
                              setDestinatarioForm(f => ({
                                ...f,
                                cep: end.cep,
                                endereco: endMontado || f.endereco,
                                bairro: end.bairro || f.bairro,
                                cidade: end.cidade || f.cidade,
                                uf: end.uf || f.uf,
                              }));
                            }}
                          />
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Transporte & Volumes (NF-e Mod 55 / opcional) */}
              {tipoDocumentoEmissao === 'nfe' && (
                <div className="space-y-2.5 border-t pt-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Truck size={14} className="text-primary" /> Transportadora & Volumes (Opcional)
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium mb-1">Transportadora</label>
                      <input
                        type="text"
                        value={transporteForm.transportadora}
                        onChange={e => setTransporteForm(t => ({ ...t, transportadora: e.target.value }))}
                        placeholder="Ex: Correios, Jadlog, Próprio"
                        className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Frete por conta</label>
                      <select
                        value={transporteForm.modalidade}
                        onChange={e => setTransporteForm(t => ({ ...t, modalidade: Number(e.target.value) }))}
                        className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                      >
                        <option value={9}>9 - Sem Ocorrência de Transporte</option>
                        <option value={0}>0 - Emitente (CIF)</option>
                        <option value={1}>1 - Destinatário (FOB)</option>
                        <option value={2}>2 - Terceiros</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block text-xs font-medium mb-1">Volumes (Qtd)</label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={transporteForm.volumes}
                        onChange={e => setTransporteForm(t => ({ ...t, volumes: e.target.value }))}
                        placeholder="Ex: 2"
                        className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Espécie</label>
                      <input
                        type="text"
                        value={transporteForm.especie}
                        onChange={e => setTransporteForm(t => ({ ...t, especie: e.target.value }))}
                        placeholder="CAIXA"
                        className="w-full rounded-lg border bg-background px-3 py-2 text-sm uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Peso Bruto (kg)</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={transporteForm.pesoBruto}
                        onChange={e => setTransporteForm(t => ({ ...t, pesoBruto: e.target.value }))}
                        placeholder="0,000"
                        className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Peso Líq. (kg)</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={transporteForm.pesoLiquido}
                        onChange={e => setTransporteForm(t => ({ ...t, pesoLiquido: e.target.value }))}
                        placeholder="0,000"
                        className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Observações da Nota (Informações Adicionais / infCpl) */}
              <div className="space-y-1.5 border-t pt-4">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Observações da Nota (Opcional)
                  </label>
                  <span className="text-[10px] font-mono text-muted-foreground">
                    {observacaoNota.length}/500
                  </span>
                </div>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={observacaoNota}
                  onChange={e => setObservacaoNota(e.target.value)}
                  placeholder="Ex: Placa ABC-1234, KM 85.000, garantia de 90 dias, pedido nº..."
                  className="w-full rounded-lg border bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
                <p className="text-[10px] text-muted-foreground">
                  Será enviado no campo oficial de Informações Adicionais (&lt;infCpl&gt;) da SEFAZ e impresso no DANFE / Cupom.
                </p>
              </div>

              {/* Itens e Totais */}
              <div className="space-y-2 border-t pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Itens a Transmitir ({itensParaEmitir?.length ?? 0})
                </h3>
                <div className="max-h-36 overflow-y-auto space-y-1.5 border rounded-lg p-2.5 bg-muted/20 text-xs">
                  {(itensParaEmitir ?? []).map((it, idx) => (
                    <div key={it.id || idx} className="flex items-center justify-between py-1 border-b last:border-0">
                      <div>
                        <span className="font-medium">{it.produto_nome}</span>
                        <span className="text-muted-foreground ml-2">({it.quantidade}x {fmt(it.preco_unitario)})</span>
                      </div>
                      <span className="font-semibold">{fmt(it.subtotal)}</span>
                    </div>
                  ))}
                </div>

                <div className="flex justify-between items-center pt-2">
                  <div className="text-xs text-muted-foreground">
                    Frete:{' '}
                    <strong>
                      {Number(vendaParaEmitir.frete_valor) > 0 ? fmt(Number(vendaParaEmitir.frete_valor)) : 'Sem frete'}
                    </strong>
                    {vendaParaEmitir.frete_transportadora ? ` (${vendaParaEmitir.frete_transportadora})` : ''}
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-muted-foreground mr-2">
                      Total {tipoDocumentoEmissao === 'nfce' ? 'da NFC-e' : 'da NF-e'}:
                    </span>
                    <span className="text-lg font-bold text-primary">{fmt(vendaParaEmitir.total)}</span>
                  </div>
                </div>
              </div>

              {/* Botão de Envio */}
              <div className="pt-2 flex justify-end gap-3 border-t">
                <button
                  type="button"
                  onClick={() => setVendaParaEmitir(null)}
                  disabled={emitindo}
                  className="px-4 py-2 text-sm rounded-lg border hover:bg-muted transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmarEmissao}
                  disabled={emitindo}
                  className={cn(
                    "px-5 py-2 text-sm font-semibold rounded-lg text-white transition-colors flex items-center gap-2 shadow-sm disabled:opacity-60",
                    tipoDocumentoEmissao === 'nfce' ? "bg-emerald-600 hover:bg-emerald-500" : "bg-primary hover:bg-primary/90"
                  )}
                >
                  {emitindo ? <Loader2 className="animate-spin" size={16} /> : (tipoDocumentoEmissao === 'nfce' ? <Receipt size={16} /> : <Send size={16} />)}
                  {emitindo
                    ? 'Transmitindo para a SEFAZ…'
                    : tipoDocumentoEmissao === 'nfce'
                      ? 'Autorizar e Imprimir Cupom (NFC-e)'
                      : 'Autorizar e Gerar DANFE (NF-e)'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Cancelamento de NFC-e / NF-e */}
      {docParaCancelar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
          <div className="relative bg-background rounded-2xl shadow-xl w-full max-w-md border overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b bg-red-500/5">
              <div className="flex items-center gap-2">
                <XCircle className="text-red-600" size={20} />
                <h2 className="font-bold text-base">
                  Cancelar {(docParaCancelar.nfeRecord?.tipo || docParaCancelar.venda.tipo_documento_fiscal) === 'nfce' ? 'Cupom Fiscal (NFC-e)' : 'Nota Fiscal (NF-e)'}
                </h2>
              </div>
              <button
                onClick={() => setDocParaCancelar(null)}
                disabled={cancelando}
                className="p-1.5 rounded-lg hover:bg-muted"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="rounded-lg border bg-muted/20 p-3 text-xs space-y-1">
                <p><strong>Venda:</strong> {docParaCancelar.venda.numero} · {docParaCancelar.venda.cliente_nome}</p>
                <p><strong>Documento Nº:</strong> {docParaCancelar.nfeRecord?.numero || docParaCancelar.venda.nfe_numero}</p>
                <p className="font-mono text-[11px] text-muted-foreground break-all">
                  Chave: {docParaCancelar.nfeRecord?.chaveAcesso || docParaCancelar.venda.nfe_chave}
                </p>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Justificativa do Cancelamento (SEFAZ) *
                  </label>
                  <span className={cn(
                    "text-[11px] font-mono",
                    justificativaCancelamento.trim().length >= 15 ? "text-emerald-600" : "text-amber-600"
                  )}>
                    {justificativaCancelamento.trim().length}/15 mín.
                  </span>
                </div>
                <textarea
                  value={justificativaCancelamento}
                  onChange={e => setJustificativaCancelamento(e.target.value)}
                  rows={3}
                  placeholder="Ex: Erro no preenchimento dos dados ou desistência da compra pelo cliente."
                  className="w-full rounded-lg border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30"
                />
              </div>
              <div className="flex gap-2 justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setDocParaCancelar(null)}
                  disabled={cancelando}
                  className="px-4 py-2 rounded-lg border text-sm font-medium hover:bg-muted"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmarCancelamento}
                  disabled={cancelando || justificativaCancelamento.trim().length < 15}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-50"
                >
                  {cancelando && <Loader2 size={14} className="animate-spin" />}
                  Confirmar Cancelamento
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Visualizador de Documentos Fiscais */}
      {danfeAtivo && danfeAtivo.resultado.tipo === 'nfce' && (
        <DanfeNfceModal
          dados={danfeAtivo.dados}
          resultado={danfeAtivo.resultado}
          onClose={() => setDanfeAtivo(null)}
        />
      )}

      {danfeAtivo && danfeAtivo.resultado.tipo === 'nfe' && (
        <DanfeModal
          dados={danfeAtivo.dados}
          resultado={danfeAtivo.resultado}
          onClose={() => setDanfeAtivo(null)}
        />
      )}

      {etiquetaAtiva && (
        <EtiquetaTransporteModal
          dados={etiquetaAtiva}
          onClose={() => setEtiquetaAtiva(null)}
        />
      )}
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import {
  RotateCcw, X, Loader2, CheckCircle2, AlertTriangle, Plus, Trash2, Building2, FileText
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/hooks/use-toast';
import {
  emitirDocumentoFiscal,
  NFeItem,
  NFeResultado,
  NFeVendaData,
} from '@/services/nfeService';
import { parseNFeXML, sanitizarXmlNFe } from '@/lib/nfe-xml-parser';
import CepInput from '@/components/CepInput';

interface DevolucaoNFeModalProps {
  notaOrigem?: any | null;
  config: Record<string, string>;
  onClose: () => void;
  onEmitida: (dados: NFeVendaData, resultado: NFeResultado) => void;
}

interface ItemDevolucaoRow {
  id: string;
  selecionado: boolean;
  codigo: string;
  descricao: string;
  ncm: string;
  cest: string;
  unidade: string;
  cfop: string;
  csosn: string;
  qtdOriginal: number;
  qtdDevolver: number;
  valorUnitario: number;
  icmsAliquota: number;
  ipiDevolvidoUnit: number;
}

interface EmitenteExtraido {
  cnpj: string;
  nome: string;
  ie: string;
  endereco: string;
  bairro: string;
  cidade: string;
  uf: string;
  cep: string;
}

function extrairFornecedorDoXml(xmlRaw?: string): EmitenteExtraido | null {
  if (!xmlRaw || !xmlRaw.includes('<infNFe')) return null;
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(sanitizarXmlNFe(xmlRaw), 'application/xml');
    const emit = doc.getElementsByTagNameNS('*', 'emit')[0];
    if (!emit) return null;
    const get = (tag: string, ctx: Element = emit) =>
      ctx.getElementsByTagNameNS('*', tag)[0]?.textContent?.trim() ?? '';
    const ender = emit.getElementsByTagNameNS('*', 'enderEmit')[0] || emit;
    const xLgr = get('xLgr', ender);
    const nro = get('nro', ender);
    return {
      cnpj: get('CNPJ', emit) || get('CPF', emit),
      nome: get('xNome', emit) || get('xFant', emit),
      ie: get('IE', emit),
      endereco: [xLgr, nro].filter(Boolean).join(', '),
      bairro: get('xBairro', ender) || 'Centro',
      cidade: get('xMun', ender) || '',
      uf: get('UF', ender) || '',
      cep: get('CEP', ender) || '',
    };
  } catch {
    return null;
  }
}

const CFOPS_DEVOLUCAO = [
  { codigo: '5411', label: '5411 - Dev. Compra p/ Comercialização c/ ST (Estadual)' },
  { codigo: '6411', label: '6411 - Dev. Compra p/ Comercialização c/ ST (Interestadual)' },
  { codigo: '5202', label: '5202 - Dev. Compra p/ Comercialização Tributada (Estadual)' },
  { codigo: '6202', label: '6202 - Dev. Compra p/ Comercialização Tributada (Interestadual)' },
];

export default function DevolucaoNFeModal({
  notaOrigem,
  config,
  onClose,
  onEmitida,
}: DevolucaoNFeModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const ufEmpresa = (config['empresa_uf'] || 'MS').toUpperCase();
  const cfopEstadualCfg = (config['nfe_devolucao_cfop_estadual'] || '5411').replace(/\D/g, '') || '5411';
  const cfopInterestadualCfg = (config['nfe_devolucao_cfop_interestadual'] || '6411').replace(/\D/g, '') || '6411';
  const csosnCfg = (config['nfe_devolucao_csosn'] || '900').trim() || '900';

  const parsedOrigem = useMemo(() => {
    if (!notaOrigem?.xml_raw) return null;
    try {
      return parseNFeXML(notaOrigem.xml_raw);
    } catch {
      return null;
    }
  }, [notaOrigem]);

  const fornecedorXml = useMemo(() => extrairFornecedorDoXml(notaOrigem?.xml_raw), [notaOrigem]);
  const ufFornecedorInicial = (fornecedorXml?.uf || ufEmpresa).toUpperCase();
  const cfopInicial = ufFornecedorInicial === ufEmpresa ? cfopEstadualCfg : cfopInterestadualCfg;

  const [chaveReferenciada, setChaveReferenciada] = useState(
    (notaOrigem?.chave_acesso || parsedOrigem?.chaveAcesso || '').replace(/\D/g, '')
  );
  const [fornNome, setFornNome] = useState(
    fornecedorXml?.nome || parsedOrigem?.emitenteNome || notaOrigem?.emitente_nome || ''
  );
  const [fornCnpj, setFornCnpj] = useState(
    fornecedorXml?.cnpj || parsedOrigem?.emitenteCnpj || notaOrigem?.emitente_cnpj || ''
  );
  const [fornIe, setFornIe] = useState(fornecedorXml?.ie || '');
  const [fornEndereco, setFornEndereco] = useState(fornecedorXml?.endereco || 'Rua Comercial');
  const [fornBairro, setFornBairro] = useState(fornecedorXml?.bairro || 'Centro');
  const [fornCidade, setFornCidade] = useState(fornecedorXml?.cidade || config['empresa_cidade'] || 'Campo Grande');
  const [fornUf, setFornUf] = useState(ufFornecedorInicial);
  const [fornCep, setFornCep] = useState(fornecedorXml?.cep || '79000000');

  const [cfopPadraoDev, setCfopPadraoDev] = useState(cfopInicial);
  const [csosnDev, setCsosnDev] = useState(csosnCfg);
  const [naturezaOperacao, setNaturezaOperacao] = useState(
    config['nfe_devolucao_natureza_operacao'] || 'DEVOLUCAO DE COMPRA PARA COMERCIALIZACAO COM ST'
  );
  const [freteModalidade, setFreteModalidade] = useState<number>(0);
  const [freteValor, setFreteValor] = useState<number>(0);
  const [baixarEstoque, setBaixarEstoque] = useState(true);
  const [observacoes, setObservacoes] = useState(() => {
    const base =
      config['nfe_devolucao_obs_padrao'] ||
      'Devolucao de compra referente a NF-e informada na chave referenciada.';
    if (parsedOrigem?.numero) {
      return `Devolucao total/parcial ref. NF-e de compra n ${parsedOrigem.numero} (Serie ${parsedOrigem.serie || '1'}). ${base}`;
    }
    return base;
  });

  const [itens, setItens] = useState<ItemDevolucaoRow[]>(() => {
    if (parsedOrigem?.itens?.length) {
      return parsedOrigem.itens.map((it, idx) => ({
        id: `dev-item-${idx}-${it.cProd}`,
        selecionado: true,
        codigo: it.cProd || `PRD-${idx + 1}`,
        descricao: it.xProd || 'Peca Automotiva',
        ncm: it.ncm || '87089990',
        cest: it.cest || '',
        unidade: it.uCom || 'UN',
        cfop: cfopInicial,
        csosn: csosnCfg,
        qtdOriginal: it.qCom || 1,
        qtdDevolver: it.qCom || 1,
        valorUnitario: it.vUnCom || 0,
        icmsAliquota: it.pICMS || 0,
        ipiDevolvidoUnit: it.qCom > 0 ? Math.round(((it.vIPI || 0) / it.qCom) * 10000) / 10000 : 0,
      }));
    }
    return [
      {
        id: `dev-item-manual-1`,
        selecionado: true,
        codigo: '',
        descricao: '',
        ncm: '87089990',
        cest: '',
        unidade: 'UN',
        cfop: cfopInicial,
        csosn: csosnCfg,
        qtdOriginal: 1,
        qtdDevolver: 1,
        valorUnitario: 0,
        icmsAliquota: 0,
        ipiDevolvidoUnit: 0,
      },
    ];
  });

  const [emitindo, setEmitindo] = useState(false);

  const aplicarCfopEmTodos = (novoCfop: string) => {
    setCfopPadraoDev(novoCfop);
    setItens(prev => prev.map(it => ({ ...it, cfop: novoCfop })));
  };

  const aplicarCsosnEmTodos = (novoCsosn: string) => {
    setCsosnDev(novoCsosn);
    setItens(prev => prev.map(it => ({ ...it, csosn: novoCsosn })));
  };

  const itensSelecionados = useMemo(
    () => itens.filter(it => it.selecionado && it.qtdDevolver > 0 && it.descricao.trim()),
    [itens]
  );

  const totalProdutosDev = useMemo(
    () =>
      Math.round(
        itensSelecionados.reduce((acc, it) => acc + it.qtdDevolver * it.valorUnitario, 0) * 100
      ) / 100,
    [itensSelecionados]
  );

  const totalIpiDevol = useMemo(
    () =>
      Math.round(
        itensSelecionados.reduce((acc, it) => acc + it.qtdDevolver * (it.ipiDevolvidoUnit || 0), 0) * 100
      ) / 100,
    [itensSelecionados]
  );

  const totalNotaDev = Math.round((totalProdutosDev + Number(freteValor || 0) + totalIpiDevol) * 100) / 100;

  const adicionarItemManual = () => {
    setItens(prev => [
      ...prev,
      {
        id: `dev-item-${Date.now()}-${prev.length + 1}`,
        selecionado: true,
        codigo: '',
        descricao: '',
        ncm: '87089990',
        cest: '',
        unidade: 'UN',
        cfop: cfopPadraoDev,
        csosn: csosnDev,
        qtdOriginal: 1,
        qtdDevolver: 1,
        valorUnitario: 0,
        icmsAliquota: 0,
        ipiDevolvidoUnit: 0,
      },
    ]);
  };

  const baixarEstoqueDosItensDevolvidos = async (lista: ItemDevolucaoRow[]) => {
    for (const it of lista) {
      const codLimpo = it.codigo.trim();
      if (!codLimpo) continue;
      const { data: encontrados } = await (supabase as any)
        .from('produtos')
        .select('id, estoque_total')
        .or(`codigo.eq.${codLimpo},codigo_fabrica.eq.${codLimpo}`)
        .limit(1);
      const prod = encontrados?.[0];
      if (!prod) continue;
      const qtdBaixa = Math.max(1, Math.round(it.qtdDevolver));
      const novoEstoque = Math.max(0, Number(prod.estoque_total || 0) - qtdBaixa);
      await (supabase as any)
        .from('produtos')
        .update({ estoque_total: novoEstoque, updated_at: new Date().toISOString() })
        .eq('id', prod.id);
    }
    queryClient.invalidateQueries({ queryKey: ['produtos'] });
    queryClient.invalidateQueries({ queryKey: ['produtos-search'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard-produtos'] });
  };

  const handleEmitirDevolucao = async (e: React.FormEvent) => {
    e.preventDefault();

    const chaveLimpa = chaveReferenciada.replace(/\D/g, '');
    if (chaveLimpa.length !== 44) {
      toast({
        title: 'Chave Referenciada inválida',
        description: 'Informe a chave de 44 dígitos da NF-e de compra original para vincular a devolução (<NFref>).',
        variant: 'destructive',
      });
      return;
    }
    if (!fornNome.trim()) {
      toast({ title: 'Fornecedor obrigatório', description: 'Informe a razão social do fornecedor destinatário.', variant: 'destructive' });
      return;
    }
    if (itensSelecionados.length === 0) {
      toast({ title: 'Nenhum item selecionado', description: 'Marque ao menos um item com descrição e quantidade > 0.', variant: 'destructive' });
      return;
    }

    setEmitindo(true);
    try {
      const numeroNfe = parseInt(config['nfe_proximo_numero'] || '1', 10) || 1;
      const serieNfe = config['nfe_serie'] || '1';
      const ambiente = (config['nfe_ambiente'] || 'producao') as 'homologacao' | 'producao';

      const nfeItens: NFeItem[] = itensSelecionados.map((it, idx) => ({
        id: it.id,
        codigo: it.codigo.trim() || `DEV-${idx + 1}`,
        descricao: it.descricao.trim(),
        ncm: (it.ncm || '87089990').replace(/\D/g, ''),
        cest: it.cest.replace(/\D/g, '') || undefined,
        cfop: (it.cfop || cfopPadraoDev).replace(/\D/g, ''),
        csosn: it.csosn || csosnDev,
        unidade: it.unidade || 'UN',
        quantidade: it.qtdDevolver,
        valorUnitario: it.valorUnitario,
        valorTotal: Math.round(it.qtdDevolver * it.valorUnitario * 100) / 100,
        icmsAliquota: it.icmsAliquota,
        vIPIDevol: it.ipiDevolvidoUnit > 0
          ? Math.round(it.qtdDevolver * it.ipiDevolvidoUnit * 100) / 100
          : undefined,
        pDevol: it.qtdOriginal > 0
          ? Math.min(100, Math.round((it.qtdDevolver / it.qtdOriginal) * 10000) / 100)
          : 100,
      }));

      const docData: NFeVendaData = {
        vendaId: `devolucao-${Date.now()}`,
        vendaNumero: `DEV-NFE-${numeroNfe}`,
        dataEmissao: new Date(),
        naturezaOperacao: naturezaOperacao.trim() || 'DEVOLUCAO DE COMPRA PARA COMERCIALIZACAO COM ST',
        serie: serieNfe,
        numero: numeroNfe,
        modelo: '55',
        tipo: 'nfe',
        finalidade: 4,
        chaveReferenciada: chaveLimpa,
        idDest: fornUf.toUpperCase() !== ufEmpresa || cfopPadraoDev.startsWith('6') ? '2' : '1',
        indFinal: '0',
        indPres: '9',
        tipoRegistro: 'devolucao',
        ambiente,
        formaPagamento: 'Sem Pagamento (Devolução)',
        freteModalidade,
        freteValor: Number(freteValor || 0),
        totalProdutos: totalProdutosDev,
        totalVenda: totalNotaDev,
        informacoesAdicionais: observacoes.trim(),
        emitente: {
          cnpj: config['empresa_cnpj'] || '',
          razaoSocial: config['empresa_nome'] || '',
          nomeFantasia: config['empresa_nome_fantasia'] || config['empresa_nome'] || '',
          ie: config['empresa_ie'] || 'ISENTO',
          endereco: config['empresa_endereco'] || 'Rua Principal',
          numero: config['empresa_numero'] || 'S/N',
          bairro: config['empresa_bairro'] || 'Centro',
          cidade: config['empresa_cidade'] || 'Campo Grande',
          cmun: config['empresa_cmun'] || '5002704',
          uf: ufEmpresa,
          cep: config['empresa_cep'] || '79000000',
          telefone: config['empresa_telefone'] || '',
          email: config['empresa_email'] || '',
          regimeTributario: config['nfe_regime_tributario'] || '1',
        },
        destinatario: {
          nome: fornNome.trim(),
          cpfCnpj: fornCnpj.replace(/\D/g, ''),
          ie: fornIe.trim(),
          indIEDest: fornIe.replace(/\D/g, '') ? '1' : '9',
          endereco: fornEndereco.trim() || 'Endereco Comercial',
          bairro: fornBairro.trim() || 'Centro',
          cidade: fornCidade.trim() || 'Campo Grande',
          uf: (fornUf || ufEmpresa).toUpperCase(),
          cep: fornCep.replace(/\D/g, '') || '79000000',
        },
        itens: nfeItens,
      };

      const resultado = await emitirDocumentoFiscal(docData, config['nfe_focus_token']);

      if (baixarEstoque) {
        try {
          await baixarEstoqueDosItensDevolvidos(itensSelecionados);
        } catch (stockErr) {
          console.warn('Aviso ao baixar estoque na devolução:', stockErr);
        }
      }

      queryClient.invalidateQueries({ queryKey: ['configuracoes'] });
      queryClient.invalidateQueries({ queryKey: ['nfe_importadas'] });

      toast({
        title: 'NF-e de Devolução gerada com sucesso!',
        description: `Nº ${resultado.numero} · CFOP ${cfopPadraoDev} · Chave ${resultado.chaveAcesso.slice(-12)}`,
      });

      onEmitida(docData, resultado);
    } catch (err: any) {
      toast({
        title: 'Erro ao emitir NF-e de Devolução',
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setEmitindo(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto animate-fade-in">
      <div className="bg-card border rounded-2xl shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden my-auto">
        <div className="px-5 py-4 border-b flex items-center justify-between bg-muted/30">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-amber-500/15 text-amber-600 flex items-center justify-center">
              <RotateCcw size={18} />
            </div>
            <div>
              <h2 className="font-bold text-base text-foreground flex items-center gap-2">
                Emitir NF-e de Devolução (CFOP {cfopPadraoDev})
                <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono">
                  Mod 55 · finNFe 4
                </span>
              </h2>
              <p className="text-xs text-muted-foreground">
                Devolução total ou parcial ao fornecedor com vínculo obrigatório da chave original (&lt;NFref&gt;).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleEmitirDevolucao} className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* Parâmetros Fiscais & Chave Referenciada */}
          <div className="rounded-xl border p-4 space-y-3 bg-muted/15">
            <div className="flex items-center gap-2 font-bold text-foreground text-xs uppercase tracking-wider">
              <FileText size={14} className="text-primary" /> Dados Fiscais da Devolução
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="md:col-span-2">
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                  Chave de Acesso da NF-e de Compra Referenciada (44 dígitos) *
                </label>
                <input
                  type="text"
                  value={chaveReferenciada}
                  onChange={e => setChaveReferenciada(e.target.value.replace(/\D/g, '').slice(0, 44))}
                  placeholder="Informe os 44 dígitos da NF-e de entrada original"
                  className="w-full rounded-lg border bg-background px-3 py-2 font-mono text-xs"
                  required
                />
                <span className="text-[10px] text-muted-foreground mt-0.5 block">
                  {chaveReferenciada.length}/44 dígitos
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                  CFOP da Devolução
                </label>
                <select
                  value={cfopPadraoDev}
                  onChange={e => aplicarCfopEmTodos(e.target.value)}
                  className="w-full rounded-lg border bg-background px-3 py-2 text-xs font-mono"
                >
                  {CFOPS_DEVOLUCAO.map(c => (
                    <option key={c.codigo} value={c.codigo}>{c.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                  CSOSN / CST de Devolução
                </label>
                <select
                  value={csosnDev}
                  onChange={e => aplicarCsosnEmTodos(e.target.value)}
                  className="w-full rounded-lg border bg-background px-3 py-2 text-xs font-mono"
                >
                  <option value="900">900 - Simples Nacional (Outros / Devolução)</option>
                  <option value="500">500 - Simples Nacional (ICMS-ST cobrado ant.)</option>
                  <option value="60">60 - Regime Normal (ST cobrada anteriormente)</option>
                  <option value="90">90 - Regime Normal (Outras)</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                  Natureza da Operação
                </label>
                <input
                  type="text"
                  value={naturezaOperacao}
                  onChange={e => setNaturezaOperacao(e.target.value)}
                  className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
                  required
                />
              </div>
            </div>
          </div>

          {/* Fornecedor Destinatário */}
          <div className="rounded-xl border p-4 space-y-3 bg-muted/15">
            <div className="flex items-center gap-2 font-bold text-foreground text-xs uppercase tracking-wider">
              <Building2 size={14} className="text-primary" /> Fornecedor Destinatário (Para quem será devolvido)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                  Razão Social *
                </label>
                <input
                  type="text"
                  value={fornNome}
                  onChange={e => setFornNome(e.target.value)}
                  className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                  CNPJ / CPF
                </label>
                <input
                  type="text"
                  value={fornCnpj}
                  onChange={e => setFornCnpj(e.target.value)}
                  className="w-full rounded-lg border bg-background px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                  Inscrição Estadual (IE)
                </label>
                <input
                  type="text"
                  value={fornIe}
                  onChange={e => setFornIe(e.target.value)}
                  placeholder="Ex: 281234560 ou vazio"
                  className="w-full rounded-lg border bg-background px-3 py-2 text-xs font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                  Endereço
                </label>
                <input
                  type="text"
                  value={fornEndereco}
                  onChange={e => setFornEndereco(e.target.value)}
                  className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                  Cidade / UF
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={fornCidade}
                    onChange={e => setFornCidade(e.target.value)}
                    className="w-full rounded-lg border bg-background px-2.5 py-2 text-xs"
                  />
                  <input
                    type="text"
                    maxLength={2}
                    value={fornUf}
                    onChange={e => {
                      const u = e.target.value.toUpperCase();
                      setFornUf(u);
                      if (u.length === 2) {
                        aplicarCfopEmTodos(u === ufEmpresa ? cfopEstadualCfg : cfopInterestadualCfg);
                      }
                    }}
                    className="w-12 rounded-lg border bg-background px-2 py-2 text-xs font-mono text-center uppercase"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                  CEP
                </label>
                <CepInput
                  name="forn_cep"
                  value={fornCep}
                  onChange={setFornCep}
                  inputClassName="py-2 text-xs font-mono"
                  onEnderecoEncontrado={end => {
                    setFornCep(end.cep);
                    if (end.logradouro) setFornEndereco(end.logradouro);
                    if (end.bairro) setFornBairro(end.bairro);
                    if (end.cidade) setFornCidade(end.cidade);
                    if (end.uf) {
                      const uf = end.uf.toUpperCase();
                      setFornUf(uf);
                      aplicarCfopEmTodos(uf === ufEmpresa ? cfopEstadualCfg : cfopInterestadualCfg);
                    }
                  }}
                />
              </div>
            </div>
          </div>

          {/* Itens para Devolução */}
          <div className="rounded-xl border overflow-hidden">
            <div className="px-4 py-2.5 bg-muted/30 border-b flex items-center justify-between">
              <span className="font-bold uppercase tracking-wider text-[11px]">
                Itens a Devolver ({itensSelecionados.length} selecionado(s))
              </span>
              <button
                type="button"
                onClick={adicionarItemManual}
                className="px-2.5 py-1 rounded-md border border-primary/40 bg-primary/10 text-primary font-semibold hover:bg-primary/20 flex items-center gap-1"
              >
                <Plus size={12} /> Adicionar Item
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="w-8"></th>
                    <th>Código</th>
                    <th>Descrição</th>
                    <th>NCM</th>
                    <th>CFOP</th>
                    <th className="w-24">Qtd Dev.</th>
                    <th className="w-28">Vl. Unit.</th>
                    <th className="w-24">Subtotal</th>
                    <th className="w-8"></th>
                  </tr>
                </thead>
                <tbody>
                  {itens.map((it, idx) => (
                    <tr key={it.id} className={!it.selecionado ? 'opacity-50' : ''}>
                      <td>
                        <input
                          type="checkbox"
                          checked={it.selecionado}
                          onChange={e =>
                            setItens(prev => prev.map((r, i) => (i === idx ? { ...r, selecionado: e.target.checked } : r)))
                          }
                          className="h-4 w-4 accent-primary"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={it.codigo}
                          onChange={e =>
                            setItens(prev => prev.map((r, i) => (i === idx ? { ...r, codigo: e.target.value } : r)))
                          }
                          className="w-24 rounded border bg-background px-2 py-1 font-mono text-xs"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={it.descricao}
                          onChange={e =>
                            setItens(prev => prev.map((r, i) => (i === idx ? { ...r, descricao: e.target.value } : r)))
                          }
                          className="w-full min-w-[180px] rounded border bg-background px-2 py-1 text-xs"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={it.ncm}
                          onChange={e =>
                            setItens(prev => prev.map((r, i) => (i === idx ? { ...r, ncm: e.target.value } : r)))
                          }
                          className="w-20 rounded border bg-background px-2 py-1 font-mono text-xs"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={it.cfop}
                          onChange={e =>
                            setItens(prev => prev.map((r, i) => (i === idx ? { ...r, cfop: e.target.value } : r)))
                          }
                          className="w-16 rounded border bg-background px-2 py-1 font-mono text-xs"
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min={0.01}
                          step="any"
                          value={it.qtdDevolver}
                          onChange={e =>
                            setItens(prev =>
                              prev.map((r, i) => (i === idx ? { ...r, qtdDevolver: Number(e.target.value) || 0 } : r))
                            )
                          }
                          className="w-20 rounded border bg-background px-2 py-1 text-xs"
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={it.valorUnitario}
                          onChange={e =>
                            setItens(prev =>
                              prev.map((r, i) => (i === idx ? { ...r, valorUnitario: Number(e.target.value) || 0 } : r))
                            )
                          }
                          className="w-24 rounded border bg-background px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="font-semibold">
                        {(it.qtdDevolver * it.valorUnitario).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                      </td>
                      <td>
                        {itens.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setItens(prev => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-destructive hover:bg-destructive/10 rounded"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Frete, Observações & Estoque */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-xl border p-4 bg-muted/15">
            <div>
              <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                Modalidade de Frete
              </label>
              <select
                value={freteModalidade}
                onChange={e => setFreteModalidade(Number(e.target.value))}
                className="w-full rounded-lg border bg-background px-2.5 py-2 text-xs"
              >
                <option value={0}>0 - Por conta do Emitente (CIF)</option>
                <option value={1}>1 - Por conta do Destinatário (FOB)</option>
                <option value={9}>9 - Sem Ocorrência de Transporte</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                Valor do Frete (R$)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={freteValor}
                onChange={e => setFreteValor(Number(e.target.value) || 0)}
                className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
              />
            </div>
            <div className="flex items-end pb-1">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={baixarEstoque}
                  onChange={e => setBaixarEstoque(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                <span className="font-semibold text-foreground">Baixar itens devolvidos do estoque</span>
              </label>
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                Informações Complementares (Motivo / NF Referenciada)
              </label>
              <textarea
                rows={2}
                value={observacoes}
                onChange={e => setObservacoes(e.target.value)}
                className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
              <AlertTriangle size={15} className="shrink-0" />
              <span>
                Ambiente: <strong>{(config['nfe_ambiente'] || 'producao').toUpperCase()}</strong> · Total Devolução:{' '}
                <strong>{totalNotaDev.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong>
                {totalIpiDevol > 0 && ` (inclui ${totalIpiDevol.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} de IPI devolvido)`}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                disabled={emitindo}
                className="px-4 py-2 rounded-lg border text-xs font-semibold hover:bg-muted"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={emitindo}
                className="btn-primary px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
              >
                {emitindo ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                {emitindo ? 'Gerando NF-e...' : 'Emitir NF-e de Devolução'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

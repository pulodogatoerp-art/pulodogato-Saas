import React, { useState, useEffect, useRef } from 'react';
import {
  FileText, Building2, Receipt, ShieldCheck, Key, Percent,
  Save, Loader2, CheckCircle2, AlertCircle, MapPin, Landmark,
  DownloadCloud, Globe, Eye, EyeOff, Play
} from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/hooks/use-toast';
import { useAppContext } from '@/components/Layout';
import { cn } from '@/lib/utils';
import CertificadoA1 from '@/components/CertificadoA1';
import DanfeNfceModal from '@/components/DanfeNfceModal';
import DanfeModal from '@/components/DanfeModal';
import CepInput from '@/components/CepInput';
import { emitirDocumentoFiscal, consultarStatusSefazMS, NFeVendaData, NFeResultado } from '@/services/nfeService';

const FISCAL_KEYS = [
  'empresa_nome',
  'empresa_nome_fantasia',
  'empresa_cnpj',
  'empresa_ie',
  'empresa_im',
  'empresa_cnae',
  'empresa_endereco',
  'empresa_numero',
  'empresa_bairro',
  'empresa_cidade',
  'empresa_cmun', // Código IBGE do Município (5002704 = Campo Grande/MS)
  'empresa_uf',
  'empresa_cep',
  'empresa_telefone',
  'empresa_email',
  // Tributação e CRT
  'nfe_ambiente', // 'homologacao' | 'producao'
  'nfe_regime_tributario', // '1' - Simples Nacional, '3' - Regime Normal
  // NFC-e (Modelo 65)
  'nfce_serie',
  'nfce_proximo_numero',
  'nfce_id_csc',
  'nfce_csc',
  'nfce_id_csc_homologacao',
  'nfce_csc_homologacao',
  // NF-e (Modelo 55)
  'nfe_serie',
  'nfe_proximo_numero',
  'nfe_natureza_operacao',
  'nfe_cfop_padrao',
  'nfe_cfop_interestadual',
  // NF-e de Devolução (CFOP 5411 / 6411)
  'nfe_devolucao_cfop_estadual',
  'nfe_devolucao_cfop_interestadual',
  'nfe_devolucao_natureza_operacao',
  'nfe_devolucao_csosn',
  'nfe_devolucao_obs_padrao',
  // API Fiscal e DFe
  'nfe_focus_token',
  // Alíquotas
  'icms_percentual',
  'ipi_percentual',
  'pis_percentual',
  'cofins_percentual',
];

type FiscalTab = 'geral' | 'nfce' | 'nfe' | 'certificado' | 'dfe' | 'tributos';

export default function ConfiguracaoFiscal() {
  const { userRole } = useAppContext();
  const isAdmin = userRole === 'admin';
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [tabAtiva, setTabAtiva] = useState<FiscalTab>('geral');
  const [form, setForm] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const [showToken, setShowToken] = useState(false);
  const [testandoNfce, setTestandoNfce] = useState(false);
  const [testandoNfe, setTestandoNfe] = useState(false);
  const [testandoStatusSefaz, setTestandoStatusSefaz] = useState(false);
  const [statusSefazMsg, setStatusSefazMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [statusNfeMsg, setStatusNfeMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [nfceTesteModal, setNfceTesteModal] = useState<{ dados: NFeVendaData; resultado: NFeResultado } | null>(null);
  const [nfeTesteModal, setNfeTesteModal] = useState<{ dados: NFeVendaData; resultado: NFeResultado } | null>(null);

  const { data: config, isLoading } = useQuery({
    queryKey: ['configuracoes'],
    queryFn: async () => {
      const { data, error } = await supabase.from('configuracoes').select('chave, valor');
      if (error) throw error;
      const map: Record<string, string> = {};
      (data ?? []).forEach((r: any) => { map[r.chave] = r.valor; });
      return map;
    },
  });

  useEffect(() => {
    if (config && !dirtyRef.current) {
      setForm(config);
    }
  }, [config]);

  const update = (key: string, value: string) => {
    setForm(prev => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const rows = FISCAL_KEYS.map(key => ({
        chave: key,
        valor: form[key] ?? '',
        updated_at: new Date().toISOString(),
      }));
      const { error } = await (supabase as any)
        .from('configuracoes')
        .upsert(rows, { onConflict: 'chave' });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['configuracoes'] });
      setDirty(false);
      toast({
        title: 'Configurações Fiscais salvas!',
        description: 'Os parâmetros da SEFAZ, NFC-e e NF-e foram atualizados com sucesso.',
      });
    },
    onError: (err: any) => {
      toast({ title: 'Erro ao salvar configurações fiscais', description: err.message, variant: 'destructive' });
    },
  });

  const renderField = (label: string, key: string, placeholder = '', type = 'text', helper = '') => (
    <div>
      <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
        {label}
      </label>
      <input
        type={type}
        value={form[key] ?? ''}
        onChange={e => update(key, e.target.value)}
        placeholder={placeholder}
        disabled={!isAdmin}
        className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60 transition-all font-mono"
      />
      {helper && <p className="text-[11px] text-muted-foreground mt-1">{helper}</p>}
    </div>
  );

  const ambienteAtual = form['nfe_ambiente'] || 'producao';
  const regimeAtual = form['nfe_regime_tributario'] || '1';

  const handleTestarStatusSefaz = async (modelo: '65' | '55' = '65') => {
    setTestandoStatusSefaz(true);
    setStatusSefazMsg(null);
    try {
      const st = await consultarStatusSefazMS({
        modelo,
        ambiente: ambienteAtual === 'producao' ? 'producao' : 'homologacao',
        uf: form['empresa_uf'] || 'MS',
      });
      const texto = `SEFAZ MS (${ambienteAtual === 'producao' ? 'Produção' : 'Homologação'}) [${st.cStat}]: ${st.xMotivo}${st.tMed ? ` · tMed ${st.tMed}s` : ''}`;
      if (modelo === '55') setStatusNfeMsg({ ok: st.ok, texto });
      else setStatusSefazMsg({ ok: st.ok, texto });
      toast({
        title: st.ok ? 'SEFAZ MS em operação!' : 'SEFAZ MS respondeu com alerta',
        description: texto,
        variant: st.ok ? 'default' : 'destructive',
      });
    } catch (err: any) {
      const texto = err?.message || 'Falha ao consultar status da SEFAZ MS.';
      if (modelo === '55') setStatusNfeMsg({ ok: false, texto });
      else setStatusSefazMsg({ ok: false, texto });
      toast({ title: 'Falha na conexão SEFAZ MS', description: texto, variant: 'destructive' });
    } finally {
      setTestandoStatusSefaz(false);
    }
  };

  const handleTestarNfeHomologacao = async () => {
    const cnpjLimpo = (form['empresa_cnpj'] || '').replace(/\D/g, '');
    if (cnpjLimpo.length !== 14) {
      toast({
        title: 'CNPJ não configurado',
        description: 'Preencha o CNPJ da empresa na aba "Emitente & Endereço" antes de testar a NF-e.',
        variant: 'destructive',
      });
      setTabAtiva('geral');
      return;
    }

    setTestandoNfe(true);
    try {
      const numeroAtual = parseInt(form['nfe_proximo_numero'] || '1', 10) || 1;
      const serieAtual = form['nfe_serie'] || '1';
      const docData: NFeVendaData = {
        vendaId: `teste-nfe-homol-${Date.now()}`,
        vendaNumero: `TESTE-NFE-${numeroAtual}`,
        dataEmissao: new Date(),
        naturezaOperacao: form['nfe_natureza_operacao'] || 'VENDA DE MERCADORIA',
        serie: serieAtual,
        numero: numeroAtual,
        modelo: '55',
        tipo: 'nfe',
        ambiente: 'homologacao',
        formaPagamento: 'PIX',
        freteModalidade: 9,
        freteValor: 0,
        totalProdutos: 45.0,
        totalVenda: 45.0,
        informacoesAdicionais: 'NF-E DE TESTE EMITIDA EM AMBIENTE DE HOMOLOGACAO (SEM VALOR FISCAL).',
        emitente: {
          cnpj: form['empresa_cnpj'],
          razaoSocial: form['empresa_nome'] || 'AUTO PECAS TESTE LTDA',
          nomeFantasia: form['empresa_nome_fantasia'] || form['empresa_nome'] || 'AUTO PECAS TESTE',
          ie: form['empresa_ie'] || 'ISENTO',
          endereco: form['empresa_endereco'] || 'Rua Principal',
          numero: form['empresa_numero'] || 'S/N',
          bairro: form['empresa_bairro'] || 'Centro',
          cidade: form['empresa_cidade'] || 'Campo Grande',
          cmun: form['empresa_cmun'] || '5002704',
          uf: form['empresa_uf'] || 'MS',
          cep: form['empresa_cep'] || '79000000',
          telefone: form['empresa_telefone'] || '',
          email: form['empresa_email'] || '',
          regimeTributario: form['nfe_regime_tributario'] || '1',
        },
        destinatario: {
          nome: 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL',
          cpfCnpj: form['empresa_cnpj'],
          ie: form['empresa_ie'] || '',
          indIEDest: (form['empresa_ie'] || '').replace(/\D/g, '') ? '1' : '9',
          endereco: form['empresa_endereco'] || 'Rua Principal',
          bairro: form['empresa_bairro'] || 'Centro',
          cidade: form['empresa_cidade'] || 'Campo Grande',
          uf: form['empresa_uf'] || 'MS',
          cep: form['empresa_cep'] || '79000000',
        },
        itens: [
          {
            id: 'teste-nfe-item-1',
            codigo: 'TESTE-001',
            descricao: 'FILTRO DE OLEO MOTOR (TESTE HOMOLOGACAO)',
            ncm: '84212300',
            cfop: form['nfe_cfop_padrao'] || '5102',
            unidade: 'UN',
            quantidade: 1,
            valorUnitario: 45.0,
            valorTotal: 45.0,
            icmsAliquota: parseFloat(form['icms_percentual'] || '17') || 17,
            pisAliquota: parseFloat(form['pis_percentual'] || '1.65') || 1.65,
            cofinsAliquota: parseFloat(form['cofins_percentual'] || '7.6') || 7.6,
          },
        ],
      };

      const resultado = await emitirDocumentoFiscal(docData, form['nfe_focus_token']);
      setForm(prev => ({ ...prev, nfe_proximo_numero: String(numeroAtual + 1) }));
      queryClient.invalidateQueries({ queryKey: ['configuracoes'] });
      queryClient.invalidateQueries({ queryKey: ['nfe_importadas'] });
      setNfeTesteModal({ dados: docData, resultado });
      toast({
        title: 'NF-e (Mod 55) autorizada em Homologação!',
        description: `Nº ${resultado.numero} · Prot.: ${resultado.protocoloAutorizacao}`,
      });
    } catch (err: any) {
      toast({
        title: 'Falha no teste de NF-e (Mod 55)',
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setTestandoNfe(false);
    }
  };

  const handleTestarNfceHomologacao = async () => {
    const cnpjLimpo = (form['empresa_cnpj'] || '').replace(/\D/g, '');
    if (cnpjLimpo.length !== 14) {
      toast({
        title: 'CNPJ não configurado',
        description: 'Preencha o CNPJ da empresa na aba "Emitente & Endereço" antes de testar o Cupom Fiscal.',
        variant: 'destructive',
      });
      setTabAtiva('geral');
      return;
    }

    setTestandoNfce(true);
    try {
      const numeroAtual = parseInt(form['nfce_proximo_numero'] || '1', 10) || 1;
      const serieAtual = form['nfce_serie'] || '1';

      const docData: NFeVendaData = {
        vendaId: `teste-homol-${Date.now()}`,
        vendaNumero: `TESTE-NFCE-${numeroAtual}`,
        dataEmissao: new Date(),
        naturezaOperacao: 'VENDA AO CONSUMIDOR (TESTE HOMOLOGACAO)',
        serie: serieAtual,
        numero: numeroAtual,
        modelo: '65',
        tipo: 'nfce',
        ambiente: 'homologacao',
        formaPagamento: 'Dinheiro',
        freteModalidade: 9,
        freteValor: 0,
        totalProdutos: 45.0,
        totalVenda: 45.0,
        informacoesAdicionais: 'CUPOM FISCAL DE TESTE EMITIDO EM AMBIENTE DE HOMOLOGACAO (SEM VALOR FISCAL).',
        cscId: form['nfce_id_csc_homologacao'] || form['nfce_id_csc'] || '000001',
        cscToken: form['nfce_csc_homologacao'] || form['nfce_csc'] || 'ffa0a4ef9c0175f8e08893a1b45c5ef39661',
        emitente: {
          cnpj: form['empresa_cnpj'],
          razaoSocial: form['empresa_nome'] || 'AUTO PECAS TESTE LTDA',
          nomeFantasia: form['empresa_nome_fantasia'] || form['empresa_nome'] || 'AUTO PECAS TESTE',
          ie: form['empresa_ie'] || 'ISENTO',
          endereco: form['empresa_endereco'] || 'Rua Principal',
          numero: form['empresa_numero'] || 'S/N',
          bairro: form['empresa_bairro'] || 'Centro',
          cidade: form['empresa_cidade'] || 'Campo Grande',
          cmun: form['empresa_cmun'] || '5002704',
          uf: form['empresa_uf'] || 'MS',
          cep: form['empresa_cep'] || '79000000',
          telefone: form['empresa_telefone'] || '',
          email: form['empresa_email'] || '',
          regimeTributario: form['nfe_regime_tributario'] || '1',
        },
        destinatario: {
          nome: 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL',
        },
        itens: [
          {
            id: 'teste-item-1',
            codigo: 'TESTE-001',
            descricao: 'FILTRO DE OLEO MOTOR (TESTE HOMOLOGACAO)',
            ncm: '84212300',
            cfop: '5102',
            unidade: 'UN',
            quantidade: 1,
            valorUnitario: 45.0,
            valorTotal: 45.0,
            icmsAliquota: parseFloat(form['icms_percentual'] || '17') || 17,
            pisAliquota: parseFloat(form['pis_percentual'] || '1.65') || 1.65,
            cofinsAliquota: parseFloat(form['cofins_percentual'] || '7.6') || 7.6,
          },
        ],
      };

      const resultado = await emitirDocumentoFiscal(docData, form['nfe_focus_token']);
      setForm(prev => ({ ...prev, nfce_proximo_numero: String(numeroAtual + 1) }));
      queryClient.invalidateQueries({ queryKey: ['configuracoes'] });
      queryClient.invalidateQueries({ queryKey: ['nfe_importadas'] });
      setNfceTesteModal({ dados: docData, resultado });
      toast({
        title: 'Cupom Fiscal (NFC-e) testado em Homologação!',
        description: `Nº ${resultado.numero} · Chave: ${resultado.chaveAcesso.slice(-12)}`,
      });
    } catch (err: any) {
      toast({
        title: 'Falha no teste de Cupom Fiscal',
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setTestandoNfce(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Header com Ações */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Landmark className="text-primary" size={24} />
            <h1 className="text-2xl font-bold text-foreground">Configuração Fiscal (SEFAZ)</h1>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Gestão do Certificado Digital A1, parâmetros da NFC-e (Mod 65), NF-e (Mod 55) e download de notas emitidas contra o CNPJ.
          </p>
        </div>

        {isAdmin && (
          <button
            onClick={() => saveMutation.mutate()}
            disabled={!dirty || saveMutation.isPending}
            className={cn(
              "btn-primary flex items-center gap-2 px-5 py-2.5 shadow-sm text-sm font-semibold rounded-lg transition-all",
              dirty ? "animate-pulse" : "opacity-70 cursor-not-allowed"
            )}
          >
            {saveMutation.isPending ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            {saveMutation.isPending ? 'Salvando…' : dirty ? 'Salvar Alterações Fiscais' : 'Configurações Salvas'}
          </button>
        )}
      </div>

      {/* Cards de Status Rápido */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <p className="text-xs text-muted-foreground font-semibold uppercase">Ambiente SEFAZ</p>
          <div className="flex items-center gap-2 mt-1">
            <span className={cn(
              "h-2.5 w-2.5 rounded-full",
              ambienteAtual === 'producao' ? "bg-emerald-500" : "bg-amber-500"
            )} />
            <span className="font-bold text-sm">
              {ambienteAtual === 'producao' ? 'Produção (Oficial)' : 'Homologação (Testes)'}
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {ambienteAtual === 'producao' ? 'Notas com valor fiscal' : 'SEFAZ de testes sem validade'}
          </p>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <p className="text-xs text-muted-foreground font-semibold uppercase">Regime Tributário</p>
          <p className="font-bold text-sm mt-1">
            {regimeAtual === '1' ? '1 - Simples Nacional' : regimeAtual === '2' ? '2 - Sublimite Simples' : regimeAtual === '4' ? '4 - MEI (Simples Nacional)' : '3 - Regime Normal'}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {regimeAtual === '4' ? 'Microempreendedor Individual' : regimeAtual === '1' ? 'ME / EPP optante' : 'Regime de Apuração'}
          </p>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <p className="text-xs text-muted-foreground font-semibold uppercase">Próxima NFC-e (Balcão)</p>
          <p className="font-bold text-sm mt-1 text-emerald-600 font-mono">
            Série {form['nfce_serie'] || '1'} · Nº {form['nfce_proximo_numero'] || '1'}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Modelo 65 · Cupom</p>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <p className="text-xs text-muted-foreground font-semibold uppercase">Próxima NF-e (A4)</p>
          <p className="font-bold text-sm mt-1 text-blue-600 font-mono">
            Série {form['nfe_serie'] || '1'} · Nº {form['nfe_proximo_numero'] || '1'}
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">Modelo 55 · Danfe</p>
        </div>
      </div>

      {/* Navegação por Abas */}
      <div className="flex border-b border-border overflow-x-auto gap-2">
        {[
          { id: 'geral', label: 'Emitente & Endereço', icon: Building2 },
          { id: 'certificado', label: 'Certificado Digital A1', icon: ShieldCheck },
          { id: 'nfce', label: 'Cupom Fiscal (NFC-e)', icon: Receipt },
          { id: 'nfe', label: 'Nota Fiscal (NF-e)', icon: FileText },
          { id: 'dfe', label: 'SEFAZ & Baixa contra CNPJ', icon: DownloadCloud },
          { id: 'tributos', label: 'Alíquotas de Impostos', icon: Percent },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTabAtiva(id as FiscalTab)}
            className={cn(
              "flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap transition-colors",
              tabAtiva === id
                ? "border-primary text-primary bg-primary/5 rounded-t-lg"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : (
        <div className="space-y-6">

          {/* ABA 1: Emitente & Endereço Fiscal */}
          {tabAtiva === 'geral' && (
            <div className="space-y-6 animate-fade-in">
              <div className="rounded-xl border bg-card p-5 space-y-4 shadow-sm">
                <div className="flex items-center gap-2 border-b pb-3">
                  <Building2 size={18} className="text-primary" />
                  <h2 className="font-semibold text-sm">Dados Oficiais da Empresa (Emitente)</h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    {renderField("Razão Social", "empresa_nome", "Razão Social conforme Cartão CNPJ")}
                  </div>
                  <div>
                    {renderField("Nome Fantasia", "empresa_nome_fantasia", "Nome Fantasia da Loja")}
                  </div>
                  <div>
                    {renderField("CNPJ da Empresa", "empresa_cnpj", "00.000.000/0000-00", "text", "Apenas números ou formatado")}
                  </div>
                  <div>
                    {renderField("Inscrição Estadual (IE)", "empresa_ie", "ISENTO ou número da IE")}
                  </div>
                  <div>
                    {renderField("Inscrição Municipal (IM)", "empresa_im", "Opcional")}
                  </div>
                  <div>
                    {renderField("CNAE Principal", "empresa_cnae", "4530-7/03 - Comércio de autopeças")}
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                      Regime Tributário (CRT)
                    </label>
                    <select
                      value={form['nfe_regime_tributario'] || '1'}
                      onChange={e => update('nfe_regime_tributario', e.target.value)}
                      disabled={!isAdmin}
                      className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    >
                      <option value="1">1 - Simples Nacional (Microempresa ou EPP)</option>
                      <option value="2">2 - Simples Nacional - Excesso de Sublimite de Receita</option>
                      <option value="4">4 - Simples Nacional - Microempreendedor Individual (MEI)</option>
                      <option value="3">3 - Regime Normal (Lucro Presumido ou Lucro Real)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Endereço Fiscal para SEFAZ */}
              <div className="rounded-xl border bg-card p-5 space-y-4 shadow-sm">
                <div className="flex items-center gap-2 border-b pb-3">
                  <MapPin size={18} className="text-primary" />
                  <h2 className="font-semibold text-sm">Endereço Fiscal (Validação SEFAZ)</h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="sm:col-span-3">
                    {renderField("Logradouro", "empresa_endereco", "Ex: Av. Coronel Antonino")}
                  </div>
                  <div>
                    {renderField("Número", "empresa_numero", "Ex: 1234")}
                  </div>
                  <div>
                    {renderField("Bairro", "empresa_bairro", "Centro")}
                  </div>
                  <div>
                    {renderField("Cidade / Município", "empresa_cidade", "Campo Grande")}
                  </div>
                  <div>
                    {renderField("UF", "empresa_uf", "MS")}
                  </div>
                  <div>
                    {renderField("Código IBGE do Município (cMun)", "empresa_cmun", "5002704", "text", "Campo Grande/MS: 5002704")}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                      CEP (Busca Automática)
                    </label>
                    <CepInput
                      name="empresa_cep"
                      value={form['empresa_cep'] ?? ''}
                      onChange={cep => update('empresa_cep', cep)}
                      disabled={!isAdmin}
                      onEnderecoEncontrado={end => {
                        setForm(prev => ({
                          ...prev,
                          empresa_cep: end.cep,
                          empresa_endereco: end.logradouro || prev['empresa_endereco'] || '',
                          empresa_bairro: end.bairro || prev['empresa_bairro'] || '',
                          empresa_cidade: end.cidade || prev['empresa_cidade'] || '',
                          empresa_uf: end.uf || prev['empresa_uf'] || '',
                          empresa_cmun: end.ibge || prev['empresa_cmun'] || '',
                        }));
                        setDirty(true);
                      }}
                    />
                  </div>
                  <div>
                    {renderField("Telefone da Loja", "empresa_telefone", "(67) 3333-0000")}
                  </div>
                  <div className="sm:col-span-2">
                    {renderField("E-mail para XMLs", "empresa_email", "fiscal@autopecasmgn.com.br")}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ABA 2: Certificado Digital A1 */}
          {tabAtiva === 'certificado' && (
            <div className="space-y-4 animate-fade-in">
              <div className="rounded-xl border bg-card p-5 space-y-4 shadow-sm">
                <div className="flex items-center justify-between border-b pb-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck size={20} className="text-emerald-500" />
                    <div>
                      <h2 className="font-semibold text-sm">Certificado Digital ICP-Brasil A1 (.pfx / .p12)</h2>
                      <p className="text-xs text-muted-foreground">Necessário para assinar XMLs, emitir NFC-e / NF-e e consultar notas contra o CNPJ</p>
                    </div>
                  </div>
                </div>

                <CertificadoA1 />
              </div>
            </div>
          )}

          {/* ABA 3: Cupom Fiscal (NFC-e - Mod 65) */}
          {tabAtiva === 'nfce' && (
            <div className="rounded-xl border bg-card p-5 space-y-5 shadow-sm animate-fade-in">
              <div className="flex items-center justify-between border-b pb-3">
                <div className="flex items-center gap-2">
                  <Receipt size={20} className="text-emerald-600" />
                  <div>
                    <h2 className="font-semibold text-sm">NFC-e · Nota Fiscal de Consumidor Eletrônica (Modelo 65)</h2>
                    <p className="text-xs text-muted-foreground">Documento emitido no balcão e impresso em bobina térmica de 80mm com QR Code</p>
                  </div>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 rounded bg-emerald-500/10 text-emerald-600">
                  Bobina 80mm
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {renderField("Série da NFC-e", "nfce_serie", "1", "text", "Geralmente série 1")}
                {renderField("Próximo Número NFC-e", "nfce_proximo_numero", "1", "number", "Sequencial da próxima emissão")}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                    CSC de Homologação (Testes SEFAZ)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      {renderField("ID CSC (Homol.)", "nfce_id_csc_homologacao", "000001", "text", "Ex: 000001")}
                    </div>
                    <div className="sm:col-span-2">
                      {renderField("Código CSC (Homologação)", "nfce_csc_homologacao", "ffa0a4ef9c0175f8e08893a1b45c5ef39661", "text", "Token de homologação SEFAZ")}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    CSC de Produção (Oficial)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      {renderField("ID CSC (Prod.)", "nfce_id_csc", "000001", "text", "Ex: 000001")}
                    </div>
                    <div className="sm:col-span-2">
                      {renderField("Código CSC (Produção)", "nfce_csc", "Código alfanumérico do CSC", "password", "Segurança do QR Code")}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 text-xs space-y-1.5 text-muted-foreground">
                <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                  ℹ️ O que é o Código CSC da SEFAZ?
                </p>
                <p>
                  O <strong>CSC (Código de Segurança do Contribuinte)</strong> e o <strong>ID do Token</strong> são gerados no portal da SEFAZ do seu Estado. Eles são obrigatórios para validar o QR Code impresso no cupom fiscal para que o consumidor possa consultar a nota no smartphone.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t">
                <div className="text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">Teste real na SEFAZ MS (Homologação):</span> Verifica conexão mTLS ao vivo e emite NFC-e de teste (Modelo 65) transmitida direto para a SEFAZ MS.
                  {statusSefazMsg && (
                    <p className={cn('mt-1 font-semibold', statusSefazMsg.ok ? 'text-emerald-600' : 'text-destructive')}>
                      {statusSefazMsg.texto}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleTestarStatusSefaz('65')}
                    disabled={testandoStatusSefaz}
                    className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg border border-emerald-600/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 text-xs font-semibold transition-all disabled:opacity-50"
                  >
                    {testandoStatusSefaz ? <Loader2 size={14} className="animate-spin" /> : <Globe size={14} />}
                    {testandoStatusSefaz ? 'Consultando...' : 'Testar Conexão SEFAZ MS'}
                  </button>
                  <button
                    type="button"
                    onClick={handleTestarNfceHomologacao}
                    disabled={testandoNfce}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition-all disabled:opacity-50"
                  >
                    {testandoNfce ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                    {testandoNfce ? 'Transmitindo...' : 'Testar Cupom Fiscal (Homologação)'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ABA 4: Nota Fiscal Eletrônica (NF-e - Mod 55) */}
          {tabAtiva === 'nfe' && (
            <div className="rounded-xl border bg-card p-5 space-y-5 shadow-sm animate-fade-in">
              <div className="flex items-center justify-between border-b pb-3">
                <div className="flex items-center gap-2">
                  <FileText size={20} className="text-primary" />
                  <div>
                    <h2 className="font-semibold text-sm">NF-e · Nota Fiscal Eletrônica (Modelo 55)</h2>
                    <p className="text-xs text-muted-foreground">Documento fiscal completo impresso em folha A4 com dados de transportadora e destinatário</p>
                  </div>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 rounded bg-primary/10 text-primary">
                  Formato A4
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {renderField("Série da NF-e", "nfe_serie", "1", "text", "Série padrão")}
                {renderField("Próximo Número NF-e", "nfe_proximo_numero", "1", "number", "Sequencial da próxima NF-e")}
                {renderField("CFOP Estadual Padrão", "nfe_cfop_padrao", "5102", "text", "5102 = Venda dentro do Estado")}
                {renderField("CFOP Interestadual Padrão", "nfe_cfop_interestadual", "6102", "text", "6102 = Venda para fora do Estado")}
              </div>

              <div>
                {renderField("Natureza da Operação Padrão", "nfe_natureza_operacao", "Venda de mercadoria adquirida de terceiros")}
              </div>

              {/* Devolução de Compra (CFOP 5411 / 6411) */}
              <div className="pt-4 border-t space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-sm text-foreground">
                      NF-e de Devolução de Compra (Fornecedor · CFOP 5411 / 6411)
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Parâmetros padrão aplicados automaticamente ao emitir NF-e de devolução (finNFe = 4) a partir das notas importadas.
                    </p>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono">
                    finNFe = 4 · tPag = 90
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {renderField("CFOP Devolução Estadual", "nfe_devolucao_cfop_estadual", "5411", "text", "5411 = Devolução compra c/ ST (mesma UF)")}
                  {renderField("CFOP Devolução Interestadual", "nfe_devolucao_cfop_interestadual", "6411", "text", "6411 = Devolução compra c/ ST (outra UF)")}
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                      CSOSN / CST Padrão para Devolução
                    </label>
                    <select
                      value={form['nfe_devolucao_csosn'] || '900'}
                      onChange={e => update('nfe_devolucao_csosn', e.target.value)}
                      disabled={!isAdmin}
                      className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60 font-mono"
                    >
                      <option value="900">900 - Simples Nacional: Outros / Devolução (Recomendado)</option>
                      <option value="500">500 - Simples Nacional: ICMS cobrado anteriormente por ST</option>
                      <option value="60">60 - Regime Normal: ICMS cobrado anteriormente por ST</option>
                      <option value="90">90 - Regime Normal: Outras</option>
                    </select>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Utilizado no XML da NF-e de devolução para destacar corretamente ICMS-ST/IPI.
                    </p>
                  </div>
                </div>

                {renderField(
                  "Natureza da Operação de Devolução",
                  "nfe_devolucao_natureza_operacao",
                  "DEVOLUCAO DE COMPRA PARA COMERCIALIZACAO COM ST"
                )}

                {renderField(
                  "Observações Padrão (Informações Complementares)",
                  "nfe_devolucao_obs_padrao",
                  "Devolucao de compra referente a NF-e informada na chave referenciada."
                )}

                <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3.5 text-xs text-muted-foreground space-y-1">
                  <p className="font-semibold text-amber-700 dark:text-amber-300">
                    Regras SEFAZ aplicadas automaticamente na devolução CFOP 5411:
                  </p>
                  <p>
                    Finalidade <strong>4 (Devolução de mercadoria)</strong>, exigência obrigatória da <strong>Chave de Acesso referenciada (&lt;NFref&gt;)</strong> da NF-e de compra, indicador <strong>indPres = 9</strong> e pagamento <strong>tPag = 90 (Sem Pagamento)</strong>. Para emitir, acesse <strong>Histórico NF-e → Devolver</strong>.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t">
                  <div className="text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">Teste real de NF-e (Mod 55) na SEFAZ MS:</span> Valida conexão mTLS e transmite uma NF-e Modelo 55 em Homologação para conferir autorização e DANFE A4.
                    {statusNfeMsg && (
                      <p className={cn('mt-1 font-semibold', statusNfeMsg.ok ? 'text-emerald-600' : 'text-destructive')}>
                        {statusNfeMsg.texto}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleTestarStatusSefaz('55')}
                      disabled={testandoStatusSefaz}
                      className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg border border-primary/40 text-primary hover:bg-primary/10 text-xs font-semibold transition-all disabled:opacity-50"
                    >
                      {testandoStatusSefaz ? <Loader2 size={14} className="animate-spin" /> : <Globe size={14} />}
                      {testandoStatusSefaz ? 'Consultando...' : 'Testar Conexão NF-e MS'}
                    </button>
                    <button
                      type="button"
                      onClick={handleTestarNfeHomologacao}
                      disabled={testandoNfe}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-semibold shadow-sm transition-all disabled:opacity-50"
                    >
                      {testandoNfe ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                      {testandoNfe ? 'Transmitindo...' : 'Testar NF-e (Homologação)'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ABA 5: SEFAZ & Baixa contra CNPJ */}
          {tabAtiva === 'dfe' && (
            <div className="rounded-xl border bg-card p-5 space-y-5 shadow-sm animate-fade-in">
              <div className="flex items-center justify-between border-b pb-3">
                <div className="flex items-center gap-2">
                  <DownloadCloud size={20} className="text-primary" />
                  <div>
                    <h2 className="font-semibold text-sm">Integração SEFAZ & Baixa de Notas Emitidas Contra o CNPJ</h2>
                    <p className="text-xs text-muted-foreground">Ambiente de comunicação e API para download automático de NF-e por chave de acesso</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                    Ambiente SEFAZ
                  </label>
                  <select
                    value={form['nfe_ambiente'] || 'producao'}
                    onChange={e => update('nfe_ambiente', e.target.value)}
                    disabled={!isAdmin}
                    className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  >
                    <option value="homologacao">Homologação (Ambiente de Testes da SEFAZ)</option>
                    <option value="producao">Produção (Ambiente Oficial da SEFAZ - Notas Reais)</option>
                  </select>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Em Produção, todas as transmissões e consultas são registradas oficialmente na Receita Estadual.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                    Token da API Fiscal (Focus NFe - Opcional)
                  </label>
                  <div className="relative">
                    <input
                      type={showToken ? 'text' : 'password'}
                      value={form['nfe_focus_token'] ?? ''}
                      onChange={e => update('nfe_focus_token', e.target.value)}
                      placeholder="Token para download e transmissão instantânea"
                      className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground pr-10 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowToken(v => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showToken ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Utilizado para consultar e baixar o XML completo das notas emitidas por fornecedores direto da SEFAZ.
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl border bg-muted/20 space-y-2">
                <h3 className="font-semibold text-xs uppercase tracking-wider text-foreground flex items-center gap-1.5">
                  <CheckCircle2 size={15} className="text-emerald-500" />
                  Como funciona a Baixa de Notas por Chave de Acesso:
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Ao informar a Chave de 44 dígitos na tela <strong>Importar NF-e</strong>, o sistema consulta a SEFAZ, valida o dígito verificador, recupera o XML com todos os produtos, quantidades, NCM e impostos de entrada, e atualiza o seu estoque automaticamente criando o lote correspondente.
                </p>
              </div>
            </div>
          )}

          {/* ABA 6: Alíquotas Padrão */}
          {tabAtiva === 'tributos' && (
            <div className="rounded-xl border bg-card p-5 space-y-5 shadow-sm animate-fade-in">
              <div className="flex items-center gap-2 border-b pb-3">
                <Percent size={18} className="text-primary" />
                <h2 className="font-semibold text-sm">Alíquotas Padrão de Tributos (%)</h2>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {renderField("ICMS Padrão (%)", "icms_percentual", "17", "number")}
                {renderField("PIS Padrão (%)", "pis_percentual", "1.65", "number")}
                {renderField("COFINS Padrão (%)", "cofins_percentual", "7.60", "number")}
                {renderField("IPI Padrão (%)", "ipi_percentual", "0.00", "number")}
              </div>
            </div>
          )}

        </div>
      )}

      {nfceTesteModal && (
        <DanfeNfceModal
          dados={nfceTesteModal.dados}
          resultado={nfceTesteModal.resultado}
          onClose={() => setNfceTesteModal(null)}
        />
      )}

      {nfeTesteModal && (
        <DanfeModal
          dados={nfeTesteModal.dados}
          resultado={nfeTesteModal.resultado}
          onClose={() => setNfeTesteModal(null)}
        />
      )}
    </div>
  );
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot, Send, Sparkles, Upload, FileText, Trash2, Search, Settings2,
  Loader2, Car, Bike, Truck, Tractor, Globe, Database, BookOpen,
  CheckCircle2, AlertTriangle, Eye, EyeOff, Save, RefreshCw, Plus, ExternalLink,
  Copy, Trash
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAppContext } from '@/components/Layout';
import { toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  DEFAULT_CONFIG_ESPECIALISTA,
  GEMINI_MODELS,
  NVIDIA_MODELS,
  carregarConfigEspecialista,
  carregarRepositorioDocs,
  consultarEspecialistaIA,
  extrairTextoArquivo,
  salvarConfigEspecialista,
  salvarRepositorioDocs,
  testarPontePython,
  type ConfiguracaoEspecialistaIA,
  type DocumentoRepositorio,
  type MensagemEspecialista,
  type ModoAuxiliarIA,
  type SegmentoPeca,
} from '@/services/especialistaPecasService';

function labelProvedorIA(provedor?: string, modelo?: string, modoExecucao?: string): string {
  if (provedor === 'gemini+nvidia') return 'Gemini Admin + NVIDIA Auxiliar';
  if (provedor === 'gemini') {
    return modoExecucao === 'economico'
      ? 'Gemini Administrador (Econômico)'
      : 'Gemini Administrador';
  }
  if (provedor === 'nvidia') return 'NVIDIA Auxiliar (Fallback)';
  return modelo || 'sistema';
}

const SEGMENTOS: Array<{ id: SegmentoPeca; label: string; icon: React.ComponentType<any> }> = [
  { id: 'Todos', label: 'Todos', icon: Sparkles },
  { id: 'Carro', label: 'Carros', icon: Car },
  { id: 'Moto', label: 'Motos', icon: Bike },
  { id: 'Pesado', label: 'Caminhões', icon: Truck },
  { id: 'Agrícola', label: 'Agrícola', icon: Tractor },
];

const SUGESTOES_RAPIDAS: Record<SegmentoPeca, string[]> = {
  Todos: [
    'Filtro de óleo compatível com Onix 1.0 Turbo 2022 e equivalente Tecfil/Mann',
    'Qual óleo e corrente com retentor usa a Honda CB 300F Twister?',
    'Filtro separador de água linha Mercedes Atego Euro 5',
    'Filtro hidráulico e óleo transmissão do trator John Deere 6110J',
  ],
  Carro: [
    'Pastilha dianteira Volkswagen Gol G6 1.6 2014 com ABS — códigos equivalentes e NCM',
    'Kit correia dentada Fiat Strada 1.4 Fire 2018 — o que conferir antes de vender?',
  ],
  Moto: [
    'Relação completa (pinhão, coroa e corrente) Honda CG 160 Titan 2022 — passo e dentes',
    'Qual norma JASO de óleo para Yamaha Fazer 250 e filtro de óleo equivalente?',
  ],
  Pesado: [
    'Cartucho secador de ar APU compatível com Scania / Volvo Euro 5 — equivalência Wabco/Knorr',
    'Lona de freio traseira carreta Randon 3 eixos e medidas standard/1X/2X',
  ],
  Agrícola: [
    'Par de filtros de ar primário e secundário Massey Ferguson 4275 + filtro diesel',
    'Cruzeta cardan TDP 540 rpm e rolamento de mancal agrícola 204KRR2 — conferências',
  ],
};

type AbaEspecialista = 'chat' | 'repositorio' | 'config';

export default function EspecialistaPecas() {
  const { userRole } = useAppContext();
  const isAdmin = userRole === 'admin';
  const queryClient = useQueryClient();
  const chatEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [aba, setAba] = useState<AbaEspecialista>('chat');
  const [segmento, setSegmento] = useState<SegmentoPeca>('Todos');
  const [pergunta, setPergunta] = useState('');
  const [consultando, setConsultando] = useState(false);
  const [mensagens, setMensagens] = useState<MensagemEspecialista[]>([
    {
      id: 'welcome',
      role: 'assistant',
      segmento: 'Todos',
      modelo: 'especialista-senior',
      provedor: 'sistema',
      content:
        'Olá! Sou o **Especialista Sênior em Autopeças** (Carros, Motos, Caminhões e Equipamentos Agrícolas).\n\n' +
        'Digite o veículo/máquina, código OEM/paralelo ou sintoma que eu verifico **primeiro no estoque do PULO DO GATO**, consulto seus **catálogos PDF salvos** e pesquiso em tempo real no **Google Search** por aplicação, códigos equivalentes de outras marcas, NCM e dicas de venda.',
      created_at: new Date().toISOString(),
    },
  ]);

  // Queries
  const { data: configSalva = DEFAULT_CONFIG_ESPECIALISTA } = useQuery({
    queryKey: ['especialista-config'],
    queryFn: carregarConfigEspecialista,
  });

  const { data: docsRepo = [], isLoading: loadingDocs } = useQuery({
    queryKey: ['especialista-repositorio'],
    queryFn: carregarRepositorioDocs,
  });

  const [cfgForm, setCfgForm] = useState<ConfiguracaoEspecialistaIA>(DEFAULT_CONFIG_ESPECIALISTA);
  const [showKey, setShowKey] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState<{
    online: boolean;
    pypdf?: boolean;
    nvidiaConfigured?: boolean;
    geminiConfigured?: boolean;
    provider?: string;
  } | null>(null);
  const [testandoBridge, setTestandoBridge] = useState(false);

  useEffect(() => {
    setCfgForm(configSalva);
  }, [configSalva]);

  useEffect(() => {
    void testarPontePython(configSalva.python_server_url).then(setBridgeStatus);
  }, [configSalva.python_server_url]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [mensagens, consultando]);

  // Repositório form state
  const [buscaRepo, setBuscaRepo] = useState('');
  const [filtroSegRepo, setFiltroSegRepo] = useState<SegmentoPeca>('Todos');
  const [showManualDoc, setShowManualDoc] = useState(false);
  const [processandoArquivo, setProcessandoArquivo] = useState(false);
  const [docPreview, setDocPreview] = useState<DocumentoRepositorio | null>(null);
  const [novoDoc, setNovoDoc] = useState({
    titulo: '',
    fabricante: '',
    segmento: 'Carro' as SegmentoPeca,
    tags: '',
    conteudo_texto: '',
  });

  const salvarCfgMutation = useMutation({
    mutationFn: salvarConfigEspecialista,
    onSuccess: (saved) => {
      queryClient.setQueryData(['especialista-config'], saved);
      queryClient.invalidateQueries({ queryKey: ['especialista-config'] });
      toast({
        title: 'Configurações do Especialista salvas!',
        description: `Modo ativo: ${saved.provedor === 'gemini' ? 'Gemini Administrador + NVIDIA Auxiliar' : 'NVIDIA NIM Principal'}`,
      });
    },
    onError: (err: any) => {
      toast({ title: 'Erro ao salvar configurações', description: err.message, variant: 'destructive' });
    },
  });

  const salvarDocsMutation = useMutation({
    mutationFn: salvarRepositorioDocs,
    onSuccess: (saved) => {
      queryClient.setQueryData(['especialista-repositorio'], saved);
      queryClient.invalidateQueries({ queryKey: ['especialista-repositorio'] });
    },
    onError: (err: any) => {
      toast({ title: 'Erro ao salvar repositório', description: err.message, variant: 'destructive' });
    },
  });

  const handleEnviarPergunta = async (textoOverride?: string) => {
    const q = (textoOverride ?? pergunta).trim();
    if (!q || consultando) return;

    const userMsg: MensagemEspecialista = {
      id: `usr-${Date.now()}`,
      role: 'user',
      content: q,
      segmento,
      created_at: new Date().toISOString(),
    };

    const historicoAtual = [...mensagens.filter((m) => m.id !== 'welcome'), userMsg].map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMensagens((prev) => [...prev, userMsg]);
    if (!textoOverride) setPergunta('');
    setConsultando(true);

    try {
      const resposta = await consultarEspecialistaIA({
        pergunta: q,
        segmento,
        historico: historicoAtual,
        config: cfgForm,
        docsRepositorio: docsRepo,
      });
      setMensagens((prev) => [...prev, resposta]);
    } finally {
      setConsultando(false);
    }
  };

  const handleUploadCatalogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setProcessandoArquivo(true);
    try {
      const ext = await extrairTextoArquivo(file, cfgForm.python_server_url);
      if (!ext.texto.trim()) {
        toast({
          title: 'PDF sem texto selecionável (escaneado)',
          description: 'Suba a ponte Python com pypdf ou cole a tabela/texto manualmente abaixo para garantir busca perfeita.',
          variant: 'destructive',
        });
      }

      const item: DocumentoRepositorio = {
        id: crypto.randomUUID ? crypto.randomUUID() : `doc-${Date.now()}`,
        titulo: file.name.replace(/\.[^.]+$/, ''),
        fabricante: novoDoc.fabricante.trim() || 'Catálogo Técnico',
        segmento: novoDoc.segmento,
        tipo_arquivo: file.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'texto',
        nome_arquivo: file.name,
        tags: novoDoc.tags.trim(),
        conteudo_texto: ext.texto || `Arquivo ${file.name} sem texto extraído automaticamente.`,
        tamanho_bytes: file.size,
        paginas: ext.paginas,
        created_at: new Date().toISOString(),
      };

      await salvarDocsMutation.mutateAsync([item, ...docsRepo]);
      toast({
        title: 'Catálogo adicionado ao repositório!',
        description: `${file.name} (${ext.paginas} pág · extração via ${ext.metodo})`,
      });
    } finally {
      setProcessandoArquivo(false);
    }
  };

  const handleSalvarDocManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!novoDoc.titulo.trim() || !novoDoc.conteudo_texto.trim()) {
      toast({ title: 'Informe título e conteúdo técnico', variant: 'destructive' });
      return;
    }
    const item: DocumentoRepositorio = {
      id: crypto.randomUUID ? crypto.randomUUID() : `doc-${Date.now()}`,
      titulo: novoDoc.titulo.trim(),
      fabricante: novoDoc.fabricante.trim() || 'Acervo Interno',
      segmento: novoDoc.segmento,
      tipo_arquivo: 'tabela',
      tags: novoDoc.tags.trim(),
      conteudo_texto: novoDoc.conteudo_texto.trim(),
      tamanho_bytes: novoDoc.conteudo_texto.length,
      paginas: 1,
      created_at: new Date().toISOString(),
    };

    await salvarDocsMutation.mutateAsync([item, ...docsRepo]);
    toast({ title: 'Ficha / catálogo salvo no repositório web!' });
    setNovoDoc({ titulo: '', fabricante: '', segmento: 'Carro', tags: '', conteudo_texto: '' });
    setShowManualDoc(false);
  };

  const handleExcluirDoc = async (id: string) => {
    if (!confirm('Remover este documento do repositório?')) return;
    await salvarDocsMutation.mutateAsync(docsRepo.filter((d) => d.id !== id));
    if (docPreview?.id === id) setDocPreview(null);
    toast({ title: 'Documento removido.' });
  };

  const docsFiltrados = useMemo(() => {
    const q = buscaRepo.trim().toLowerCase();
    return docsRepo.filter((d) => {
      if (filtroSegRepo !== 'Todos' && d.segmento !== filtroSegRepo) return false;
      if (q) {
        const alvo = `${d.titulo} ${d.fabricante} ${d.tags} ${d.conteudo_texto}`.toLowerCase();
        if (!alvo.includes(q)) return false;
      }
      return true;
    });
  }, [docsRepo, filtroSegRepo, buscaRepo]);

  const inputClass =
    'w-full rounded-lg border bg-background px-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary';

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Bot size={24} className="text-primary" />
            Especialista IA de Balcão
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Engenharia sênior para <strong>Carros</strong>, <strong>Motos</strong>, <strong>Caminhões</strong> e <strong>Agrícola</strong> · Estoque + Catálogos PDF + Internet
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-semibold',
              bridgeStatus?.geminiConfigured || cfgForm.gemini_api_key
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                : 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30',
            )}
          >
            <Sparkles size={12} />
            Gemini Administrador
          </span>

          <span
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-semibold',
              bridgeStatus?.nvidiaConfigured || cfgForm.nvidia_api_key
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                : 'bg-muted text-muted-foreground border-border',
            )}
          >
            <Bot size={12} />
            NVIDIA Auxiliar
          </span>

          <span
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-semibold',
              bridgeStatus?.online
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                : 'bg-muted text-muted-foreground border-border',
            )}
            title="Servidor Oracle com extração de PDF, busca web e orquestração Gemini + NVIDIA"
          >
            {bridgeStatus?.online ? 'Servidor Oracle Online' : 'Servidor Oracle Offline'}
          </span>
        </div>
      </div>

      {/* Abas */}
      <div className="flex flex-wrap gap-2 border-b pb-2">
        {[
          { id: 'chat', label: 'Atendimento ao Vendedor', icon: Bot },
          { id: 'repositorio', label: `Repositório PDF & Catálogos (${docsRepo.length})`, icon: BookOpen },
          { id: 'config', label: 'Configurar IA (Gemini · NVIDIA · Web)', icon: Settings2 },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setAba(id as AbaEspecialista)}
            className={cn(
              'inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-all',
              aba === id
                ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                : 'bg-card text-muted-foreground border-border hover:text-foreground hover:bg-muted/40',
            )}
          >
            <Icon size={15} />
            {label}
          </button>
        ))}
      </div>

      {/* ABA 1: CHAT BALCÃO */}
      {aba === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-9 rounded-2xl border bg-card shadow-sm flex flex-col h-[calc(100vh-16rem)] min-h-[520px]">
            {/* Barra de Segmento & Fontes */}
            <div className="px-4 py-3 border-b bg-muted/20 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {SEGMENTOS.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSegmento(id)}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all',
                      segmento === id
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background text-muted-foreground border-border hover:text-foreground',
                    )}
                  >
                    <Icon size={13} />
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setCfgForm((p) => ({ ...p, usar_estoque: !p.usar_estoque }))}
                  className={cn(
                    'inline-flex items-center gap-1 px-2 py-1 rounded-md border font-medium',
                    cfgForm.usar_estoque ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground',
                  )}
                >
                  <Database size={11} /> Estoque
                </button>
                <button
                  type="button"
                  onClick={() => setCfgForm((p) => ({ ...p, usar_repositorio: !p.usar_repositorio }))}
                  className={cn(
                    'inline-flex items-center gap-1 px-2 py-1 rounded-md border font-medium',
                    cfgForm.usar_repositorio ? 'border-primary/40 bg-primary/10 text-primary' : 'text-muted-foreground',
                  )}
                >
                  <BookOpen size={11} /> PDFs ({docsRepo.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCfgForm((p) => ({ ...p, usar_busca_web: !p.usar_busca_web }))}
                  className={cn(
                    'inline-flex items-center gap-1 px-2 py-1 rounded-md border font-medium',
                    cfgForm.usar_busca_web ? 'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-400' : 'text-muted-foreground',
                  )}
                >
                  <Globe size={11} /> Internet
                </button>
                <select
                  value={cfgForm.modo_auxiliar || (cfgForm.usar_auxiliar_nvidia ? 'sempre' : 'auto')}
                  onChange={(e) => {
                    const modo = e.target.value as ModoAuxiliarIA;
                    setCfgForm((p) => ({
                      ...p,
                      modo_auxiliar: modo,
                      usar_auxiliar_nvidia: modo === 'sempre',
                    }));
                  }}
                  className={cn(
                    'rounded-md border px-2 py-1 text-[11px] font-semibold bg-background cursor-pointer',
                    (cfgForm.modo_auxiliar || 'auto') === 'auto' && 'border-emerald-500/40 text-emerald-700 dark:text-emerald-400',
                    cfgForm.modo_auxiliar === 'sempre' && 'border-violet-500/50 text-violet-700 dark:text-violet-300',
                    cfgForm.modo_auxiliar === 'nunca' && 'border-border text-muted-foreground',
                  )}
                  title="Auto (Econômico): NVIDIA só entra quando agrega valor e digere Web/PDF sem duplicar tokens no Gemini"
                >
                  <option value="auto">Auto (Econômico)</option>
                  <option value="sempre">Sempre Complementar</option>
                  <option value="nunca">Só Administrador</option>
                </select>
                {mensagens.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setMensagens((prev) => prev.slice(0, 1))}
                    className="p-1 rounded border text-muted-foreground hover:text-destructive"
                    title="Limpar conversa"
                  >
                    <Trash size={12} />
                  </button>
                )}
              </div>
            </div>

            {/* Histórico de Mensagens */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {mensagens.map((m) => (
                <div key={m.id} className={cn('flex flex-col gap-2', m.role === 'user' ? 'items-end' : 'items-start')}>
                  <div
                    className={cn(
                      'max-w-[90%] rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap',
                      m.role === 'user'
                        ? 'bg-primary text-primary-foreground rounded-br-sm'
                        : 'bg-muted/40 border text-foreground rounded-bl-sm',
                    )}
                  >
                    {m.role === 'assistant' && m.modelo && (
                      <div className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b border-border/60 text-[10px] text-muted-foreground">
                        <span className="font-bold uppercase tracking-wider text-primary flex items-center gap-1">
                          <Bot size={12} /> Especialista · {m.segmento}
                        </span>
                        <div className="flex items-center gap-2">
                          {(m.google_search_utilizado || (m.fontes_web && m.fontes_web.length > 0)) && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-700 dark:text-blue-300 font-semibold">
                              <Globe size={10} /> Google Search
                            </span>
                          )}
                          <span title={m.motivo_roteamento || undefined}>
                            {labelProvedorIA(m.provedor, m.modelo, m.modo_execucao)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(m.content);
                              toast({ title: 'Resposta copiada!' });
                            }}
                            className="hover:text-foreground"
                            title="Copiar resposta"
                          >
                            <Copy size={11} />
                          </button>
                        </div>
                      </div>
                    )}
                    {m.content}
                  </div>

                  {/* Fontes estruturadas encontradas */}
                  {m.role === 'assistant' && (m.fontes_estoque?.length || m.fontes_repositorio?.length || m.fontes_web?.length) ? (
                    <div className="max-w-[90%] w-full space-y-2 text-xs">
                      {m.fontes_estoque && m.fontes_estoque.length > 0 && (
                        <div className="rounded-xl border bg-emerald-500/5 border-emerald-500/20 p-2.5 space-y-1">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                            <Database size={11} /> Itens no Estoque PULO DO GATO ({m.fontes_estoque.length})
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {m.fontes_estoque.slice(0, 6).map((p, idx) => (
                              <div key={`${p.id || idx}`} className="rounded-lg bg-background border px-2.5 py-1.5 flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="font-semibold text-[11px] truncate">{p.nome}</p>
                                  <p className="text-[10px] text-muted-foreground truncate">
                                    {p.codigo_fabrica || p.codigo} · {p.marca || '—'} · Est: <strong>{p.estoque_total ?? 0}</strong>
                                  </p>
                                </div>
                                <span className="font-bold text-primary text-[11px] shrink-0">
                                  {Number(p.preco_venda || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {m.fontes_repositorio && m.fontes_repositorio.length > 0 && (
                        <div className="rounded-xl border bg-primary/5 border-primary/20 p-2.5 space-y-1">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-primary flex items-center gap-1">
                            <BookOpen size={11} /> Catálogos / PDFs Consultados ({m.fontes_repositorio.length})
                          </p>
                          {m.fontes_repositorio.map((r) => (
                            <p key={r.id} className="text-[11px] text-muted-foreground">
                              <strong className="text-foreground">{r.titulo}:</strong> {r.trecho}
                            </p>
                          ))}
                        </div>
                      )}

                      {m.fontes_web && m.fontes_web.length > 0 && (
                        <div className="rounded-xl border bg-blue-500/5 border-blue-500/20 p-2.5 space-y-1">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400 flex items-center gap-1">
                            <Globe size={11} /> Referências da Internet ({m.fontes_web.length})
                          </p>
                          {m.fontes_web.slice(0, 4).map((w, idx) => (
                            <a
                              key={idx}
                              href={w.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block text-[11px] text-blue-600 hover:underline truncate"
                            >
                              <ExternalLink size={10} className="inline mr-1" />
                              {w.titulo}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              ))}

              {consultando && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/30 border rounded-xl px-3.5 py-2.5 w-fit">
                  <Loader2 size={14} className="animate-spin text-primary" />
                  {cfgForm.modo_auxiliar === 'sempre'
                    ? 'Consultando NVIDIA Auxiliar (boletim curto) e consolidando no Gemini Administrador...'
                    : cfgForm.modo_auxiliar === 'nunca'
                      ? 'Consultando somente Gemini Administrador (economia máxima)...'
                      : 'Roteando em modo econômico (Gemini Administrador + NVIDIA Auxiliar quando necessário)...'}
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleEnviarPergunta();
              }}
              className="p-3 border-t bg-muted/10 flex gap-2"
            >
              <input
                value={pergunta}
                onChange={(e) => setPergunta(e.target.value)}
                placeholder={`Pergunte ao especialista (${segmento}): Ex. "Filtro hidráulico John Deere 6110J" ou "Pastilha Gol G6"`}
                className={cn(inputClass, 'flex-1')}
                disabled={consultando}
              />
              <button
                type="submit"
                disabled={consultando || !pergunta.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-50 shrink-0"
                style={{ background: 'hsl(var(--primary))' }}
              >
                {consultando ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                Consultar
              </button>
            </form>
          </div>

          {/* Coluna Direita: Consultas Rápidas */}
          <div className="lg:col-span-3 space-y-3">
            <div className="rounded-2xl border bg-card p-4 shadow-sm space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Sparkles size={13} className="text-primary" /> Consultas Rápidas ({segmento})
              </p>
              <div className="space-y-2">
                {SUGESTOES_RAPIDAS[segmento].map((sug, i) => (
                  <button
                    key={i}
                    type="button"
                    disabled={consultando}
                    onClick={() => void handleEnviarPergunta(sug)}
                    className="w-full text-left rounded-xl border bg-muted/20 hover:bg-muted/60 hover:border-primary/40 p-2.5 text-xs transition-all"
                  >
                    {sug}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border bg-card p-4 shadow-sm space-y-2 text-xs">
              <p className="font-bold text-foreground">Como turbinar o acerto</p>
              <p className="text-muted-foreground leading-relaxed">
                Suba os catálogos PDF de seus fornecedores (Tecfil, Mahle, Nakata, John Deere, Fleetguard) na aba{' '}
                <button type="button" onClick={() => setAba('repositorio')} className="text-primary font-semibold hover:underline">
                  Repositório PDF
                </button>{' '}
                para o especialista citar páginas exatas.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ABA 2: REPOSITÓRIO DE PDFS E CATÁLOGOS */}
      {aba === 'repositorio' && (
        <div className="space-y-4">
          <div className="rounded-xl border bg-card p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-sm flex items-center gap-2">
                  <BookOpen size={16} className="text-primary" />
                  Repositório Web de Catálogos, PDFs & Tabelas Técnicas
                </h2>
                <p className="text-xs text-muted-foreground">
                  Todo arquivo enviado aqui fica salvo no Supabase do PULO DO GATO e é consultado automaticamente pelo Especialista IA.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.txt,.csv,.md"
                  className="hidden"
                  onChange={handleUploadCatalogo}
                />
                <button
                  type="button"
                  disabled={processandoArquivo}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm disabled:opacity-50"
                  style={{ background: 'hsl(var(--primary))' }}
                >
                  {processandoArquivo ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                  Subir Catálogo (PDF / TXT / CSV)
                </button>
                <button
                  type="button"
                  onClick={() => setShowManualDoc((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold hover:bg-muted"
                >
                  <Plus size={14} /> Colar Tabela / Ficha
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t">
              <div>
                <label className="block text-[10px] font-semibold uppercase text-muted-foreground mb-1">
                  Segmento padrão do próximo upload
                </label>
                <select
                  value={novoDoc.segmento}
                  onChange={(e) => setNovoDoc((p) => ({ ...p, segmento: e.target.value as SegmentoPeca }))}
                  className={inputClass}
                >
                  <option value="Todos">Todos / Geral</option>
                  <option value="Carro">Carros (Linha Leve)</option>
                  <option value="Moto">Motos</option>
                  <option value="Pesado">Caminhões / Diesel</option>
                  <option value="Agrícola">Equipamentos Agrícolas</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-muted-foreground mb-1">
                  Fabricante / Marca
                </label>
                <input
                  value={novoDoc.fabricante}
                  onChange={(e) => setNovoDoc((p) => ({ ...p, fabricante: e.target.value }))}
                  placeholder="Ex: Tecfil, Fleetguard, John Deere..."
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase text-muted-foreground mb-1">
                  Tags / Códigos de Busca
                </label>
                <input
                  value={novoDoc.tags}
                  onChange={(e) => setNovoDoc((p) => ({ ...p, tags: e.target.value }))}
                  placeholder="Ex: filtro hidraulico, arla, 6110j..."
                  className={inputClass}
                />
              </div>
            </div>

            {showManualDoc && (
              <form onSubmit={handleSalvarDocManual} className="pt-3 border-t space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                    Título do Documento / Catálogo *
                  </label>
                  <input
                    value={novoDoc.titulo}
                    onChange={(e) => setNovoDoc((p) => ({ ...p, titulo: e.target.value }))}
                    placeholder="Ex: Tabela Equivalência Filtros Tratores John Deere Série 6J"
                    className={inputClass}
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                    Conteúdo Técnico / Códigos Cruzados *
                  </label>
                  <textarea
                    rows={5}
                    value={novoDoc.conteudo_texto}
                    onChange={(e) => setNovoDoc((p) => ({ ...p, conteudo_texto: e.target.value }))}
                    placeholder="Cole aqui referências OEM, paralelas, medidas de rosca, aplicações por ano..."
                    className={inputClass}
                    required
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setShowManualDoc(false)} className="px-3 py-1.5 rounded-lg border text-xs">
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold text-white"
                    style={{ background: 'hsl(var(--primary))' }}
                  >
                    <Save size={13} /> Salvar no Repositório
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Busca no repositório */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                value={buscaRepo}
                onChange={(e) => setBuscaRepo(e.target.value)}
                placeholder="Pesquisar dentro dos PDFs e tabelas salvas..."
                className="w-full rounded-lg border bg-background pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
            <select
              value={filtroSegRepo}
              onChange={(e) => setFiltroSegRepo(e.target.value as SegmentoPeca)}
              className="rounded-lg border bg-background px-2.5 py-1.5 text-xs font-medium"
            >
              <option value="Todos">Todos Segmentos</option>
              <option value="Carro">Carros</option>
              <option value="Moto">Motos</option>
              <option value="Pesado">Caminhões</option>
              <option value="Agrícola">Agrícola</option>
            </select>
          </div>

          {loadingDocs ? (
            <div className="flex justify-center py-12"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div>
          ) : !docsFiltrados.length ? (
            <div className="rounded-xl border bg-card py-14 text-center">
              <FileText size={38} className="mx-auto mb-2 text-muted-foreground/30" />
              <p className="font-semibold text-muted-foreground">Nenhum catálogo PDF ou ficha técnica salva ainda</p>
              <p className="text-xs text-muted-foreground/70 mt-1">
                Suba seus PDFs ou cole tabelas de referência acima para criar o acervo do balcão.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {docsFiltrados.map((d) => (
                <div key={d.id} className="rounded-xl border bg-card p-3.5 shadow-xs space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/10 text-primary">
                          {d.segmento}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-muted text-muted-foreground uppercase">
                          {d.tipo_arquivo} · {d.paginas} pág
                        </span>
                      </div>
                      <h3 className="font-bold text-sm mt-1 truncate">{d.titulo}</h3>
                      <p className="text-[11px] text-muted-foreground">
                        {d.fabricante} {d.tags ? `· Tags: ${d.tags}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setDocPreview(docPreview?.id === d.id ? null : d)}
                        className="px-2 py-1 rounded border text-[11px] font-semibold hover:bg-muted"
                      >
                        {docPreview?.id === d.id ? 'Fechar' : 'Ler'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExcluirDoc(d.id)}
                        className="p-1.5 rounded border text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                  {docPreview?.id === d.id && (
                    <pre className="text-[11px] bg-muted/30 border rounded-lg p-2.5 max-h-48 overflow-y-auto whitespace-pre-wrap font-sans text-muted-foreground">
                      {d.conteudo_texto}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ABA 3: CONFIGURAR IA (NVIDIA FREE · PONTE PYTHON · N8N) */}
      {aba === 'config' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 rounded-xl border bg-card p-5 shadow-sm space-y-4">
            <div className="border-b pb-3 flex items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-sm">Orquestração Econômica (Gemini Administrador · NVIDIA Auxiliar)</h2>
                <p className="text-xs text-muted-foreground">
                  Em <strong>Auto (Econômico)</strong>, o <strong>NVIDIA Auxiliar</strong> só é acionado quando agrega valor e resume Web/PDF sem duplicar tokens no <strong>Gemini Administrador</strong>.
                </p>
              </div>
              <button
                type="button"
                disabled={testandoBridge}
                onClick={async () => {
                  setTestandoBridge(true);
                  try {
                    const st = await testarPontePython(cfgForm.python_server_url);
                    setBridgeStatus(st);
                    toast({
                      title: st.online ? 'Servidor Oracle conectado!' : 'Servidor Oracle offline',
                      description: st.online
                        ? `Gemini: ${st.geminiConfigured ? 'OK' : 'pendente'} · NVIDIA: ${st.nvidiaConfigured ? 'OK' : 'pendente'} · pypdf: ${st.pypdf ? 'OK' : 'não'}`
                        : 'Não foi possível alcançar o servidor configurado.',
                      variant: st.online ? 'default' : 'destructive',
                    });
                  } finally {
                    setTestandoBridge(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-muted"
              >
                {testandoBridge ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                Testar Ponte Python
              </button>
            </div>

            {(bridgeStatus?.geminiConfigured || bridgeStatus?.nvidiaConfigured) && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <p className="font-semibold">Chaves protegidas diretamente no servidor</p>
                  <p className="opacity-90 mt-0.5">
                    Status atual: Gemini Administrador <strong>{bridgeStatus.geminiConfigured ? 'ativo' : 'não configurado'}</strong> · NVIDIA Auxiliar <strong>{bridgeStatus.nvidiaConfigured ? 'ativo' : 'não configurado'}</strong>. Você não precisa digitar chaves no navegador.
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                  Modo de Orquestração
                </label>
                <select
                  disabled={!isAdmin}
                  value={cfgForm.provedor}
                  onChange={(e) => setCfgForm((p) => ({ ...p, provedor: e.target.value as 'nvidia' | 'gemini' }))}
                  className={inputClass}
                >
                  <option value="gemini">Gemini Coordenador + NVIDIA Auxiliar (Recomendado)</option>
                  <option value="nvidia">NVIDIA NIM Principal + Gemini Fallback</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                  Modelo Gemini (Coordenador)
                </label>
                <select
                  disabled={!isAdmin}
                  value={cfgForm.gemini_model}
                  onChange={(e) => setCfgForm((p) => ({ ...p, gemini_model: e.target.value }))}
                  className={inputClass}
                >
                  {GEMINI_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                  Modelo NVIDIA NIM (Auxiliar / Fallback)
                </label>
                <select
                  disabled={!isAdmin}
                  value={cfgForm.nvidia_model}
                  onChange={(e) => setCfgForm((p) => ({ ...p, nvidia_model: e.target.value }))}
                  className={inputClass}
                >
                  {NVIDIA_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                  Modo do Auxiliar NVIDIA
                </label>
                <select
                  disabled={!isAdmin}
                  value={cfgForm.modo_auxiliar || (cfgForm.usar_auxiliar_nvidia ? 'sempre' : 'auto')}
                  onChange={(e) => {
                    const modo = e.target.value as ModoAuxiliarIA;
                    setCfgForm((p) => ({
                      ...p,
                      modo_auxiliar: modo,
                      usar_auxiliar_nvidia: modo === 'sempre',
                    }));
                  }}
                  className={inputClass}
                >
                  <option value="auto">Auto — Econômico (Recomendado · menos tokens)</option>
                  <option value="sempre">Sempre Complementar (Auxiliar + Admin)</option>
                  <option value="nunca">Só Administrador (0 tokens no Auxiliar)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                  Chave Gemini API (Opcional · prefira configurar no servidor)
                </label>
                <input
                  disabled={!isAdmin}
                  type="password"
                  value={cfgForm.gemini_api_key}
                  onChange={(e) => setCfgForm((p) => ({ ...p, gemini_api_key: e.target.value }))}
                  placeholder="Configurada via GEMINI_API_KEY no servidor"
                  className={cn(inputClass, 'font-mono')}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-semibold uppercase text-muted-foreground">
                    Chave NVIDIA API (Opcional · prefira no servidor)
                  </label>
                  <a
                    href="https://build.nvidia.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-primary hover:underline flex items-center gap-1"
                  >
                    build.nvidia.com <ExternalLink size={10} />
                  </a>
                </div>
                <div className="relative">
                  <input
                    disabled={!isAdmin}
                    type={showKey ? 'text' : 'password'}
                    value={cfgForm.nvidia_api_key}
                    onChange={(e) => setCfgForm((p) => ({ ...p, nvidia_api_key: e.target.value }))}
                    placeholder="Configurada via NVIDIA_API_KEY no servidor"
                    className={cn(inputClass, 'pr-9 font-mono')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  >
                    {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                  URL Servidor Python (Extrator PDF + Busca Web)
                </label>
                <input
                  disabled={!isAdmin}
                  value={cfgForm.python_server_url}
                  onChange={(e) => setCfgForm((p) => ({ ...p, python_server_url: e.target.value }))}
                  placeholder="https://sefaz.129.159.53.238.nip.io"
                  className={cn(inputClass, 'font-mono')}
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-muted-foreground mb-1">
                  Webhook n8n (Opcional · Fluxo Externo)
                </label>
                <input
                  disabled={!isAdmin}
                  value={cfgForm.n8n_webhook_url}
                  onChange={(e) => setCfgForm((p) => ({ ...p, n8n_webhook_url: e.target.value }))}
                  placeholder="https://seu-n8n.com/webhook/consulta-pecas"
                  className={cn(inputClass, 'font-mono')}
                />
              </div>
            </div>

            {isAdmin && (
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={salvarCfgMutation.isPending}
                  onClick={() => void salvarCfgMutation.mutateAsync(cfgForm)}
                  className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-white shadow-sm"
                  style={{ background: 'hsl(var(--primary))' }}
                >
                  {salvarCfgMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  Salvar Configurações do Especialista
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-4 space-y-3">
            <div className="rounded-xl border bg-card p-4 shadow-sm space-y-2.5 text-xs">
              <p className="font-bold text-sm flex items-center gap-1.5">
                {bridgeStatus?.online ? <CheckCircle2 size={16} className="text-emerald-600" /> : <AlertTriangle size={16} className="text-amber-600" />}
                Arquitetura Leve Recomendada
              </p>
              <p className="text-muted-foreground leading-relaxed">
                <strong>Repositório dentro do SaaS (Supabase) + Ponte Python</strong> evita precisar subir servidor n8n separado logo no início, extrai texto de PDFs na hora com <code>pypdf</code>, pesquisa na internet e chama a API gratuita da NVIDIA sem bloqueio de navegador (CORS).
              </p>
              <p className="text-muted-foreground leading-relaxed">
                Se você já tiver um workflow no <strong>n8n</strong> (ex.: lendo pastas do Google Drive), basta colar a URL do Webhook ao lado que o agente passa a consultá-lo também!
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

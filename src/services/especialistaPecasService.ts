import { supabase } from '@/integrations/supabase/client';

export type SegmentoPeca = 'Todos' | 'Carro' | 'Moto' | 'Pesado' | 'Agrícola';
export type ProvedorEspecialistaIA = 'nvidia' | 'gemini';
export type ModoAuxiliarIA = 'auto' | 'sempre' | 'nunca';

export interface DocumentoRepositorio {
  id: string;
  titulo: string;
  fabricante: string;
  segmento: SegmentoPeca;
  tipo_arquivo: 'pdf' | 'texto' | 'tabela';
  nome_arquivo?: string;
  tags: string;
  conteudo_texto: string;
  tamanho_bytes: number;
  paginas: number;
  created_at: string;
}

export interface ConfiguracaoEspecialistaIA {
  provedor: ProvedorEspecialistaIA;
  nvidia_api_key: string;
  nvidia_model: string;
  gemini_api_key: string;
  gemini_model: string;
  modo_auxiliar?: ModoAuxiliarIA;
  usar_auxiliar_nvidia?: boolean;
  python_server_url: string;
  usar_busca_web: boolean;
  usar_repositorio: boolean;
  usar_estoque: boolean;
  n8n_webhook_url: string;
}

export interface ItemEstoqueEncontrado {
  id?: string;
  codigo?: string;
  codigo_fabrica?: string;
  codigo_interno?: string;
  nome: string;
  marca?: string;
  aplicacao?: string;
  categoria?: string;
  tipo_veiculo?: string;
  ncm?: string;
  preco_venda?: number;
  estoque_total?: number;
  localizacao?: string;
}

export interface FonteWebResultado {
  titulo: string;
  url: string;
  resumo: string;
}

export interface TrechoRepositorioEncontrado {
  id: string;
  titulo: string;
  fabricante: string;
  segmento: SegmentoPeca;
  trecho: string;
  score: number;
}

export interface MensagemEspecialista {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  segmento: SegmentoPeca;
  modelo?: string;
  provedor?: string;
  auxiliar_utilizado?: boolean;
  google_search_utilizado?: boolean;
  modo_execucao?: string;
  motivo_roteamento?: string;
  aviso?: string;
  fontes_estoque?: ItemEstoqueEncontrado[];
  fontes_repositorio?: TrechoRepositorioEncontrado[];
  fontes_web?: FonteWebResultado[];
  created_at: string;
}

export interface DadosPesquisaPecaInternet {
  nome: string;
  marca: string;
  categoria: string;
  tipo_veiculo: string;
  aplicacao: string;
  ncm: string;
  codigos_equivalentes: string[];
  codigos_limpos: string[];
  dica_venda: string;
  perguntas_confirmacao: string[];
}

export interface ResultadoPesquisaPecaInternet {
  ok: boolean;
  provedor?: string;
  modelo?: string;
  google_search_utilizado?: boolean;
  dados: DadosPesquisaPecaInternet;
  fontes_web: FonteWebResultado[];
  equivalentesNoEstoque: ItemEstoqueEncontrado[];
  erro?: string;
}

export const DADOS_PESQUISA_VAZIOS: DadosPesquisaPecaInternet = {
  nome: '',
  marca: '',
  categoria: '',
  tipo_veiculo: '',
  aplicacao: '',
  ncm: '',
  codigos_equivalentes: [],
  codigos_limpos: [],
  dica_venda: '',
  perguntas_confirmacao: [],
};

export const GEMINI_MODELS = [
  { id: 'gemini-helium', label: 'Gemini Helium (Recomendado · Coordenador rápido)' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Equilibrado)' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Alta capacidade técnica)' },
];

export const NVIDIA_MODELS = [
  { id: 'meta/llama-3.3-70b-instruct', label: 'Llama 3.3 70B Instruct (Recomendado · Grátis NVIDIA)' },
  { id: 'qwen/qwen2.5-72b-instruct', label: 'Qwen 2.5 72B Instruct (Forte em técnico/catálogos)' },
  { id: 'nvidia/llama-3.1-nemotron-70b-instruct', label: 'Nemotron 70B Instruct (NVIDIA)' },
  { id: 'deepseek-ai/deepseek-r1', label: 'DeepSeek R1 (Raciocínio profundo)' },
];

export const DEFAULT_CONFIG_ESPECIALISTA: ConfiguracaoEspecialistaIA = {
  provedor: 'gemini',
  nvidia_api_key: '',
  nvidia_model: 'meta/llama-3.3-70b-instruct',
  gemini_api_key: '',
  gemini_model: 'gemini-helium',
  modo_auxiliar: 'auto',
  usar_auxiliar_nvidia: false,
  python_server_url: (import.meta.env?.VITE_SEFAZ_BRIDGE_URL || 'http://127.0.0.1:8765').replace(/\/+$/, ''),
  usar_busca_web: true,
  usar_repositorio: true,
  usar_estoque: true,
  n8n_webhook_url: '',
};

const KEY_CONFIG = 'especialista_ia_config';
const KEY_REPO = 'especialista_repositorio_docs';
const MAX_DOCS = 40;
const MAX_CHARS_DOC = 25000;

async function getBridgeAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    // segue sem token se sessão indisponível
  }
  return headers;
}

const STOP_WORDS = new Set([
  'qual', 'quais', 'para', 'com', 'sem', 'uma', 'uns', 'das', 'dos', 'que', 'tem',
  'temos', 'estoque', 'preco', 'peca', 'pecas', 'usa', 'serve', 'ano', 'motor', 'favor',
]);

function normalize(text: string): string {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function tokenizeQuery(query: string): string[] {
  return normalize(query)
    .replace(/[,.;:!?()/\\[\]]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t))
    .slice(0, 8);
}

export function buscarNoRepositorio(
  docs: DocumentoRepositorio[],
  pergunta: string,
  segmento: SegmentoPeca = 'Todos',
  limite = 4,
): TrechoRepositorioEncontrado[] {
  if (!docs.length || !pergunta.trim()) return [];
  const tokens = tokenizeQuery(pergunta);
  if (!tokens.length) return [];

  const ranqueados: TrechoRepositorioEncontrado[] = [];

  for (const doc of docs) {
    if (segmento !== 'Todos' && doc.segmento !== 'Todos' && doc.segmento !== segmento) {
      continue;
    }

    const metaNorm = normalize(`${doc.titulo} ${doc.fabricante} ${doc.tags}`);
    const bodyNorm = normalize(doc.conteudo_texto);
    let score = 0;
    let firstHitIndex = -1;

    for (const tok of tokens) {
      if (metaNorm.includes(tok)) score += 3;
      const idx = bodyNorm.indexOf(tok);
      if (idx >= 0) {
        score += 2;
        if (firstHitIndex === -1 || idx < firstHitIndex) {
          firstHitIndex = idx;
        }
      }
    }

    if (score <= 0) continue;

    let trecho = '';
    const textoOriginal = (doc.conteudo_texto || '').trim();
    if (textoOriginal) {
      const start = Math.max(0, (firstHitIndex >= 0 ? firstHitIndex : 0) - 160);
      const slice = textoOriginal.slice(start, start + 650).trim();
      trecho = `${start > 0 ? '...' : ''}${slice}${start + 650 < textoOriginal.length ? '...' : ''}`;
    } else {
      trecho = `${doc.titulo} (${doc.tags || doc.fabricante})`;
    }

    ranqueados.push({
      id: doc.id,
      titulo: doc.titulo,
      fabricante: doc.fabricante,
      segmento: doc.segmento,
      trecho,
      score,
    });
  }

  return ranqueados.sort((a, b) => b.score - a.score).slice(0, limite);
}

export function extrairTextoPdfBasicoNavegador(buffer: ArrayBuffer): string {
  try {
    const bytes = new Uint8Array(buffer);
    const decoded = new TextDecoder('latin1').decode(bytes);
    const matches = decoded.match(/\(([^()]{3,200})\)/g) || [];
    const limpo = matches
      .map((m) => m.slice(1, -1).replace(/\\[nrt]/g, ' ').replace(/[^\x20-\x7EÀ-ÿ]/g, ' '))
      .filter((s) => /[a-zA-Z0-9]{2}/.test(s))
      .join(' ');
    return limpo.replace(/\s{2,}/g, ' ').trim().slice(0, MAX_CHARS_DOC);
  } catch {
    return '';
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function extrairTextoArquivo(
  file: File,
  pythonServerUrl: string,
): Promise<{ texto: string; paginas: number; metodo: 'python-pypdf' | 'navegador' | 'texto' }> {
  const lower = file.name.toLowerCase();
  if (!lower.endsWith('.pdf')) {
    const txt = (await file.text()).trim().slice(0, MAX_CHARS_DOC);
    return { texto: txt, paginas: 1, metodo: 'texto' };
  }

  const buffer = await file.arrayBuffer();
  const baseUrl = (pythonServerUrl || '').trim().replace(/\/+$/, '');
  if (baseUrl) {
    try {
      const resp = await fetch(`${baseUrl}/extract-pdf`, {
        method: 'POST',
        headers: await getBridgeAuthHeaders(),
        body: JSON.stringify({
          filename: file.name,
          base64: arrayBufferToBase64(buffer),
        }),
        signal: AbortSignal.timeout(12000),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data?.ok && data?.texto) {
          return {
            texto: String(data.texto).slice(0, MAX_CHARS_DOC),
            paginas: Number(data.paginas || 1),
            metodo: 'python-pypdf',
          };
        }
      }
    } catch {
      // cai para leitura básica no navegador
    }
  }

  return {
    texto: extrairTextoPdfBasicoNavegador(buffer),
    paginas: 1,
    metodo: 'navegador',
  };
}

function sanitizarConfigParaLocalStorage(cfg: ConfiguracaoEspecialistaIA): ConfiguracaoEspecialistaIA {
  return {
    ...cfg,
    nvidia_api_key: '',
    gemini_api_key: '',
  };
}

export async function carregarConfigEspecialista(): Promise<ConfiguracaoEspecialistaIA> {
  try {
    const { data, error } = await (supabase as any)
      .from('configuracoes')
      .select('valor')
      .eq('chave', KEY_CONFIG)
      .maybeSingle();

    if (!error && data?.valor) {
      const parsed = JSON.parse(data.valor);
      const merged = { ...DEFAULT_CONFIG_ESPECIALISTA, ...parsed };
      try {
        localStorage.setItem(`pg_${KEY_CONFIG}`, JSON.stringify(sanitizarConfigParaLocalStorage(merged)));
      } catch {}
      return merged;
    }
  } catch {}

  try {
    const raw = localStorage.getItem(`pg_${KEY_CONFIG}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_CONFIG_ESPECIALISTA,
        ...parsed,
        nvidia_api_key: '',
        gemini_api_key: '',
      };
    }
  } catch {}

  return DEFAULT_CONFIG_ESPECIALISTA;
}

export async function salvarConfigEspecialista(
  cfg: ConfiguracaoEspecialistaIA,
): Promise<ConfiguracaoEspecialistaIA> {
  const serializedDb = JSON.stringify(cfg);
  try {
    localStorage.setItem(`pg_${KEY_CONFIG}`, JSON.stringify(sanitizarConfigParaLocalStorage(cfg)));
  } catch {}

  const { error } = await (supabase as any).from('configuracoes').upsert(
    {
      chave: KEY_CONFIG,
      valor: serializedDb,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'chave' },
  );
  if (error) throw error;
  return cfg;
}

export async function carregarRepositorioDocs(): Promise<DocumentoRepositorio[]> {
  try {
    const { data, error } = await (supabase as any)
      .from('configuracoes')
      .select('valor')
      .eq('chave', KEY_REPO)
      .maybeSingle();

    if (!error && data?.valor) {
      const parsed = JSON.parse(data.valor);
      if (Array.isArray(parsed)) {
        try {
          localStorage.setItem(`pg_${KEY_REPO}`, JSON.stringify(parsed));
        } catch {}
        return parsed;
      }
    }
  } catch {}

  try {
    const raw = localStorage.getItem(`pg_${KEY_REPO}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}

  return [];
}

export async function salvarRepositorioDocs(
  docs: DocumentoRepositorio[],
): Promise<DocumentoRepositorio[]> {
  const trimmed = docs.slice(0, MAX_DOCS).map((d) => ({
    ...d,
    conteudo_texto: (d.conteudo_texto || '').slice(0, MAX_CHARS_DOC),
  }));
  const serialized = JSON.stringify(trimmed);
  try {
    localStorage.setItem(`pg_${KEY_REPO}`, serialized);
  } catch {}

  const { error } = await (supabase as any).from('configuracoes').upsert(
    {
      chave: KEY_REPO,
      valor: serialized,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'chave' },
  );
  if (error) throw error;
  return trimmed;
}

export async function buscarEstoqueLocalSupabase(
  pergunta: string,
  segmento: SegmentoPeca = 'Todos',
): Promise<ItemEstoqueEncontrado[]> {
  const tokens = tokenizeQuery(pergunta).slice(0, 4);
  try {
    let q = (supabase as any)
      .from('produtos')
      .select('id, codigo, codigo_fabrica, codigo_interno, nome, marca, aplicacao, categoria, tipo_veiculo, ncm, preco_venda, estoque_total, localizacao')
      .order('estoque_total', { ascending: false })
      .limit(40);

    if (segmento !== 'Todos') {
      q = q.ilike('tipo_veiculo', `%${segmento}%`);
    }
    if (tokens.length > 0) {
      const orClauses: string[] = [];
      for (const tok of tokens.slice(0, 2)) {
        const esc = tok.replace(/[%,]/g, '');
        orClauses.push(
          `nome.ilike.%${esc}%,codigo.ilike.%${esc}%,codigo_fabrica.ilike.%${esc}%,aplicacao.ilike.%${esc}%,marca.ilike.%${esc}%`,
        );
      }
      q = q.or(orClauses.join(','));
    }

    const { data, error } = await q;
    if (error || !Array.isArray(data)) return [];

    if (tokens.length <= 1) return data.slice(0, 10);

    const scored = data
      .map((item: ItemEstoqueEncontrado) => {
        const corpus = normalize(
          `${item.nome} ${item.codigo} ${item.codigo_fabrica} ${item.aplicacao} ${item.marca}`,
        );
        const hits = tokens.reduce((acc, t) => acc + (corpus.includes(t) ? 1 : 0), 0);
        return { item, hits };
      })
      .sort((a, b) => b.hits - a.hits)
      .map((r) => r.item);

    return scored.slice(0, 10);
  } catch {
    return [];
  }
}

export function construirRespostaLocalFallback(params: {
  pergunta: string;
  segmento: SegmentoPeca;
  estoque: ItemEstoqueEncontrado[];
  repositorio: TrechoRepositorioEncontrado[];
  web?: FonteWebResultado[];
  aviso?: string;
}): string {
  const { pergunta, segmento, estoque, repositorio, web = [], aviso } = params;
  const blocos: string[] = [
    `### Atendimento Técnico (${segmento})\nConsulta: **${pergunta}**`,
  ];

  if (estoque.length > 0) {
    const linhas = estoque.slice(0, 6).map((p) => {
      const cod = p.codigo_fabrica || p.codigo || '—';
      const preco = Number(p.preco_venda || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
      return `- **${p.nome}** | Ref: \`${cod}\` | Marca: ${p.marca || '—'} | Estoque: **${p.estoque_total ?? 0} un** | ${preco}`;
    });
    blocos.push(`**1. Disponibilidade no Estoque PULO DO GATO:**\n${linhas.join('\n')}`);
  } else {
    blocos.push('**1. Disponibilidade no Estoque PULO DO GATO:** Nenhuma peça correspondente localizada com esses termos.');
  }

  if (repositorio.length > 0) {
    const linhasRepo = repositorio.map((r) => `- **${r.titulo}** (${r.fabricante || r.segmento}): ${r.trecho}`);
    blocos.push(`**2. Repositório de Catálogos & PDFs:**\n${linhasRepo.join('\n')}`);
  }

  if (web.length > 0) {
    const linhasWeb = web.slice(0, 4).map((w) => `- **${w.titulo}**: ${w.resumo} (${w.url})`);
    blocos.push(`**3. Pesquisa na Internet:**\n${linhasWeb.join('\n')}`);
  }

  const checklistPorSegmento: Record<SegmentoPeca, string> = {
    Todos: 'Confirmar montadora, modelo, ano, motorização, código gravado na peça antiga ou chassi.',
    Carro: 'Confirmar ano de corte, motorização (8V/16V), câmbio (manual/automático), com/sem ar-condicionado e ABS.',
    Moto: 'Confirmar cilindrada, ano, carburada vs injetada, passo da corrente (428/520) e norma de óleo (JASO MA2 p/ 4T).',
    Pesado: 'Confirmar motor (Cummins/MWM/MB/Scania/Volvo), norma Euro 3/5/6 (Arla), tração (4x2/6x2/6x4) e nº de chassi.',
    Agrícola: 'Confirmar modelo exato e **nº de série da máquina/trator**, se o filtro de ar tem secundário, óleo UTTO vs TO-4 e medidas físicas.',
  };

  blocos.push(`**4. Conferência Obrigatória no Balcão:**\n- ${checklistPorSegmento[segmento]}`);

  if (aviso) {
    blocos.push(`> **Dica:** ${aviso}`);
  }

  return blocos.join('\n\n');
}

export async function testarPontePython(pythonServerUrl: string): Promise<{
  online: boolean;
  pypdf?: boolean;
  nvidiaConfigured?: boolean;
  geminiConfigured?: boolean;
  provider?: string;
}> {
  const baseUrl = (pythonServerUrl || '').trim().replace(/\/+$/, '');
  if (!baseUrl) return { online: false };
  try {
    const res = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) return { online: false };
    const data = await res.json();
    return {
      online: Boolean(data?.ok),
      pypdf: Boolean(data?.pypdf_available),
      nvidiaConfigured: Boolean(data?.nvidia_configured),
      geminiConfigured: Boolean(data?.gemini_configured),
      provider: typeof data?.provider === 'string' ? data.provider : undefined,
    };
  } catch {
    return { online: false };
  }
}

export async function consultarEspecialistaIA(params: {
  pergunta: string;
  segmento: SegmentoPeca;
  historico: Array<{ role: 'user' | 'assistant'; content: string }>;
  config: ConfiguracaoEspecialistaIA;
  docsRepositorio: DocumentoRepositorio[];
}): Promise<MensagemEspecialista> {
  const { pergunta, segmento, historico, config, docsRepositorio } = params;

  const [estoque, repositorio] = await Promise.all([
    config.usar_estoque ? buscarEstoqueLocalSupabase(pergunta, segmento) : Promise.resolve([]),
    Promise.resolve(
      config.usar_repositorio ? buscarNoRepositorio(docsRepositorio, pergunta, segmento, 4) : [],
    ),
  ]);

  const payloadBase = {
    pergunta,
    segmento,
    historico: historico.slice(-2),
    repositorio_trechos: repositorio,
    fontes_estoque: estoque,
    modo_auxiliar: config.modo_auxiliar || (config.usar_auxiliar_nvidia ? 'sempre' : 'auto'),
    usar_auxiliar: config.modo_auxiliar === 'sempre' || Boolean(config.usar_auxiliar_nvidia),
    buscar_web: config.usar_busca_web,
    consultar_estoque: false,
    config,
  };

  // 1. Tenta ponte Python na Oracle (Gemini Coordenador + NVIDIA Auxiliar, DuckDuckGo e pypdf)
  const pyUrl = (config.python_server_url || '').trim().replace(/\/+$/, '');
  if (pyUrl) {
    try {
      const resp = await fetch(`${pyUrl}/chat`, {
        method: 'POST',
        headers: await getBridgeAuthHeaders(),
        body: JSON.stringify({
          ...payloadBase,
          consultar_estoque: false,
        }),
        signal: AbortSignal.timeout(45000),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data?.ok) {
          const avisoFinal = data.aviso;
          const textoFinal =
            data.provedor === 'local'
              ? construirRespostaLocalFallback({
                  pergunta,
                  segmento,
                  estoque,
                  repositorio,
                  web: data.fontes_web || [],
                  aviso: avisoFinal,
                })
              : data.resposta;

          return {
            id: crypto.randomUUID ? crypto.randomUUID() : `msg-${Date.now()}`,
            role: 'assistant',
            content: textoFinal,
            segmento,
            modelo: data.modelo,
            provedor: data.provedor,
            auxiliar_utilizado: Boolean(data.auxiliar_utilizado),
            google_search_utilizado: Boolean(data.google_search_utilizado),
            modo_execucao: data.modo_execucao,
            motivo_roteamento: data.motivo_roteamento,
            aviso: avisoFinal,
            fontes_estoque: estoque,
            fontes_repositorio: repositorio,
            fontes_web: data.fontes_web || [],
            created_at: new Date().toISOString(),
          };
        }
      }
    } catch {
      // Ponte Oracle indisponível — tenta Edge Function do Supabase
    }
  }

  // 2. Tenta Edge Function do Supabase (reserva em nuvem com Gemini + NVIDIA)
  try {
    const { data, error } = await supabase.functions.invoke('especialista-autopecas', {
      body: payloadBase,
    });
    if (!error && data?.ok) {
      const web: FonteWebResultado[] = data.fontes_web || [];
      const textoFinal =
        data.resposta && data.provedor !== 'local'
          ? data.resposta
          : construirRespostaLocalFallback({
              pergunta,
              segmento,
              estoque,
              repositorio,
              web,
              aviso: data.aviso,
            });
      return {
        id: crypto.randomUUID ? crypto.randomUUID() : `msg-${Date.now()}`,
        role: 'assistant',
        content: textoFinal,
        segmento,
        modelo: data.modelo || 'edge-gemini',
        provedor: data.provedor || 'gemini',
        auxiliar_utilizado: Boolean(data.auxiliar_utilizado),
        google_search_utilizado: Boolean(data.google_search_utilizado),
        modo_execucao: data.modo_execucao,
        motivo_roteamento: data.motivo_roteamento,
        aviso: data.aviso,
        fontes_estoque: estoque,
        fontes_repositorio: repositorio,
        fontes_web: web,
        created_at: new Date().toISOString(),
      };
    }
  } catch {
    // Segue para resposta estruturada local
  }

  // 3. Fallback local estruturado (nunca deixa o vendedor na mão)
  const aviso =
    config.gemini_api_key || config.nvidia_api_key
      ? 'Servidor Oracle e Edge Function temporariamente indisponíveis. Exibindo dados diretos do estoque e catálogos.'
      : 'Configure GEMINI_API_KEY e NVIDIA_API_KEY nos Secrets do Supabase e no servidor Oracle para ativar o Gemini Coordenador + NVIDIA Auxiliar.';

  return {
    id: crypto.randomUUID ? crypto.randomUUID() : `msg-${Date.now()}`,
    role: 'assistant',
    content: construirRespostaLocalFallback({
      pergunta,
      segmento,
      estoque,
      repositorio,
      aviso,
    }),
    segmento,
    modelo: 'consulta-local',
    provedor: 'local',
    aviso,
    fontes_estoque: estoque,
    fontes_repositorio: repositorio,
    fontes_web: [],
    created_at: new Date().toISOString(),
  };
}

export function normalizarCodigosEquivalentes(codigos: string[]): string[] {
  const vistos = new Set<string>();
  const out: string[] = [];
  for (const raw of codigos) {
    const limpo = String(raw || '')
      .replace(/[^A-Za-z0-9./-]/g, '')
      .toUpperCase()
      .replace(/^[.,;/-]+|[.,;/-]+$/g, '');
    if (limpo.length < 3 || vistos.has(limpo)) continue;
    vistos.add(limpo);
    out.push(limpo.slice(0, 30));
    if (out.length >= 10) break;
  }
  return out;
}

export function normalizarDadosPesquisaPeca(raw: any): DadosPesquisaPecaInternet {
  if (!raw || typeof raw !== 'object') return { ...DADOS_PESQUISA_VAZIOS };
  const equiv = Array.isArray(raw.codigos_equivalentes)
    ? raw.codigos_equivalentes.map((c: unknown) => String(c || '').trim()).filter(Boolean).slice(0, 14)
    : [];
  const limposBase = Array.isArray(raw.codigos_limpos)
    ? raw.codigos_limpos.map((c: unknown) => String(c || '').trim()).filter(Boolean)
    : [];
  const extraidosDeEquiv = equiv.map((e: string) => {
    const partes = e.split(/\s+/);
    return partes[partes.length - 1] || '';
  });
  const ncmDigits = String(raw.ncm || '').replace(/\D/g, '');
  const perguntas = Array.isArray(raw.perguntas_confirmacao)
    ? raw.perguntas_confirmacao.map((p: unknown) => String(p || '').trim()).filter(Boolean).slice(0, 3)
    : [];
  return {
    nome: String(raw.nome || '').trim(),
    marca: String(raw.marca || '').trim(),
    categoria: String(raw.categoria || '').trim(),
    tipo_veiculo: String(raw.tipo_veiculo || '').trim(),
    aplicacao: String(raw.aplicacao || '').trim(),
    ncm: ncmDigits.length >= 8 ? ncmDigits.slice(0, 8) : '',
    codigos_equivalentes: equiv,
    codigos_limpos: normalizarCodigosEquivalentes([...limposBase, ...extraidosDeEquiv]),
    dica_venda: String(raw.dica_venda || '').trim(),
    perguntas_confirmacao: perguntas,
  };
}

export async function buscarEstoquePorCodigosEquivalentes(params: {
  codigos: string[];
  termoFallback?: string;
  segmento?: SegmentoPeca;
}): Promise<ItemEstoqueEncontrado[]> {
  const codigos = normalizarCodigosEquivalentes(params.codigos);
  const segmento = params.segmento || 'Todos';
  const porId = new Map<string, ItemEstoqueEncontrado>();
  const chavesSemId = new Set<string>();

  const adicionar = (item: ItemEstoqueEncontrado) => {
    if (item.id) {
      if (!porId.has(item.id)) porId.set(item.id, item);
      return;
    }
    const chave = `${item.codigo_fabrica || ''}|${item.codigo || ''}|${item.nome || ''}`;
    if (!chavesSemId.has(chave)) {
      chavesSemId.add(chave);
      porId.set(chave, item);
    }
  };

  if (codigos.length > 0) {
    try {
      const orClauses: string[] = [];
      for (const cod of codigos) {
        const esc = cod.replace(/[%,()]/g, '');
        if (esc.length < 3) continue;
        orClauses.push(
          `codigo_fabrica.ilike.%${esc}%,codigo.ilike.%${esc}%,aplicacao.ilike.%${esc}%,nome.ilike.%${esc}%`,
        );
      }
      if (orClauses.length > 0) {
        const { data, error } = await (supabase as any)
          .from('produtos')
          .select('id, codigo, codigo_fabrica, codigo_interno, nome, marca, aplicacao, categoria, tipo_veiculo, ncm, preco_venda, estoque_total, localizacao')
          .or(orClauses.join(','))
          .limit(20);
        if (!error && Array.isArray(data)) {
          for (const row of data) adicionar(row);
        }
      }
    } catch {
      // segue para fallback textual se query falhar
    }
  }

  if (porId.size === 0 && params.termoFallback?.trim()) {
    const complementares = await buscarEstoqueLocalSupabase(params.termoFallback, segmento);
    for (const row of complementares) adicionar(row);
  }

  const codsNorm = codigos.map((c) => c.replace(/[^A-Z0-9]/g, ''));
  return Array.from(porId.values())
    .sort((a, b) => {
      const scoreItem = (it: ItemEstoqueEncontrado) => {
        const codCampo = `${it.codigo_fabrica || ''} ${it.codigo || ''}`.toUpperCase().replace(/[^A-Z0-9]/g, '');
        const appCampo = `${it.aplicacao || ''} ${it.nome || ''}`.toUpperCase().replace(/[^A-Z0-9]/g, '');
        let s = 0;
        for (const cn of codsNorm) {
          if (cn.length >= 3 && codCampo.includes(cn)) s += 10;
          else if (cn.length >= 3 && appCampo.includes(cn)) s += 4;
        }
        if ((it.estoque_total ?? 0) > 0) s += 2;
        return s;
      };
      return scoreItem(b) - scoreItem(a);
    })
    .slice(0, 12);
}

export async function pesquisarPecaNaInternet(params: {
  codigo?: string;
  nome?: string;
  marca?: string;
  veiculo?: string;
  ano?: string | number;
  necessidade?: string;
  segmento?: SegmentoPeca;
  modo_busca?: 'cadastro' | 'venda';
  signal?: AbortSignal;
}): Promise<ResultadoPesquisaPecaInternet> {
  const config = await carregarConfigEspecialista().catch(() => DEFAULT_CONFIG_ESPECIALISTA);
  const segmento: SegmentoPeca = params.segmento || 'Todos';
  const payload = {
    codigo: (params.codigo || '').trim(),
    nome: (params.nome || '').trim(),
    marca: (params.marca || '').trim(),
    veiculo: (params.veiculo || '').trim(),
    ano: params.ano !== undefined && params.ano !== null ? String(params.ano).trim() : '',
    necessidade: (params.necessidade || '').trim(),
    segmento,
    modo_busca: params.modo_busca || 'cadastro',
  };

  let respostaIA: {
    ok: boolean;
    provedor?: string;
    modelo?: string;
    google_search_utilizado?: boolean;
    dados: DadosPesquisaPecaInternet;
    fontes_web: FonteWebResultado[];
    erro?: string;
  } | null = null;

  // 1. Tenta ponte Oracle (Gemini com Google Search Grounding + fallback NVIDIA)
  const pyUrl = (config.python_server_url || '').trim().replace(/\/+$/, '');
  if (pyUrl && !params.signal?.aborted) {
    try {
      const headers = await getBridgeAuthHeaders();
      const timeoutSignal = AbortSignal.timeout(45000);
      const signal = params.signal ? AbortSignal.any([params.signal, timeoutSignal]) : timeoutSignal;
      const resp = await fetch(`${pyUrl}/pesquisar-peca`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal,
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data?.ok) {
          respostaIA = {
            ok: true,
            provedor: data.provedor,
            modelo: data.modelo,
            google_search_utilizado: Boolean(data.google_search_utilizado),
            dados: normalizarDadosPesquisaPeca(data.dados),
            fontes_web: Array.isArray(data.fontes_web) ? data.fontes_web : [],
          };
        }
      }
    } catch (err) {
      if (params.signal?.aborted) throw err;
      // cai para Edge Function em nuvem
    }
  }

  // 2. Fallback em nuvem: Edge Function especialista-autopecas (modo cadastro)
  if (!respostaIA && !params.signal?.aborted) {
    try {
      const { data, error } = await supabase.functions.invoke('especialista-autopecas', {
        body: { modo: 'cadastro', ...payload },
        signal: params.signal,
      });
      if (!error && data?.ok) {
        respostaIA = {
          ok: true,
          provedor: data.provedor,
          modelo: data.modelo,
          google_search_utilizado: Boolean(data.google_search_utilizado),
          dados: normalizarDadosPesquisaPeca(data.dados),
          fontes_web: Array.isArray(data.fontes_web) ? data.fontes_web : [],
        };
      } else if (data?.erro) {
        respostaIA = {
          ok: false,
          dados: { ...DADOS_PESQUISA_VAZIOS },
          fontes_web: Array.isArray(data.fontes_web) ? data.fontes_web : [],
          erro: String(data.erro),
        };
      }
    } catch (err) {
      if (params.signal?.aborted) throw err;
    }
  }

  const dadosFinais = respostaIA?.dados || { ...DADOS_PESQUISA_VAZIOS };
  const codigosParaEstoque = normalizarCodigosEquivalentes([
    ...(payload.codigo ? [payload.codigo] : []),
    ...dadosFinais.codigos_limpos,
  ]);
  const termoFallback = [payload.veiculo, payload.necessidade, payload.nome].filter(Boolean).join(' ').trim();
  const equivalentesNoEstoque = params.signal?.aborted
    ? []
    : await buscarEstoquePorCodigosEquivalentes({
        codigos: codigosParaEstoque,
        termoFallback: termoFallback || undefined,
        segmento,
      });

  if (respostaIA?.ok) {
    return {
      ...respostaIA,
      equivalentesNoEstoque,
    };
  }

  return {
    ok: false,
    dados: dadosFinais,
    fontes_web: respostaIA?.fontes_web || [],
    equivalentesNoEstoque,
    erro: respostaIA?.erro || 'Não foi possível consultar a internet via IA agora. Verifique a conexão com o servidor.',
  };
}

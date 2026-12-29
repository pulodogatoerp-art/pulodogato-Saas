import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";

const GEMINI_URL = "https://generativelanguage.googleapis.com/v1/interactions";
const GEMINI_BETA_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const DEFAULT_GEMINI_MODEL = "gemini-helium";
const NVIDIA_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const DEFAULT_NVIDIA_MODEL = "meta/llama-3.3-70b-instruct";

const SYSTEM_INSTRUCTION = `Especialista Sênior de Autopeças PULO DO GATO (Carros, Motos, Caminhões/Diesel, Agrícola).
Seja direto, técnico e econômico (máx. ~160 palavras em pt-BR de balcão).
Domínio: Carro (motor/8V-16V/câmbio/ar/ABS/corte de ano), Moto (cc/carb-inj/passo corrente 428-520/JASO MA2-MB), Caminhão (Euro 3/5/6/Arla/pneumático APU/separador/chassi), Agrícola (filtros prim+sec/hidráulico/UTTO-TO4/Kevlar/TDP/nº série).
Regras:
- Estoque e preço SOMENTE de [ESTOQUE]; nunca invente.
- Quando disponível, pesquise na internet (Google Search) para confirmar aplicação, anos de corte, NCM e códigos equivalentes de outras marcas (OEM e aftermarket confiáveis).
- Se houver [BOLETIM AUXILIAR], consolide e descarte códigos duvidosos.
- Formato curto: 1) Peça/Aplicação 2) Estoque 3) Equivalentes/NCM 4) Conferência obrigatória.`;

const PESQUISA_PECA_SYSTEM_INSTRUCTION = `Especialista Sênior de Catálogo de Autopeças no Brasil (Carros, Motos, Caminhões/Diesel, Agrícola).
Pesquise na internet (Google Search quando disponível) catálogos de fabricantes e distribuidores brasileiros (Tecfil, Mann, Fram, Wega, Mahle, Cobreq, Fras-le, SYL, Fremax, Nakata, Cofap, Bosch, NGK, Gates, Dayco, SKF, Donaldson, Fleetguard, Wabco, Knorr, montadoras OEM).
Responda EXCLUSIVAMENTE com JSON válido (sem markdown extra, sem comentários) seguindo este formato exato:
{
  "nome": "Nome técnico comercial limpo da peça em pt-BR",
  "marca": "Fabricante principal da referência informada (ou marca sugerida)",
  "categoria": "Filtros|Freios|Suspensão|Motor|Arrefecimento|Elétrica|Transmissão|Direção|Escapamento|Acessórios",
  "tipo_veiculo": "Carro|Moto|Pesado|Agrícola",
  "aplicacao": "Lista resumida e fiel de montadoras, modelos, anos e motores",
  "ncm": "8 dígitos numéricos",
  "codigos_equivalentes": ["TECFIL PSL55", "MANN W712/75", "FRAM PH5949", "OEM GM 93316245"],
  "codigos_limpos": ["PSL55", "W712/75", "PH5949", "93316245"],
  "dica_venda": "Conferência obrigatória de balcão (corte de ano/motor/ABS/câmbio) + sugestão de item complementar para venda casada",
  "perguntas_confirmacao": ["Pergunta objetiva curta caso falte motor/ano/versão"]
}
Regras críticas:
- Nunca invente códigos equivalentes: inclua apenas códigos confirmados para a mesma peça/aplicação.
- Em "codigos_limpos", coloque apenas os códigos curtos (sem nome da marca) para busca cruzada no estoque.
- NCM deve conter exatamente 8 dígitos numéricos (ou string vazia se incerto).`;

const CATEGORIAS_VALIDAS = [
  "Filtros", "Freios", "Suspensão", "Motor", "Arrefecimento",
  "Elétrica", "Transmissão", "Direção", "Escapamento", "Acessórios",
];
const TIPOS_VEICULO_VALIDOS = new Set(["Carro", "Moto", "Pesado", "Agrícola"]);

const AUXILIAR_NVIDIA_INSTRUCTION = `Auxiliar Técnico de Autopeças (relatório curto para o Administrador Gemini).
Responda em no máximo 6 linhas telegráficas (pt-BR), sem repetir a pergunta e sem inventar estoque/preço:
- Equivalentes OEM/aftermarket confiáveis (se aplicável)
- Cortes de ano/motor/câmbio/ABS/Euro/nº série
- 1 alerta crítico de devolução no balcão`;

const TERMOS_AUXILIAR = [
  "equivalente", "similar", "paralelo", "oem", "cross", "ncm",
  "substitut", "compativel", "compatível", "codigo", "código",
  "chassi", "euro", "tdp", "utto", "serie", "série", "corte",
];

function decidirAcionarAuxiliar(
  pergunta: string,
  segmento: string,
  estoque: any[],
  repositorio: any[],
  webItens: any[],
  modoAuxiliar: string,
): { acionar: boolean; motivo: string } {
  const modo = (modoAuxiliar || "auto").trim().toLowerCase();
  if (modo === "sempre") return { acionar: true, motivo: "Modo Sempre Complementar ativado" };
  if (modo === "nunca") return { acionar: false, motivo: "Modo somente Administrador (0 tokens no Auxiliar)" };
  if (estoque.length === 0) return { acionar: true, motivo: "Sem item no estoque — Auxiliar levantou equivalências" };
  if (segmento === "Pesado" || segmento === "Agrícola") {
    return { acionar: true, motivo: "Linha técnica (Pesado/Agrícola) — análise complementar" };
  }
  if (repositorio.length > 0 || webItens.length >= 2) {
    return { acionar: true, motivo: "Auxiliar resumiu Web/PDFs sem duplicar no Administrador" };
  }
  const qLow = pergunta.toLowerCase();
  if (TERMOS_AUXILIAR.some((t) => qLow.includes(t))) {
    return { acionar: true, motivo: "Consulta de equivalência/código — análise complementar" };
  }
  return { acionar: false, motivo: "Estoque localizado — somente Administrador Gemini (0 tokens no Auxiliar)" };
}

function stripTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

async function searchDuckDuckGo(query: string, limit = 5) {
  try {
    const res = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36",
        "Accept-Language": "pt-BR,pt;q=0.9",
      },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const links = [...html.matchAll(/<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
    const snips = [...html.matchAll(/<(?:a|div)[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/gi)];
    const out: Array<{ titulo: string; url: string; resumo: string }> = [];
    for (let i = 0; i < Math.min(limit, links.length); i++) {
      let href = links[i][1];
      if (href.includes("uddg=")) {
        try {
          const u = new URL(href.startsWith("http") ? href : `https://duckduckgo.com${href}`);
          const uddg = u.searchParams.get("uddg");
          if (uddg) href = uddg;
        } catch { /* keep href */ }
      }
      const titulo = stripTags(links[i][2]);
      const resumo = snips[i] ? stripTags(snips[i][1]) : "";
      if (titulo) out.push({ titulo, url: href, resumo });
    }
    return out;
  } catch {
    return [];
  }
}

function montarContexto(
  segmento: string,
  estoque: any[],
  repositorio: any[],
  webItens: Array<{ titulo: string; url: string; resumo: string }>,
  n8nData: unknown,
  opts: { incluirEstoque: boolean; incluirWebEPdfs: boolean },
): string {
  const blocos: string[] = [`[SEG]: ${segmento || "Todos"}`];

  if (opts.incluirEstoque) {
    if (estoque.length > 0) {
      blocos.push(
        "[ESTOQUE]\n" +
          estoque
            .slice(0, 5)
            .map((p: any) => {
              const ref = p.codigo_fabrica || p.codigo || "—";
              const aplic = String(p.aplicacao || "—").slice(0, 80);
              return `- ${p.nome}|${ref}|${p.marca || "—"}|${aplic}|Est:${p.estoque_total ?? 0}|R$${p.preco_venda ?? 0}`;
            })
            .join("\n"),
      );
    } else {
      blocos.push("[ESTOQUE]\nSem item exato.");
    }
  }

  if (opts.incluirWebEPdfs) {
    if (repositorio.length > 0) {
      blocos.push(
        "[PDFS]\n" +
          repositorio
            .slice(0, 2)
            .map((r: any) => `- [${r.titulo || "PDF"}]: ${String(r.trecho || "").slice(0, 320)}`)
            .join("\n"),
      );
    }
    if (webItens.length > 0) {
      blocos.push(
        "[WEB]\n" +
          webItens
            .slice(0, 3)
            .map((w) => `- ${w.titulo.slice(0, 70)}: ${w.resumo.slice(0, 160)}`)
            .join("\n"),
      );
    }
    if (n8nData) {
      blocos.push(`[N8N]\n${JSON.stringify(n8nData).slice(0, 600)}`);
    }
  }

  return blocos.join("\n\n");
}

function extractGeminiText(data: any): string {
  if (!data || typeof data !== "object") return "";
  if (Array.isArray(data.steps)) {
    const trailingTexts: string[] = [];
    for (let i = data.steps.length - 1; i >= 0; i--) {
      const step = data.steps[i];
      if (step?.type === "model_output" && Array.isArray(step.content)) {
        const partTexts = step.content
          .filter((c: any) => c?.type === "text" && typeof c.text === "string")
          .map((c: any) => c.text);
        if (partTexts.length > 0) trailingTexts.unshift(partTexts.join(""));
      } else if (trailingTexts.length > 0) {
        break;
      }
    }
    const joined = trailingTexts.join("\n").trim();
    if (joined) return joined;
  }
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }
  if (Array.isArray(data.outputs)) {
    const last = data.outputs[data.outputs.length - 1];
    if (typeof last?.text === "string" && last.text.trim()) return last.text.trim();
  }
  return "";
}

type FonteWeb = { titulo: string; url: string; resumo: string };

function extractGeminiCitations(data: any, limite = 8): FonteWeb[] {
  const out: FonteWeb[] = [];
  const seen = new Set<string>();
  if (!data || !Array.isArray(data.steps)) return out;
  for (const step of data.steps) {
    if (step?.type !== "model_output" || !Array.isArray(step.content)) continue;
    for (const part of step.content) {
      if (!Array.isArray(part?.annotations)) continue;
      for (const ann of part.annotations) {
        if (ann?.type !== "url_citation") continue;
        const url = String(ann.url || "").trim();
        if (!url || !/^https?:\/\//i.test(url) || seen.has(url)) continue;
        seen.add(url);
        let host = url;
        try { host = new URL(url).hostname; } catch { /* keep */ }
        const titulo = String(ann.title || host).trim().slice(0, 120);
        out.push({ titulo, url, resumo: "Fonte consultada via Google Search" });
        if (out.length >= limite) return out;
      }
    }
  }
  return out;
}

function mesclarFontesWeb(a: FonteWeb[], b: FonteWeb[], limite = 8): FonteWeb[] {
  const out: FonteWeb[] = [];
  const seen = new Set<string>();
  for (const item of [...a, ...b]) {
    const url = String(item?.url || "").trim();
    if (!url || !/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    out.push({
      titulo: String(item.titulo || url).trim().slice(0, 120),
      url,
      resumo: String(item.resumo || "").trim().slice(0, 240),
    });
    if (out.length >= limite) break;
  }
  return out;
}

function extrairCodigoCurto(entrada: string): string {
  const limpo = entrada.replace(/\s+/g, " ").trim();
  if (!limpo) return "";
  const partes = limpo.split(" ");
  const cand = partes[partes.length - 1].replace(/^[.,;()[\]]+|[.,;()[\]]+$/g, "");
  if (cand.length >= 3 && /\d/.test(cand)) return cand.toUpperCase();
  if (partes.length === 1 && cand.length >= 3) return cand.toUpperCase();
  return "";
}

function normalizarCategoriaPeca(valor: unknown): string {
  const txt = String(valor || "").trim();
  if (!txt) return "";
  const low = txt.toLowerCase();
  for (const c of CATEGORIAS_VALIDAS) if (c.toLowerCase() === low) return c;
  for (const c of CATEGORIAS_VALIDAS) if (low.includes(c.toLowerCase().slice(0, 5))) return c;
  return txt.slice(0, 40);
}

function normalizarTipoVeiculo(valor: unknown): string {
  const txt = String(valor || "").trim();
  if (!txt) return "";
  if (TIPOS_VEICULO_VALIDOS.has(txt)) return txt;
  const low = txt.toLowerCase();
  if (/moto|scooter|cilindrada/.test(low)) return "Moto";
  if (/pesad|caminh|diesel|carreta|onibus|ônibus|scania|volvo/.test(low)) return "Pesado";
  if (/agri|trator|colheit|pulveriz|john deere|massey|valtra|case/.test(low)) return "Agrícola";
  if (/carro|leve|passeio|utilit/.test(low)) return "Carro";
  return "";
}

function extrairJsonPesquisaPeca(texto: string) {
  let bruto = String(texto || "").trim();
  bruto = bruto.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let raw: Record<string, any> = {};
  const ini = bruto.indexOf("{");
  const fim = bruto.lastIndexOf("}");
  if (ini >= 0 && fim > ini) {
    try {
      const parsed = JSON.parse(bruto.slice(ini, fim + 1));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) raw = parsed;
    } catch { raw = {}; }
  }

  const codigosEquivalentes: string[] = [];
  const seenEq = new Set<string>();
  if (Array.isArray(raw.codigos_equivalentes)) {
    for (const item of raw.codigos_equivalentes) {
      const s = String(item || "").replace(/\s+/g, " ").trim();
      if (s.length < 2) continue;
      const k = s.toUpperCase();
      if (seenEq.has(k)) continue;
      seenEq.add(k);
      codigosEquivalentes.push(s.slice(0, 60));
      if (codigosEquivalentes.length >= 14) break;
    }
  }

  const candidatosLimpos: string[] = [
    ...(Array.isArray(raw.codigos_limpos) ? raw.codigos_limpos.map((c: unknown) => String(c || "")) : []),
    ...codigosEquivalentes.map(extrairCodigoCurto),
  ];
  const codigosLimpos: string[] = [];
  const seenLimpos = new Set<string>();
  for (const cand of candidatosLimpos) {
    const c = cand.replace(/[^A-Za-z0-9./-]/g, "").toUpperCase().replace(/^[.,;/-]+|[.,;/-]+$/g, "");
    if (c.length < 3 || seenLimpos.has(c)) continue;
    seenLimpos.add(c);
    codigosLimpos.push(c.slice(0, 30));
    if (codigosLimpos.length >= 16) break;
  }

  const ncmDigits = String(raw.ncm || "").replace(/\D/g, "");
  const perguntas: string[] = [];
  if (Array.isArray(raw.perguntas_confirmacao)) {
    for (const p of raw.perguntas_confirmacao) {
      const s = String(p || "").trim();
      if (s && !perguntas.includes(s)) perguntas.push(s.slice(0, 180));
      if (perguntas.length >= 3) break;
    }
  }

  return {
    nome: String(raw.nome || "").trim().slice(0, 140),
    marca: String(raw.marca || "").trim().slice(0, 60),
    categoria: normalizarCategoriaPeca(raw.categoria),
    tipo_veiculo: normalizarTipoVeiculo(raw.tipo_veiculo),
    aplicacao: String(raw.aplicacao || "").trim().slice(0, 500),
    ncm: ncmDigits.length >= 8 ? ncmDigits.slice(0, 8) : "",
    codigos_equivalentes: codigosEquivalentes,
    codigos_limpos: codigosLimpos,
    dica_venda: String(raw.dica_venda || "").trim().slice(0, 450),
    perguntas_confirmacao: perguntas,
  };
}

async function chamarGemini(
  pergunta: string,
  contexto: string,
  geminiKey: string,
  geminiModel: string,
  historico: any[],
  opts?: { usarGoogleSearch?: boolean; systemInstructionOverride?: string; temperature?: number },
): Promise<{ text: string; fontesWeb: FonteWeb[] }> {
  const partes: string[] = [];
  if (Array.isArray(historico) && historico.length > 0) {
    const linhasHist = historico
      .slice(-2)
      .map((h: any) => {
        const papel = h?.role === "assistant" ? "A" : "V";
        const content = String(h?.content || "").trim();
        return content ? `${papel}: ${content.slice(0, 220)}` : "";
      })
      .filter(Boolean);
    if (linhasHist.length > 0) {
      partes.push(`[HISTÓRICO]\n${linhasHist.join("\n")}`);
    }
  }
  if (contexto) partes.push(contexto);
  partes.push(`[PERGUNTA]\n${pergunta}`);

  const baseBody = {
    model: geminiModel || DEFAULT_GEMINI_MODEL,
    system_instruction: opts?.systemInstructionOverride || SYSTEM_INSTRUCTION,
    input: partes.join("\n\n"),
    store: false,
    generation_config: { thinking_level: "low", temperature: opts?.temperature ?? 0.2 },
  };

  const fazerCall = async (url: string, incluirSearch: boolean, betaHeader = false) => {
    const headers: Record<string, string> = {
      "x-goog-api-key": geminiKey,
      "Content-Type": "application/json",
    };
    if (betaHeader) headers["Api-Revision"] = "2026-05-20";
    const body = incluirSearch ? { ...baseBody, tools: [{ type: "google_search" }] } : baseBody;
    return await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(35000),
    });
  };

  const usarSearch = Boolean(opts?.usarGoogleSearch);
  let aiRes = await fazerCall(GEMINI_URL, usarSearch);
  if (!aiRes.ok && aiRes.status === 400 && usarSearch) {
    aiRes = await fazerCall(GEMINI_BETA_URL, true, true);
    if (!aiRes.ok && aiRes.status === 400) {
      aiRes = await fazerCall(GEMINI_URL, false);
    }
  }

  if (!aiRes.ok) {
    throw new Error(`Gemini HTTP ${aiRes.status}`);
  }
  const aiData = await aiRes.json();
  const text = extractGeminiText(aiData);
  if (!text) throw new Error("Resposta vazia do Gemini");
  return { text, fontesWeb: extractGeminiCitations(aiData) };
}

async function chamarNvidia(
  messages: Array<{ role: string; content: string }>,
  nvidiaKey: string,
  nvidiaModel: string,
  opts?: { timeoutMs?: number; maxTokens?: number; temperature?: number },
): Promise<string> {
  const aiRes = await fetch(NVIDIA_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${nvidiaKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: nvidiaModel || DEFAULT_NVIDIA_MODEL,
      messages,
      temperature: opts?.temperature ?? 0.2,
      max_tokens: opts?.maxTokens ?? 900,
    }),
    signal: AbortSignal.timeout(opts?.timeoutMs ?? 30000),
  });

  if (!aiRes.ok) {
    throw new Error(`NVIDIA HTTP ${aiRes.status}`);
  }
  const aiData = await aiRes.json();
  const content = aiData?.choices?.[0]?.message?.content;
  const text = typeof content === "string" ? content.trim() : "";
  if (!text) throw new Error("Resposta vazia da NVIDIA");
  return text;
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  const jsonResp = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonResp({ ok: false, erro: "Método não permitido" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return jsonResp({ ok: false, erro: "Não autenticado" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!;
    const client = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await client.auth.getUser();
    if (!user) return jsonResp({ ok: false, erro: "Sessão inválida" }, 401);

    const body = await req.json();
    const modoApi = String(body.modo || "").trim().toLowerCase();
    const cfg = body.config || {};
    const geminiKey = String(Deno.env.get("GEMINI_API_KEY") || cfg.gemini_api_key || "").trim();
    const geminiModel = String(cfg.gemini_model || Deno.env.get("GEMINI_MODEL") || DEFAULT_GEMINI_MODEL).trim();
    const nvidiaKey = String(Deno.env.get("NVIDIA_API_KEY") || cfg.nvidia_api_key || "").trim();
    const nvidiaModel = String(cfg.nvidia_model || Deno.env.get("NVIDIA_MODEL") || DEFAULT_NVIDIA_MODEL).trim();

    if (modoApi === "cadastro" || modoApi === "pesquisar_peca") {
      const codigo = String(body.codigo || "").trim();
      const nome = String(body.nome || "").trim();
      const marca = String(body.marca || "").trim();
      const veiculo = String(body.veiculo || "").trim();
      const ano = String(body.ano || "").trim();
      const necessidade = String(body.necessidade || "").trim();
      const segmentoPeca = String(body.segmento || "Todos").trim();
      const modoBusca = String(body.modo_busca || "cadastro").trim().toLowerCase();
      if (![codigo, nome, marca, veiculo, ano, necessidade].some(Boolean)) {
        return jsonResp({ ok: false, erro: "Informe código, nome da peça ou veículo/necessidade." }, 400);
      }

      const linhas = [`Objetivo: ${modoBusca === "cadastro" ? "cadastro técnico e equivalências" : "busca ativa e ajuda na venda no balcão"}`];
      if (segmentoPeca && segmentoPeca !== "Todos") linhas.push(`Segmento: ${segmentoPeca}`);
      if (codigo) linhas.push(`Código / Referência: ${codigo}`);
      if (marca) linhas.push(`Marca: ${marca}`);
      if (nome) linhas.push(`Peça / Descrição: ${nome}`);
      if (veiculo) linhas.push(`Veículo / Modelo / Motor: ${veiculo}`);
      if (ano) linhas.push(`Ano: ${ano}`);
      if (necessidade) linhas.push(`Necessidade do cliente: ${necessidade}`);
      const promptUsuario = linhas.join("\n");
      const queryDdg = [codigo, marca, nome, veiculo, ano, necessidade, "aplicação equivalente NCM autopeça"].filter(Boolean).join(" ");

      if (geminiKey) {
        try {
          const { text, fontesWeb } = await chamarGemini(
            promptUsuario,
            "",
            geminiKey,
            geminiModel,
            [],
            { usarGoogleSearch: true, systemInstructionOverride: PESQUISA_PECA_SYSTEM_INSTRUCTION, temperature: 0.15 },
          );
          const dados = extrairJsonPesquisaPeca(text);
          const fontes = fontesWeb.length > 0 ? fontesWeb : await searchDuckDuckGo(queryDdg, 5);
          if (dados.nome || dados.aplicacao || dados.codigos_equivalentes.length > 0 || dados.dica_venda) {
            return jsonResp({
              ok: true,
              provedor: "gemini",
              modelo: geminiModel,
              google_search_utilizado: fontesWeb.length > 0,
              dados,
              fontes_web: mesclarFontesWeb(fontes, [], 8),
            });
          }
        } catch {
          // tenta fallback NVIDIA
        }
      }

      const ddgItens = await searchDuckDuckGo(queryDdg, 6);
      if (nvidiaKey) {
        const ctxWeb = ddgItens.length > 0
          ? "[WEB]\n" + ddgItens.slice(0, 5).map((w) => `- ${w.titulo.slice(0, 80)}: ${w.resumo.slice(0, 200)}`).join("\n")
          : "";
        try {
          const textNv = await chamarNvidia(
            [
              { role: "system", content: PESQUISA_PECA_SYSTEM_INSTRUCTION },
              { role: "user", content: `${ctxWeb}\n\n[PERGUNTA]\n${promptUsuario}`.trim() },
            ],
            nvidiaKey,
            nvidiaModel,
            { timeoutMs: 30000, maxTokens: 700, temperature: 0.15 },
          );
          return jsonResp({
            ok: true,
            provedor: "nvidia",
            modelo: nvidiaModel,
            google_search_utilizado: false,
            dados: extrairJsonPesquisaPeca(textNv),
            fontes_web: mesclarFontesWeb(ddgItens, [], 6),
          });
        } catch {
          // cai para erro abaixo
        }
      }
      return jsonResp({
        ok: false,
        erro: "Não foi possível consultar os agentes de IA agora.",
        fontes_web: ddgItens,
      }, 422);
    }

    const pergunta = String(body.pergunta || "").trim();
    const segmento = String(body.segmento || "Todos");
    const estoque = Array.isArray(body.fontes_estoque) ? body.fontes_estoque : [];
    const repositorio = Array.isArray(body.repositorio_trechos) ? body.repositorio_trechos : [];
    const historico = Array.isArray(body.historico) ? body.historico : [];
    const buscarWeb = body.buscar_web !== false;
    const modoAuxiliar = String(
      body.modo_auxiliar ||
        cfg.modo_auxiliar ||
        (body.usar_auxiliar || cfg.usar_auxiliar_nvidia ? "sempre" : "auto"),
    ).trim().toLowerCase();

    if (!pergunta) return jsonResp({ ok: false, erro: "Pergunta obrigatória" }, 400);

    const provedor = String(cfg.provedor || Deno.env.get("AI_PROVIDER") || "gemini").trim().toLowerCase();
    const webItens = buscarWeb && !(provedor === "gemini" && geminiKey && (modoAuxiliar === "nunca" || !nvidiaKey))
      ? await searchDuckDuckGo(`${pergunta} ${segmento === "Todos" ? "" : segmento} autopeça aplicação equivalente`, 5)
      : [];

    let n8nData: unknown = null;
    const n8nUrl = String(cfg.n8n_webhook_url || Deno.env.get("N8N_WEBHOOK_URL") || "").trim();
    if (n8nUrl.startsWith("http")) {
      try {
        const n8nRes = await fetch(n8nUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pergunta, segmento }),
          signal: AbortSignal.timeout(7000),
        });
        if (n8nRes.ok) n8nData = await n8nRes.json().catch(() => null);
      } catch { /* optional */ }
    }

    const contextoCompleto = montarContexto(segmento, estoque, repositorio, webItens, n8nData, {
      incluirEstoque: true,
      incluirWebEPdfs: true,
    });

    const montarMensagensNvidia = (ctx: string) => [
      { role: "system", content: SYSTEM_INSTRUCTION },
      ...historico.slice(-2).map((m: any) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: String(m.content || "").slice(0, 220),
      })),
      { role: "user", content: `${ctx}\n\n[PERGUNTA]\n${pergunta}` },
    ];

    // Fluxo principal: Gemini Administrador (+ NVIDIA Auxiliar complementar econômico + fallback)
    if (provedor === "gemini") {
      if (geminiKey) {
        const { acionar, motivo } = decidirAcionarAuxiliar(
          pergunta,
          segmento,
          estoque,
          repositorio,
          webItens,
          modoAuxiliar,
        );
        let parecerAuxiliar = "";
        if (acionar && nvidiaKey) {
          const contextoAux = montarContexto(segmento, estoque, repositorio, webItens, n8nData, {
            incluirEstoque: false,
            incluirWebEPdfs: true,
          });
          try {
            parecerAuxiliar = await chamarNvidia(
              [
                { role: "system", content: AUXILIAR_NVIDIA_INSTRUCTION },
                { role: "user", content: `${contextoAux}\n\n[PERGUNTA]\n${pergunta}` },
              ],
              nvidiaKey,
              nvidiaModel,
              { timeoutMs: 20000, maxTokens: 260, temperature: 0.15 },
            );
          } catch {
            parecerAuxiliar = "";
          }
        }

        const contextoAdmin = parecerAuxiliar
          ? `${montarContexto(segmento, estoque, repositorio, webItens, n8nData, {
              incluirEstoque: true,
              incluirWebEPdfs: false,
            })}\n\n[BOLETIM AUXILIAR]\n${parecerAuxiliar}`
          : contextoCompleto;

        try {
          const { text: resposta, fontesWeb: fontesGoogle } = await chamarGemini(
            pergunta,
            contextoAdmin,
            geminiKey,
            geminiModel,
            historico,
            { usarGoogleSearch: buscarWeb },
          );
          const auxOk = Boolean(parecerAuxiliar);
          return jsonResp({
            ok: true,
            provedor: auxOk ? "gemini+nvidia" : "gemini",
            modelo: auxOk ? `${geminiModel} + ${nvidiaModel.split("/").pop()}` : geminiModel,
            auxiliar_utilizado: auxOk,
            google_search_utilizado: fontesGoogle.length > 0,
            modo_execucao: auxOk ? "complementar" : "economico",
            motivo_roteamento: motivo,
            resposta,
            fontes_web: mesclarFontesWeb(fontesGoogle, webItens, 8),
          });
        } catch (errGem: any) {
          if (nvidiaKey) {
            try {
              const resposta = await chamarNvidia(montarMensagensNvidia(contextoCompleto), nvidiaKey, nvidiaModel);
              return jsonResp({
                ok: true,
                provedor: "nvidia",
                modelo: nvidiaModel,
                auxiliar_utilizado: false,
                modo_execucao: "fallback",
                motivo_roteamento: "Gemini indisponível — Auxiliar assumiu automaticamente",
                resposta,
                fontes_web: webItens,
                aviso: "Gemini temporariamente indisponível; respondido automaticamente pelo auxiliar NVIDIA.",
              });
            } catch {
              return jsonResp({
                ok: true,
                provedor: "local",
                modelo: "fallback-local",
                auxiliar_utilizado: false,
                modo_execucao: "local",
                resposta: "",
                fontes_web: webItens,
                aviso: "Gemini e NVIDIA temporariamente indisponíveis. Exibindo dados diretos.",
              });
            }
          }
          return jsonResp({
            ok: true,
            provedor: "local",
            modelo: "fallback-local",
            auxiliar_utilizado: false,
            modo_execucao: "local",
            resposta: "",
            fontes_web: webItens,
            aviso: errGem?.message || "Falha temporária ao consultar Gemini.",
          });
        }
      }

      if (nvidiaKey) {
        try {
          const resposta = await chamarNvidia(montarMensagensNvidia(contextoCompleto), nvidiaKey, nvidiaModel);
          return jsonResp({
            ok: true,
            provedor: "nvidia",
            modelo: nvidiaModel,
            auxiliar_utilizado: false,
            modo_execucao: "fallback",
            motivo_roteamento: "Chave Gemini ausente — Auxiliar assumiu automaticamente",
            resposta,
            fontes_web: webItens,
            aviso: "Chave Gemini ausente; respondido automaticamente pelo auxiliar NVIDIA.",
          });
        } catch {
          return jsonResp({
            ok: true,
            provedor: "local",
            modelo: "fallback-local",
            auxiliar_utilizado: false,
            modo_execucao: "local",
            resposta: "",
            fontes_web: webItens,
            aviso: "Falha ao consultar o auxiliar NVIDIA.",
          });
        }
      }

      return jsonResp({
        ok: true,
        provedor: "local",
        modelo: "consulta-direta",
        auxiliar_utilizado: false,
        modo_execucao: "local",
        resposta: "",
        fontes_web: webItens,
        aviso: "Nenhuma chave GEMINI_API_KEY ou NVIDIA_API_KEY configurada nos Secrets do servidor.",
      });
    }

    // Modo explícito NVIDIA principal + fallback Gemini
    if (nvidiaKey) {
      try {
        const resposta = await chamarNvidia(montarMensagensNvidia(contextoCompleto), nvidiaKey, nvidiaModel);
        return jsonResp({
          ok: true,
          provedor: "nvidia",
          modelo: nvidiaModel,
          auxiliar_utilizado: false,
          modo_execucao: "manual-nvidia",
          resposta,
          fontes_web: webItens,
        });
      } catch {
        if (geminiKey) {
          try {
            const { text: resposta, fontesWeb: fontesGoogle } = await chamarGemini(
              pergunta,
              contextoCompleto,
              geminiKey,
              geminiModel,
              historico,
              { usarGoogleSearch: buscarWeb },
            );
            return jsonResp({
              ok: true,
              provedor: "gemini",
              modelo: geminiModel,
              auxiliar_utilizado: false,
              google_search_utilizado: fontesGoogle.length > 0,
              modo_execucao: "fallback",
              resposta,
              fontes_web: mesclarFontesWeb(fontesGoogle, webItens, 8),
              aviso: "NVIDIA indisponível; respondido automaticamente pelo Gemini.",
            });
          } catch {
            // cai para local
          }
        }
      }
    }

    if (geminiKey) {
      try {
        const { text: resposta, fontesWeb: fontesGoogle } = await chamarGemini(
          pergunta,
          contextoCompleto,
          geminiKey,
          geminiModel,
          historico,
          { usarGoogleSearch: buscarWeb },
        );
        return jsonResp({
          ok: true,
          provedor: "gemini",
          modelo: geminiModel,
          auxiliar_utilizado: false,
          google_search_utilizado: fontesGoogle.length > 0,
          modo_execucao: "economico",
          resposta,
          fontes_web: mesclarFontesWeb(fontesGoogle, webItens, 8),
        });
      } catch {
        // cai para local
      }
    }

    return jsonResp({
      ok: true,
      provedor: "local",
      modelo: "consulta-direta",
      auxiliar_utilizado: false,
      modo_execucao: "local",
      resposta: "",
      fontes_web: webItens,
      aviso: "Chaves de IA não configuradas nos Secrets do servidor.",
    });
  } catch {
    return jsonResp({ ok: false, erro: "Erro interno ao processar a solicitação." }, 500);
  }
});

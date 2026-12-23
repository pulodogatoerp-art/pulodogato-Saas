import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";

const GEMINI_URL = "https://generativelanguage.googleapis.com/v1/interactions";
const DEFAULT_GEMINI_MODEL = "gemini-helium";
const NVIDIA_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const DEFAULT_NVIDIA_MODEL = "meta/llama-3.3-70b-instruct";

const SYSTEM_INSTRUCTION = `Especialista Sênior de Autopeças PULO DO GATO (Carros, Motos, Caminhões/Diesel, Agrícola).
Seja direto, técnico e econômico (máx. ~160 palavras em pt-BR de balcão).
Domínio: Carro (motor/8V-16V/câmbio/ar/ABS/corte de ano), Moto (cc/carb-inj/passo corrente 428-520/JASO MA2-MB), Caminhão (Euro 3/5/6/Arla/pneumático APU/separador/chassi), Agrícola (filtros prim+sec/hidráulico/UTTO-TO4/Kevlar/TDP/nº série).
Regras:
- Estoque e preço SOMENTE de [ESTOQUE]; nunca invente.
- Se houver [BOLETIM AUXILIAR], consolide e descarte códigos duvidosos.
- Formato curto: 1) Peça/Aplicação 2) Estoque 3) Equivalentes/NCM 4) Conferência obrigatória.`;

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

async function chamarGemini(
  pergunta: string,
  contexto: string,
  geminiKey: string,
  geminiModel: string,
  historico: any[],
): Promise<string> {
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
  partes.push(contexto);
  partes.push(`[PERGUNTA]\n${pergunta}`);

  const aiRes = await fetch(GEMINI_URL, {
    method: "POST",
    headers: {
      "x-goog-api-key": geminiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: geminiModel || DEFAULT_GEMINI_MODEL,
      system_instruction: SYSTEM_INSTRUCTION,
      input: partes.join("\n\n"),
      store: false,
      generation_config: { thinking_level: "low", temperature: 0.2 },
    }),
    signal: AbortSignal.timeout(35000),
  });

  if (!aiRes.ok) {
    throw new Error(`Gemini HTTP ${aiRes.status}`);
  }
  const aiData = await aiRes.json();
  const text = extractGeminiText(aiData);
  if (!text) throw new Error("Resposta vazia do Gemini");
  return text;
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
    const pergunta = String(body.pergunta || "").trim();
    const segmento = String(body.segmento || "Todos");
    const estoque = Array.isArray(body.fontes_estoque) ? body.fontes_estoque : [];
    const repositorio = Array.isArray(body.repositorio_trechos) ? body.repositorio_trechos : [];
    const historico = Array.isArray(body.historico) ? body.historico : [];
    const buscarWeb = body.buscar_web !== false;
    const cfg = body.config || {};
    const modoAuxiliar = String(
      body.modo_auxiliar ||
        cfg.modo_auxiliar ||
        (body.usar_auxiliar || cfg.usar_auxiliar_nvidia ? "sempre" : "auto"),
    ).trim().toLowerCase();

    if (!pergunta) return jsonResp({ ok: false, erro: "Pergunta obrigatória" }, 400);

    const webItens = buscarWeb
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
    const provedor = String(cfg.provedor || Deno.env.get("AI_PROVIDER") || "gemini").trim().toLowerCase();
    const geminiKey = String(Deno.env.get("GEMINI_API_KEY") || cfg.gemini_api_key || "").trim();
    const geminiModel = String(cfg.gemini_model || Deno.env.get("GEMINI_MODEL") || DEFAULT_GEMINI_MODEL).trim();
    const nvidiaKey = String(Deno.env.get("NVIDIA_API_KEY") || cfg.nvidia_api_key || "").trim();
    const nvidiaModel = String(cfg.nvidia_model || Deno.env.get("NVIDIA_MODEL") || DEFAULT_NVIDIA_MODEL).trim();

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
          const resposta = await chamarGemini(pergunta, contextoAdmin, geminiKey, geminiModel, historico);
          const auxOk = Boolean(parecerAuxiliar);
          return jsonResp({
            ok: true,
            provedor: auxOk ? "gemini+nvidia" : "gemini",
            modelo: auxOk ? `${geminiModel} + ${nvidiaModel.split("/").pop()}` : geminiModel,
            auxiliar_utilizado: auxOk,
            modo_execucao: auxOk ? "complementar" : "economico",
            motivo_roteamento: motivo,
            resposta,
            fontes_web: webItens,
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
            const resposta = await chamarGemini(pergunta, contextoCompleto, geminiKey, geminiModel, historico);
            return jsonResp({
              ok: true,
              provedor: "gemini",
              modelo: geminiModel,
              auxiliar_utilizado: false,
              modo_execucao: "fallback",
              resposta,
              fontes_web: webItens,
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
        const resposta = await chamarGemini(pergunta, contextoCompleto, geminiKey, geminiModel, historico);
        return jsonResp({
          ok: true,
          provedor: "gemini",
          modelo: geminiModel,
          auxiliar_utilizado: false,
          modo_execucao: "economico",
          resposta,
          fontes_web: webItens,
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

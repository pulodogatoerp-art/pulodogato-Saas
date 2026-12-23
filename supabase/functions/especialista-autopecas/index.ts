import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";

const GEMINI_URL = "https://generativelanguage.googleapis.com/v1/interactions";
const DEFAULT_GEMINI_MODEL = "gemini-helium";
const NVIDIA_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const DEFAULT_NVIDIA_MODEL = "meta/llama-3.3-70b-instruct";

const SYSTEM_INSTRUCTION = `Você é o Especialista Sênior em Autopeças e Engenharia de Aplicação do sistema PULO DO GATO, auxiliando vendedores no balcão em tempo real.
Domínio completo:
1. CARROS (Linha Leve): motorização, 8V/16V, câmbio manual/automático/CVT, com/sem ar, tração 4x2/4x4, freios ABS e cortes de geração.
2. MOTOS: cilindrada, carburada vs injeção, passo de corrente (428/520/525), óleo JASO MA/MA2 vs JASO MB, elétrica.
3. CAMINHÕES (Linha Pesada & Diesel): Euro 3/5/6 (Arla 32), freio pneumático (APU/secador/cuíca), separador de água, Cummins/MWM/MB/Scania/Volvo/Iveco, tração e nº chassi.
4. EQUIPAMENTOS AGRÍCOLAS: tratores, colheitadeiras, pulverizadores (John Deere, Massey, Valtra, New Holland, Case IH, Jacto, Stara); filtros primário+secundário, hidráulico, UTTO/TO-4, correias em Kevlar, rolamentos tripla vedação, cruzetas TDP e nº de série da máquina.

Regras: responda em português brasileiro prático de balcão; nunca invente estoque ou preço fora do bloco [ESTOQUE PULO DO GATO]; cite os trechos de [REPOSITÓRIO DE CATÁLOGOS / PDFS] e [PESQUISA NA INTERNET] quando presentes; entregue Peça & Aplicação, Estoque PULO DO GATO, Equivalências OEM/Aftermarket, NCM sugerido e Conferência Obrigatória.`;

const AUXILIAR_NVIDIA_INSTRUCTION = `Você é o Especialista Técnico Auxiliar de Autopeças (segunda opinião para o Coordenador Gemini).
Analise a consulta e os dados fornecidos e entregue, de forma objetiva em até ~250 palavras em português brasileiro:
1) Códigos equivalentes adicionais (OEM e aftermarket confiáveis)
2) Cortes de ano, motorização, câmbio, ABS, norma Euro ou nº de série/chassi relevantes
3) Alertas críticos que mais causam devolução no balcão
Regras: não invente estoque ou preço; sinalize claramente quando algum código depender de confirmação física ou nº de série.`;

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
      .slice(-4)
      .map((h: any) => {
        const papel = h?.role === "assistant" ? "Assistente" : "Vendedor";
        const content = String(h?.content || "").trim();
        return content ? `${papel}: ${content.slice(0, 600)}` : "";
      })
      .filter(Boolean);
    if (linhasHist.length > 0) {
      partes.push(`[HISTÓRICO RECENTE]\n${linhasHist.join("\n")}`);
    }
  }
  partes.push(contexto);
  partes.push(`[PERGUNTA DO VENDEDOR]\n${pergunta}`);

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
      max_tokens: opts?.maxTokens ?? 1400,
    }),
    signal: AbortSignal.timeout(opts?.timeoutMs ?? 35000),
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
    const ativarAuxiliar = Boolean(body.usar_auxiliar || cfg.usar_auxiliar_nvidia);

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

    const blocos: string[] = [`[SEGMENTO SELECIONADO]: ${segmento}`];
    if (estoque.length > 0) {
      blocos.push(
        "[ESTOQUE PULO DO GATO]\n" +
          estoque
            .slice(0, 10)
            .map(
              (p: any) =>
                `- ${p.nome} | Cód: ${p.codigo_fabrica || p.codigo || "—"} | Marca: ${p.marca || "—"} | Aplicação: ${p.aplicacao || "—"} | Estoque: ${p.estoque_total ?? 0} un | Preço: R$ ${p.preco_venda ?? 0}`,
            )
            .join("\n"),
      );
    } else {
      blocos.push("[ESTOQUE PULO DO GATO]\nNenhum item exato encontrado no catálogo atual.");
    }

    if (repositorio.length > 0) {
      blocos.push(
        "[REPOSITÓRIO DE CATÁLOGOS / PDFS]\n" +
          repositorio.slice(0, 4).map((r: any) => `- [${r.titulo}]: ${r.trecho}`).join("\n"),
      );
    }

    if (webItens.length > 0) {
      blocos.push(
        "[PESQUISA NA INTERNET]\n" +
          webItens.map((w) => `- ${w.titulo} (${w.url}): ${w.resumo}`).join("\n"),
      );
    }

    if (n8nData) {
      blocos.push(`[RETORNO N8N]\n${JSON.stringify(n8nData).slice(0, 1500)}`);
    }

    const contextPrompt = blocos.join("\n\n");
    const provedor = String(cfg.provedor || Deno.env.get("AI_PROVIDER") || "gemini").trim().toLowerCase();
    const geminiKey = String(Deno.env.get("GEMINI_API_KEY") || cfg.gemini_api_key || "").trim();
    const geminiModel = String(cfg.gemini_model || Deno.env.get("GEMINI_MODEL") || DEFAULT_GEMINI_MODEL).trim();
    const nvidiaKey = String(Deno.env.get("NVIDIA_API_KEY") || cfg.nvidia_api_key || "").trim();
    const nvidiaModel = String(cfg.nvidia_model || Deno.env.get("NVIDIA_MODEL") || DEFAULT_NVIDIA_MODEL).trim();

    const montarMensagensNvidia = (ctx: string) => [
      { role: "system", content: SYSTEM_INSTRUCTION },
      ...historico.slice(-6).map((m: any) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: String(m.content || ""),
      })),
      { role: "user", content: `${ctx}\n\n[PERGUNTA DO VENDEDOR]\n${pergunta}` },
    ];

    // Fluxo principal: Gemini Coordenador (+ NVIDIA Auxiliar opcional + fallback automático)
    if (provedor === "gemini") {
      if (geminiKey) {
        let parecerAuxiliar = "";
        if (ativarAuxiliar && nvidiaKey) {
          try {
            parecerAuxiliar = await chamarNvidia(
              [
                { role: "system", content: AUXILIAR_NVIDIA_INSTRUCTION },
                { role: "user", content: `${contextPrompt}\n\n[PERGUNTA DO VENDEDOR]\n${pergunta}` },
              ],
              nvidiaKey,
              nvidiaModel,
              { timeoutMs: 20000, maxTokens: 700, temperature: 0.15 },
            );
          } catch {
            parecerAuxiliar = "";
          }
        }

        const contextoCoordenador = parecerAuxiliar
          ? `${contextPrompt}\n\n[PARECER AUXILIAR — NVIDIA NIM]\n${parecerAuxiliar}\n\nInstrução ao Coordenador: revise criticamente o parecer auxiliar acima, confirme ou descarte códigos duvidosos, cruze com [ESTOQUE PULO DO GATO] e entregue UMA resposta final consolidada.`
          : contextPrompt;

        try {
          const resposta = await chamarGemini(pergunta, contextoCoordenador, geminiKey, geminiModel, historico);
          const auxOk = Boolean(parecerAuxiliar);
          return jsonResp({
            ok: true,
            provedor: auxOk ? "gemini+nvidia" : "gemini",
            modelo: auxOk ? `${geminiModel} + ${nvidiaModel.split("/").pop()}` : geminiModel,
            auxiliar_utilizado: auxOk,
            resposta,
            fontes_web: webItens,
          });
        } catch (errGem: any) {
          if (nvidiaKey) {
            try {
              const resposta = await chamarNvidia(montarMensagensNvidia(contextPrompt), nvidiaKey, nvidiaModel);
              return jsonResp({
                ok: true,
                provedor: "nvidia",
                modelo: nvidiaModel,
                auxiliar_utilizado: false,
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
            resposta: "",
            fontes_web: webItens,
            aviso: errGem?.message || "Falha temporária ao consultar Gemini.",
          });
        }
      }

      if (nvidiaKey) {
        try {
          const resposta = await chamarNvidia(montarMensagensNvidia(contextPrompt), nvidiaKey, nvidiaModel);
          return jsonResp({
            ok: true,
            provedor: "nvidia",
            modelo: nvidiaModel,
            auxiliar_utilizado: false,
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
        resposta: "",
        fontes_web: webItens,
        aviso: "Nenhuma chave GEMINI_API_KEY ou NVIDIA_API_KEY configurada nos Secrets do servidor.",
      });
    }

    // Modo explícito NVIDIA principal + fallback Gemini
    if (nvidiaKey) {
      try {
        const resposta = await chamarNvidia(montarMensagensNvidia(contextPrompt), nvidiaKey, nvidiaModel);
        return jsonResp({
          ok: true,
          provedor: "nvidia",
          modelo: nvidiaModel,
          auxiliar_utilizado: false,
          resposta,
          fontes_web: webItens,
        });
      } catch {
        if (geminiKey) {
          try {
            const resposta = await chamarGemini(pergunta, contextPrompt, geminiKey, geminiModel, historico);
            return jsonResp({
              ok: true,
              provedor: "gemini",
              modelo: geminiModel,
              auxiliar_utilizado: false,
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
        const resposta = await chamarGemini(pergunta, contextPrompt, geminiKey, geminiModel, historico);
        return jsonResp({
          ok: true,
          provedor: "gemini",
          modelo: geminiModel,
          auxiliar_utilizado: false,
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
      resposta: "",
      fontes_web: webItens,
      aviso: "Chaves de IA não configuradas nos Secrets do servidor.",
    });
  } catch {
    return jsonResp({ ok: false, erro: "Erro interno ao processar a solicitação." }, 500);
  }
});

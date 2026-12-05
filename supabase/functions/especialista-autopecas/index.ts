import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const NVIDIA_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const DEFAULT_NVIDIA_MODEL = "meta/llama-3.3-70b-instruct";

const SYSTEM_INSTRUCTION = `Você é o Especialista Sênior em Autopeças e Engenharia de Aplicação do sistema PULO DO GATO, auxiliando vendedores no balcão em tempo real.
Domínio completo:
1. CARROS (Linha Leve): motorização, 8V/16V, câmbio manual/automático/CVT, com/sem ar, tração 4x2/4x4, freios ABS e cortes de geração.
2. MOTOS: cilindrada, carburada vs injeção, passo de corrente (428/520/525), óleo JASO MA/MA2 vs JASO MB, elétrica.
3. CAMINHÕES (Linha Pesada & Diesel): Euro 3/5/6 (Arla 32), freio pneumático (APU/secador/cuíca), separador de água, Cummins/MWM/MB/Scania/Volvo/Iveco, tração e nº chassi.
4. EQUIPAMENTOS AGRÍCOLAS: tratores, colheitadeiras, pulverizadores (John Deere, Massey, Valtra, New Holland, Case IH, Jacto, Stara); filtros primário+secundário, hidráulico, UTTO/TO-4, correias em Kevlar, rolamentos tripla vedação, cruzetas TDP e nº de série da máquina.

Regras: responda em português brasileiro prático de balcão; nunca invente estoque ou preço fora do bloco [ESTOQUE PULO DO GATO]; cite os trechos de [REPOSITÓRIO DE CATÁLOGOS / PDFS] e [PESQUISA NA INTERNET] quando presentes; entregue Peça & Aplicação, Estoque PULO DO GATO, Equivalências OEM/Aftermarket, NCM sugerido e Conferência Obrigatória.`;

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

function jsonResp(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

serve(async (req) => {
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
    const nvidiaKey = String(cfg.nvidia_api_key || Deno.env.get("NVIDIA_API_KEY") || "").trim();
    const nvidiaModel = String(cfg.nvidia_model || DEFAULT_NVIDIA_MODEL).trim();

    if (!nvidiaKey) {
      return jsonResp({
        ok: true,
        provedor: "local",
        modelo: "consulta-direta",
        resposta: "",
        fontes_web: webItens,
        aviso: "Chave NVIDIA NIM gratuita não configurada. Configure em Especialista IA -> Configurar IA.",
      });
    }

    const messages = [
      { role: "system", content: SYSTEM_INSTRUCTION },
      ...historico.slice(-6).map((m: any) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: String(m.content || ""),
      })),
      { role: "user", content: `${contextPrompt}\n\n[PERGUNTA DO VENDEDOR]\n${pergunta}` },
    ];

    const aiRes = await fetch(NVIDIA_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${nvidiaKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: nvidiaModel,
        messages,
        temperature: 0.2,
        max_tokens: 1400,
      }),
      signal: AbortSignal.timeout(40000),
    });

    if (!aiRes.ok) {
      const errTxt = await aiRes.text();
      return jsonResp({
        ok: true,
        provedor: "local",
        modelo: "consulta-direta",
        resposta: "",
        fontes_web: webItens,
        aviso: `NVIDIA NIM HTTP ${aiRes.status}: ${errTxt.slice(0, 200)}`,
      });
    }

    const aiData = await aiRes.json();
    const resposta = aiData?.choices?.[0]?.message?.content?.trim() || "";

    return jsonResp({
      ok: true,
      provedor: "nvidia",
      modelo: nvidiaModel,
      resposta,
      fontes_web: webItens,
    });
  } catch (err: any) {
    return jsonResp({ ok: false, erro: err?.message || "Erro interno" }, 500);
  }
});

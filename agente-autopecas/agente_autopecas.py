#!/usr/bin/env python3
"""Agente Especialista Sênior em Autopeças — PULO DO GATO SaaS & CLI.

Especializado em Carros (Linha Leve), Motos, Caminhões (Linha Pesada/Diesel)
e Equipamentos Agrícolas (tratores, colheitadeiras, pulverizadores).

Suporta:
- NVIDIA NIM Free API (OpenAI-compatible REST, padrão meta/llama-3.3-70b-instruct)
- Google Gemini SDK atual (`google-genai`, padrão gemini-4-hydrogen)
- Consulta direta ao catálogo do PULO DO GATO (Supabase)
- Pesquisa rápida na internet (DuckDuckGo HTML)
- Extração de texto de catálogos PDF (`pypdf`)
- Webhook opcional do n8n
- Modo servidor HTTP local (`--serve --port 8765`) para o frontend SaaS
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import html as html_lib
import io
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

try:
    import sefaz_dfe_bridge
except ImportError:  # pragma: no cover
    sefaz_dfe_bridge = None  # type: ignore[assignment]

try:
    import sefaz_emissao
except ImportError:  # pragma: no cover
    sefaz_emissao = None  # type: ignore[assignment]

if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

DEFAULT_SUPABASE_URL = "https://kxloxvlguxvvqckiahur.supabase.co"
DEFAULT_SUPABASE_KEY = "sb_publishable_Ml4kZ3wdccfCZ_TAiu1tzg__-mgizb7"
DEFAULT_ALLOWED_ORIGINS = (
    "https://pulodogato-erp.g-autopecaseacessorios.workers.dev,"
    "http://localhost:8080"
)
_JWT_CACHE: dict[str, tuple[float, str]] = {}
_JWT_CACHE_LOCK = threading.Lock()
_ROLE_CACHE: dict[str, tuple[float, set[str]]] = {}
_ROLE_CACHE_LOCK = threading.Lock()
_JWT_CACHE_TTL_S = 60.0
_SEFAZ_READ_ROLES = {"admin", "estoque", "vendedor"}
_SEFAZ_EMISSAO_ROLES = {"admin", "vendedor", "caixa"}
MAX_BODY_BYTES = 15 * 1024 * 1024
MAX_PDF_BYTES = 10 * 1024 * 1024
_RATE_BUCKETS: dict[str, list[float]] = {}
_RATE_LOCK = threading.Lock()
DEFAULT_NVIDIA_URL = "https://integrate.api.nvidia.com/v1/chat/completions"
DEFAULT_NVIDIA_MODEL = "meta/llama-3.3-70b-instruct"
DEFAULT_GEMINI_MODEL = "gemini-helium"

AUXILIAR_NVIDIA_INSTRUCTION = """Auxiliar Técnico de Autopeças (relatório curto para o Administrador Gemini).
Responda em no máximo 6 linhas telegráficas (pt-BR), sem repetir a pergunta e sem inventar estoque/preço:
- Equivalentes OEM/aftermarket confiáveis (se aplicável)
- Cortes de ano/motor/câmbio/ABS/Euro/nº série
- 1 alerta crítico de devolução no balcão"""

SYSTEM_INSTRUCTION = """Especialista Sênior de Autopeças PULO DO GATO (Carros, Motos, Caminhões/Diesel, Agrícola).
Seja direto, técnico e econômico (máx. ~160 palavras em pt-BR de balcão).
Domínio: Carro (motor/8V-16V/câmbio/ar/ABS/corte de ano), Moto (cc/carb-inj/passo corrente 428-520/JASO MA2-MB), Caminhão (Euro 3/5/6/Arla/pneumático APU/separador/chassi), Agrícola (filtros prim+sec/hidráulico/UTTO-TO4/Kevlar/TDP/nº série).
Regras:
- Estoque e preço SOMENTE de [ESTOQUE]; nunca invente.
- Quando disponível, pesquise na internet (Google Search) para confirmar aplicação, anos de corte, NCM e códigos equivalentes de outras marcas (OEM e aftermarket confiáveis).
- Se houver [BOLETIM AUXILIAR], consolide e descarte códigos duvidosos.
- Formato curto: 1) Peça/Aplicação 2) Estoque 3) Equivalentes/NCM 4) Conferência obrigatória."""

PESQUISA_PECA_SYSTEM_INSTRUCTION = """Especialista Sênior de Catálogo de Autopeças no Brasil (Carros, Motos, Caminhões/Diesel, Agrícola).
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
- NCM deve conter exatamente 8 dígitos numéricos (ou string vazia se incerto)."""

_CATEGORIAS_VALIDAS = (
    "Filtros",
    "Freios",
    "Suspensão",
    "Motor",
    "Arrefecimento",
    "Elétrica",
    "Transmissão",
    "Direção",
    "Escapamento",
    "Acessórios",
)
_TIPOS_VEICULO_VALIDOS = {"Carro", "Moto", "Pesado", "Agrícola"}

_TERMOS_AUXILIAR = (
    "equivalente", "similar", "paralelo", "oem", "cross", "ncm",
    "substitut", "compativel", "compatível", "codigo", "código",
    "chassi", "euro", "tdp", "utto", "serie", "série", "corte",
)


def _decidir_acionar_auxiliar(
    pergunta: str,
    segmento: str,
    estoque_itens: list[dict[str, Any]],
    trechos: list[dict[str, Any]],
    web_itens: list[dict[str, Any]],
    modo_auxiliar: str = "auto",
) -> tuple[bool, str]:
    modo = (modo_auxiliar or "auto").strip().lower()
    if modo == "sempre":
        return True, "Modo Sempre Complementar ativado"
    if modo == "nunca":
        return False, "Modo somente Administrador (0 tokens no Auxiliar)"
    if not estoque_itens:
        return True, "Sem item no estoque — Auxiliar levantou equivalências"
    if segmento in ("Pesado", "Agrícola"):
        return True, "Linha técnica (Pesado/Agrícola) — análise complementar"
    if trechos or len(web_itens) >= 2:
        return True, "Auxiliar resumiu Web/PDFs sem duplicar no Administrador"
    q_low = (pergunta or "").lower()
    if any(t in q_low for t in _TERMOS_AUXILIAR):
        return True, "Consulta de equivalência/código — análise complementar"
    return False, "Estoque localizado — somente Administrador Gemini (0 tokens no Auxiliar)"


def load_env_files(start_dir: Path | None = None) -> None:
    """Carrega variáveis de arquivos .env usando apenas a stdlib."""
    base = start_dir or Path(__file__).resolve().parent
    for candidate in (base / ".env", base.parent / ".env"):
        if not candidate.is_file():
            continue
        try:
            text = candidate.read_text(encoding="utf-8")
        except OSError:
            continue
        for raw_line in text.splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = val


def _get_supabase_headers(config: dict[str, Any] | None = None) -> tuple[str, dict[str, str]]:
    cfg = config or {}
    url = (cfg.get("supabase_url") or os.environ.get("SUPABASE_URL") or DEFAULT_SUPABASE_URL).rstrip("/")
    key = cfg.get("supabase_key") or os.environ.get("SUPABASE_KEY") or DEFAULT_SUPABASE_KEY
    bearer = cfg.get("supabase_access_token") or os.environ.get("SUPABASE_ACCESS_TOKEN") or key
    return url, {
        "apikey": key,
        "Authorization": f"Bearer {bearer}",
        "Accept": "application/json",
    }


def _http_json(
    url: str,
    *,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    payload: dict[str, Any] | None = None,
    timeout: int = 25,
) -> Any:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    if data is not None and "Content-Type" not in (headers or {}):
        req.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
        return json.loads(raw) if raw.strip() else None


def buscar_estoque_supabase(
    termo: str,
    tipo_veiculo: str = "",
    categoria: str = "",
    limite: int = 10,
    config: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Busca peças no catálogo real de `produtos` no Supabase."""
    base_url, headers = _get_supabase_headers(config)
    limite = max(1, min(25, int(limite or 10)))

    tokens = [
        t.strip()
        for t in re.split(r"\s+", re.sub(r"[,()%]", " ", termo or ""))
        if len(t.strip()) >= 2
    ][:4]

    params: list[tuple[str, str]] = [
        ("select", "id,codigo,codigo_fabrica,codigo_interno,nome,marca,aplicacao,categoria,tipo_veiculo,ncm,preco_venda,estoque_total,estoque_minimo,localizacao"),
        ("order", "estoque_total.desc,nome.asc"),
        ("limit", str(limite)),
    ]

    if tipo_veiculo and tipo_veiculo.lower() not in ("todos", "todas"):
        params.append(("tipo_veiculo", f"ilike.*{tipo_veiculo}*"))
    if categoria:
        params.append(("categoria", f"ilike.*{categoria}*"))

    if tokens:
        or_clauses = []
        for tok in tokens[:2]:
            for col in ("nome", "codigo", "codigo_fabrica", "codigo_interno", "aplicacao", "marca"):
                or_clauses.append(f"{col}.ilike.*{tok}*")
        params.append(("or", f"({','.join(or_clauses)})"))

    query_str = urllib.parse.urlencode(params, safe="(),*")
    url = f"{base_url}/rest/v1/produtos?{query_str}"

    try:
        rows = _http_json(url, headers=headers, timeout=10) or []
        # Refina localmente quando houver múltiplos tokens
        if len(tokens) > 1 and rows:
            lowered = [t.lower() for t in tokens]
            matched = []
            for r in rows:
                corpus = " ".join(
                    str(r.get(k) or "")
                    for k in ("nome", "codigo", "codigo_fabrica", "codigo_interno", "aplicacao", "marca")
                ).lower()
                if all(t in corpus for t in lowered):
                    matched.append(r)
            if matched:
                rows = matched
        return {"ok": True, "quantidade": len(rows), "itens": rows[:limite]}
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        return {"ok": False, "quantidade": 0, "itens": [], "erro": f"HTTP {exc.code}: {body[:200]}"}
    except Exception as exc:
        return {"ok": False, "quantidade": 0, "itens": [], "erro": str(exc)}


def buscar_por_codigo_referencia(
    codigo: str,
    config: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Busca exata/parcial por código de fábrica, código principal ou interno."""
    cod = re.sub(r"[,()%]", "", (codigo or "").strip())
    if not cod:
        return {"ok": False, "quantidade": 0, "itens": [], "erro": "Código vazio."}
    base_url, headers = _get_supabase_headers(config)
    params = [
        ("select", "id,codigo,codigo_fabrica,codigo_interno,nome,marca,aplicacao,categoria,tipo_veiculo,ncm,preco_venda,estoque_total,localizacao"),
        ("or", f"(codigo.ilike.*{cod}*,codigo_fabrica.ilike.*{cod}*,codigo_interno.ilike.*{cod}*)"),
        ("limit", "10"),
    ]
    url = f"{base_url}/rest/v1/produtos?{urllib.parse.urlencode(params, safe='(),*')}"
    try:
        rows = _http_json(url, headers=headers, timeout=10) or []
        return {"ok": True, "quantidade": len(rows), "itens": rows}
    except Exception as exc:
        return {"ok": False, "quantidade": 0, "itens": [], "erro": str(exc)}


def listar_estoque_baixo(
    tipo_veiculo: str = "",
    limite: int = 15,
    config: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Lista peças com estoque baixo ou zerado para reposição."""
    base_url, headers = _get_supabase_headers(config)
    params: list[tuple[str, str]] = [
        ("select", "codigo,codigo_fabrica,nome,marca,tipo_veiculo,estoque_total,estoque_minimo,preco_venda"),
        ("order", "estoque_total.asc,nome.asc"),
        ("limit", "60"),
    ]
    if tipo_veiculo and tipo_veiculo.lower() not in ("todos", "todas"):
        params.append(("tipo_veiculo", f"ilike.*{tipo_veiculo}*"))
    url = f"{base_url}/rest/v1/produtos?{urllib.parse.urlencode(params, safe='(),*')}"
    try:
        rows = _http_json(url, headers=headers, timeout=10) or []
        baixos = [
            r for r in rows
            if int(r.get("estoque_total") or 0) <= int(r.get("estoque_minimo") or 0)
        ][:max(1, min(30, int(limite or 15)))]
        return {"ok": True, "quantidade": len(baixos), "itens": baixos}
    except Exception as exc:
        return {"ok": False, "quantidade": 0, "itens": [], "erro": str(exc)}


def parse_duckduckgo_html(html_text: str, limite: int = 5) -> list[dict[str, str]]:
    """Extrai resultados (título, URL, resumo) do HTML do DuckDuckGo."""
    if not html_text:
        return []
    resultados: list[dict[str, str]] = []
    link_re = re.compile(
        r'<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>(.*?)</a>',
        re.IGNORECASE | re.DOTALL,
    )
    snip_re = re.compile(
        r'<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>(.*?)</a>|<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>(.*?)</div>',
        re.IGNORECASE | re.DOTALL,
    )

    links = link_re.findall(html_text)
    snippets = snip_re.findall(html_text)

    for idx, (raw_href, raw_title) in enumerate(links[:limite]):
        href = html_lib.unescape(raw_href)
        if "uddg=" in href:
            parsed = urllib.parse.parse_qs(urllib.parse.urlparse(href).query)
            if parsed.get("uddg"):
                href = parsed["uddg"][0]
        title = html_lib.unescape(re.sub(r"<[^>]+>", "", raw_title)).strip()
        snip_raw = ""
        if idx < len(snippets):
            snip_raw = snippets[idx][0] or snippets[idx][1] or ""
        snippet = html_lib.unescape(re.sub(r"<[^>]+>", "", snip_raw)).strip()
        if title:
            resultados.append({"titulo": title, "url": href, "resumo": snippet})
    return resultados


def buscar_internet_duckduckgo(query: str, limite: int = 5) -> dict[str, Any]:
    """Pesquisa leve na internet via DuckDuckGo HTML (sem API paga)."""
    q = (query or "").strip()
    if not q:
        return {"ok": False, "itens": [], "erro": "Consulta vazia."}
    url = f"https://html.duckduckgo.com/html/?{urllib.parse.urlencode({'q': q})}"
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36",
            "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            body = resp.read().decode("utf-8", errors="replace")
        itens = parse_duckduckgo_html(body, limite=limite)
        return {"ok": True, "quantidade": len(itens), "itens": itens}
    except Exception as exc:
        return {"ok": False, "quantidade": 0, "itens": [], "erro": str(exc)}


def consultar_webhook_n8n(webhook_url: str, payload: dict[str, Any]) -> dict[str, Any]:
    """Envia consulta opcional para um fluxo n8n (ex.: RAG/Drive externo)."""
    url = (webhook_url or "").strip()
    if not url or not url.startswith(("http://", "https://")):
        return {"ok": False, "ignorado": True}
    try:
        resp = _http_json(url, method="POST", payload=payload, timeout=8)
        return {"ok": True, "dados": resp}
    except Exception as exc:
        return {"ok": False, "erro": str(exc)}


def extrair_texto_pdf_bytes(pdf_bytes: bytes, max_chars: int = 25000) -> dict[str, Any]:
    """Extrai texto limpo de um arquivo PDF usando `pypdf`."""
    if not pdf_bytes:
        return {"ok": False, "texto": "", "paginas": 0, "erro": "Arquivo PDF vazio."}
    try:
        from pypdf import PdfReader  # type: ignore
    except ImportError:
        return {
            "ok": False,
            "texto": "",
            "paginas": 0,
            "erro": "Biblioteca pypdf não instalada. Rode: python -m pip install pypdf",
        }

    try:
        reader = PdfReader(io.BytesIO(pdf_bytes))
        partes: list[str] = []
        total = 0
        for idx, page in enumerate(reader.pages):
            txt = (page.extract_text() or "").strip()
            if txt:
                bloco = f"[Página {idx + 1}]\n{txt}"
                partes.append(bloco)
                total += len(bloco)
            if total >= max_chars:
                break
        texto_final = re.sub(r"\n{3,}", "\n\n", "\n\n".join(partes)).strip()[:max_chars]
        return {"ok": True, "texto": texto_final, "paginas": len(reader.pages)}
    except Exception as exc:
        return {"ok": False, "texto": "", "paginas": 0, "erro": f"Falha ao ler PDF: {exc}"}


def chamar_nvidia_nim(
    messages: list[dict[str, str]],
    api_key: str,
    model: str = DEFAULT_NVIDIA_MODEL,
    *,
    timeout: int = 45,
    max_tokens: int = 1400,
    temperature: float = 0.2,
) -> str:
    """Chama a API gratuita NVIDIA NIM (OpenAI-compatible)."""
    key = (api_key or "").strip()
    if not key:
        raise ValueError("NVIDIA_API_KEY não configurada.")
    data = _http_json(
        DEFAULT_NVIDIA_URL,
        method="POST",
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        payload={
            "model": model or DEFAULT_NVIDIA_MODEL,
            "messages": messages,
            "temperature": temperature,
            "top_p": 0.9,
            "max_tokens": max_tokens,
        },
        timeout=timeout,
    )
    choices = (data or {}).get("choices") or []
    if not choices:
        raise RuntimeError(f"Resposta inesperada da NVIDIA NIM: {data}")
    content = choices[0].get("message", {}).get("content", "")
    return content.strip() if isinstance(content, str) else str(content)


def _chamar_auxiliar_nvidia(
    pergunta: str,
    contexto: str,
    nvidia_key: str,
    nvidia_model: str = DEFAULT_NVIDIA_MODEL,
) -> str:
    """Consulta o agente auxiliar NVIDIA (sem estoque/histórico) devolvendo boletim curto."""
    if not (nvidia_key or "").strip():
        return ""
    msgs = [
        {"role": "system", "content": AUXILIAR_NVIDIA_INSTRUCTION},
        {"role": "user", "content": f"{contexto}\n\n[PERGUNTA]\n{pergunta}".strip()},
    ]
    try:
        return chamar_nvidia_nim(
            msgs,
            nvidia_key,
            nvidia_model,
            timeout=20,
            max_tokens=260,
            temperature=0.15,
        )
    except Exception:
        return ""


def _get_field(obj: Any, name: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(name, default)
    return getattr(obj, name, default)


def _extrair_citacoes_gemini(interaction: Any, limite: int = 8) -> list[dict[str, str]]:
    """Extrai citações reais (`url_citation`) retornadas pelo Google Search Grounding."""
    fontes: list[dict[str, str]] = []
    vistos: set[str] = set()
    steps = _get_field(interaction, "steps") or []
    for step in steps:
        if _get_field(step, "type") != "model_output":
            continue
        contents = _get_field(step, "content") or []
        for item in contents:
            annotations = _get_field(item, "annotations") or []
            for ann in annotations:
                if _get_field(ann, "type") != "url_citation":
                    continue
                url = str(_get_field(ann, "url") or "").strip()
                if not url or not url.startswith(("http://", "https://")) or url in vistos:
                    continue
                vistos.add(url)
                titulo = str(_get_field(ann, "title") or "").strip() or urllib.parse.urlparse(url).netloc or url
                fontes.append(
                    {
                        "titulo": titulo[:120],
                        "url": url,
                        "resumo": "Fonte consultada via Google Search",
                    }
                )
                if len(fontes) >= limite:
                    return fontes
    return fontes


def _mesclar_fontes_web(
    fontes_a: list[dict[str, Any]] | None,
    fontes_b: list[dict[str, Any]] | None,
    limite: int = 8,
) -> list[dict[str, str]]:
    """Mescla duas listas de fontes web deduplicando por URL (prioriza `fontes_a`)."""
    out: list[dict[str, str]] = []
    vistos: set[str] = set()
    for fonte in [*(fontes_a or []), *(fontes_b or [])]:
        if not isinstance(fonte, dict):
            continue
        url = str(fonte.get("url") or "").strip()
        if not url or not url.startswith(("http://", "https://")) or url in vistos:
            continue
        vistos.add(url)
        titulo = str(fonte.get("titulo") or "").strip() or urllib.parse.urlparse(url).netloc or url
        resumo = str(fonte.get("resumo") or "").strip()
        out.append({"titulo": titulo[:120], "url": url, "resumo": resumo[:240]})
        if len(out) >= limite:
            break
    return out


def _normalizar_categoria_peca(valor: Any) -> str:
    txt = str(valor or "").strip()
    if not txt:
        return ""
    txt_low = txt.lower()
    for cat in _CATEGORIAS_VALIDAS:
        if cat.lower() == txt_low:
            return cat
    for cat in _CATEGORIAS_VALIDAS:
        if cat.lower()[:5] in txt_low:
            return cat
    return txt[:40]


def _normalizar_tipo_veiculo(valor: Any) -> str:
    txt = str(valor or "").strip()
    if not txt:
        return ""
    txt_low = txt.lower()
    if txt in _TIPOS_VEICULO_VALIDOS:
        return txt
    if any(k in txt_low for k in ("moto", "scooter", "cilindrada")):
        return "Moto"
    if any(k in txt_low for k in ("pesad", "caminh", "diesel", "carreta", "onibus", "ônibus", "scania", "volvo")):
        return "Pesado"
    if any(k in txt_low for k in ("agri", "trator", "colheit", "pulveriz", "john deere", "massey", "valtra", "case")):
        return "Agrícola"
    if any(k in txt_low for k in ("carro", "leve", "passeio", "utilit")):
        return "Carro"
    return ""


def _extrair_codigo_curto(entrada: str) -> str:
    """Extrai o código de peça de uma string como 'TECFIL PSL55' ou 'OEM GM 93316245'."""
    limpo = re.sub(r"\s+", " ", (entrada or "").strip())
    if not limpo:
        return ""
    partes = limpo.split(" ")
    candidato = partes[-1].strip(".,;()[]")
    if len(candidato) >= 3 and re.search(r"[0-9]", candidato):
        return candidato.upper()
    if len(partes) == 1 and len(candidato) >= 3:
        return candidato.upper()
    return ""


def _extrair_json_pesquisa_peca(texto: str) -> dict[str, Any]:
    """Faz parse resiliente do JSON retornado pela IA para pesquisa de peça."""
    bruto = (texto or "").strip()
    bruto = re.sub(r"^```(?:json)?\s*", "", bruto, flags=re.IGNORECASE)
    bruto = re.sub(r"\s*```$", "", bruto)
    dados_raw: dict[str, Any] = {}
    inicio = bruto.find("{")
    fim = bruto.rfind("}")
    if inicio >= 0 and fim > inicio:
        try:
            parsed = json.loads(bruto[inicio : fim + 1])
            if isinstance(parsed, dict):
                dados_raw = parsed
        except json.JSONDecodeError:
            dados_raw = {}

    equiv_raw = dados_raw.get("codigos_equivalentes")
    codigos_equiv: list[str] = []
    vistos_eq: set[str] = set()
    if isinstance(equiv_raw, list):
        for item in equiv_raw:
            s = re.sub(r"\s+", " ", str(item or "").strip())
            if not s or len(s) < 2:
                continue
            k = s.upper()
            if k in vistos_eq:
                continue
            vistos_eq.add(k)
            codigos_equiv.append(s[:60])
            if len(codigos_equiv) >= 14:
                break

    codigos_limpos: list[str] = []
    vistos_limpos: set[str] = set()
    limpos_raw = dados_raw.get("codigos_limpos")
    candidatos_limpos: list[str] = []
    if isinstance(limpos_raw, list):
        candidatos_limpos.extend(str(c or "").strip().upper() for c in limpos_raw)
    candidatos_limpos.extend(_extrair_codigo_curto(eq) for eq in codigos_equiv)
    for cod in candidatos_limpos:
        c = re.sub(r"[^A-Za-z0-9./-]", "", cod).upper().strip(".,;/-")
        if len(c) < 3 or c in vistos_limpos:
            continue
        vistos_limpos.add(c)
        codigos_limpos.append(c[:30])
        if len(codigos_limpos) >= 16:
            break

    ncm_digits = re.sub(r"\D", "", str(dados_raw.get("ncm") or ""))
    ncm = ncm_digits[:8] if len(ncm_digits) >= 8 else ""

    perguntas_raw = dados_raw.get("perguntas_confirmacao")
    perguntas: list[str] = []
    if isinstance(perguntas_raw, list):
        for p in perguntas_raw:
            s = str(p or "").strip()
            if s and s not in perguntas:
                perguntas.append(s[:180])
            if len(perguntas) >= 3:
                break

    return {
        "nome": str(dados_raw.get("nome") or "").strip()[:140],
        "marca": str(dados_raw.get("marca") or "").strip()[:60],
        "categoria": _normalizar_categoria_peca(dados_raw.get("categoria")),
        "tipo_veiculo": _normalizar_tipo_veiculo(dados_raw.get("tipo_veiculo")),
        "aplicacao": str(dados_raw.get("aplicacao") or "").strip()[:500],
        "ncm": ncm,
        "codigos_equivalentes": codigos_equiv,
        "codigos_limpos": codigos_limpos,
        "dica_venda": str(dados_raw.get("dica_venda") or "").strip()[:450],
        "perguntas_confirmacao": perguntas,
    }


def chamar_gemini(
    pergunta: str,
    contexto: str,
    api_key: str,
    model: str = DEFAULT_GEMINI_MODEL,
    historico: list[dict[str, str]] | None = None,
    *,
    usar_google_search: bool = False,
    system_instruction: str | None = None,
    retornar_fontes: bool = False,
    temperature: float = 0.2,
) -> Any:
    """Chama o SDK oficial atual `google-genai` via Interactions API em modo econômico (com Google Search opcional)."""
    key = (api_key or "").strip()
    if not key:
        raise ValueError("GEMINI_API_KEY não configurada.")
    from google import genai

    partes: list[str] = []
    if historico:
        linhas_hist: list[str] = []
        for h in historico[-2:]:
            papel = "A" if h.get("role") == "assistant" else "V"
            conteudo = str(h.get("content") or "").strip()
            if conteudo:
                linhas_hist.append(f"{papel}: {conteudo[:220]}")
        if linhas_hist:
            partes.append("[HISTÓRICO]\n" + "\n".join(linhas_hist))
    if contexto:
        partes.append(contexto)
    partes.append(f"[PERGUNTA]\n{pergunta}".strip())

    client = genai.Client(api_key=key)
    kwargs: dict[str, Any] = {
        "model": model or DEFAULT_GEMINI_MODEL,
        "system_instruction": system_instruction or SYSTEM_INSTRUCTION,
        "input": "\n\n".join(p for p in partes if p).strip(),
        "store": False,
        "generation_config": {"thinking_level": "low", "temperature": temperature},
    }
    if usar_google_search:
        kwargs["tools"] = [{"type": "google_search"}]

    try:
        interaction = client.interactions.create(**kwargs)
    except Exception:
        if not usar_google_search:
            raise
        # Fallback imediato sem tools caso o modelo/endpoint não aceite google_search
        kwargs.pop("tools", None)
        interaction = client.interactions.create(**kwargs)

    texto = (interaction.output_text or "").strip()
    if retornar_fontes:
        return texto, _extrair_citacoes_gemini(interaction)
    return texto


def pesquisar_peca_web(
    payload: dict[str, Any],
    *,
    config_override: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Pesquisa ativa na internet por peça/código/veículo retornando dados estruturados para cadastro e venda."""
    cfg = config_override or (payload.get("config") if isinstance(payload.get("config"), dict) else {})
    codigo = str(payload.get("codigo") or "").strip()
    nome = str(payload.get("nome") or "").strip()
    marca = str(payload.get("marca") or "").strip()
    veiculo = str(payload.get("veiculo") or "").strip()
    ano = str(payload.get("ano") or "").strip()
    necessidade = str(payload.get("necessidade") or "").strip()
    segmento = str(payload.get("segmento") or "Todos").strip() or "Todos"
    modo_busca = str(payload.get("modo_busca") or "cadastro").strip().lower()

    termos = [t for t in (codigo, nome, marca, veiculo, ano, necessidade) if t]
    if not termos:
        return {
            "ok": False,
            "erro": "Informe ao menos o código, nome da peça ou veículo/necessidade para pesquisar.",
        }

    linhas_consulta = [f"Objetivo: {'cadastro técnico e equivalências' if modo_busca == 'cadastro' else 'busca ativa e ajuda na venda no balcão'}"]
    if segmento and segmento != "Todos":
        linhas_consulta.append(f"Segmento: {segmento}")
    if codigo:
        linhas_consulta.append(f"Código / Referência: {codigo}")
    if marca:
        linhas_consulta.append(f"Marca: {marca}")
    if nome:
        linhas_consulta.append(f"Peça / Descrição: {nome}")
    if veiculo:
        linhas_consulta.append(f"Veículo / Modelo / Motor: {veiculo}")
    if ano:
        linhas_consulta.append(f"Ano: {ano}")
    if necessidade:
        linhas_consulta.append(f"Necessidade do cliente: {necessidade}")
    prompt_usuario = "\n".join(linhas_consulta)

    query_ddg = " ".join(
        t for t in (codigo, marca, nome, veiculo, ano, necessidade, "aplicação equivalente NCM autopeça") if t
    ).strip()

    gemini_key = (cfg.get("gemini_api_key") or os.environ.get("GEMINI_API_KEY") or "").strip()
    gemini_model = (cfg.get("gemini_model") or os.environ.get("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL).strip()
    nvidia_key = (cfg.get("nvidia_api_key") or os.environ.get("NVIDIA_API_KEY") or "").strip()
    nvidia_model = (cfg.get("nvidia_model") or os.environ.get("NVIDIA_MODEL") or DEFAULT_NVIDIA_MODEL).strip()

    # 1. Caminho principal: Gemini Administrador com Google Search Grounding nativo
    if gemini_key:
        try:
            gem_out = chamar_gemini(
                prompt_usuario,
                "",
                gemini_key,
                gemini_model,
                usar_google_search=True,
                system_instruction=PESQUISA_PECA_SYSTEM_INSTRUCTION,
                retornar_fontes=True,
                temperature=0.15,
            )
            if isinstance(gem_out, tuple):
                texto_gem, fontes_google = gem_out
            else:
                texto_gem, fontes_google = str(gem_out or ""), []

            dados = _extrair_json_pesquisa_peca(texto_gem)
            fontes_web = _mesclar_fontes_web(fontes_google, [], limite=8)
            if not fontes_web:
                ddg_res = buscar_internet_duckduckgo(query_ddg, limite=5)
                fontes_web = _mesclar_fontes_web([], ddg_res.get("itens") or [], limite=6)

            if dados["nome"] or dados["aplicacao"] or dados["codigos_equivalentes"] or dados["dica_venda"]:
                return {
                    "ok": True,
                    "provedor": "gemini",
                    "modelo": gemini_model,
                    "google_search_utilizado": bool(fontes_google),
                    "dados": dados,
                    "fontes_web": fontes_web,
                }
        except Exception:
            pass

    # 2. Fallback automático: NVIDIA Auxiliar alimentado por DuckDuckGo
    ddg_res = buscar_internet_duckduckgo(query_ddg, limite=6)
    ddg_itens = ddg_res.get("itens") or []
    if nvidia_key:
        contexto_web = ""
        if ddg_itens:
            contexto_web = "[WEB]\n" + "\n".join(
                f"- {str(w.get('titulo') or '')[:80]}: {str(w.get('resumo') or '')[:200]}"
                for w in ddg_itens[:5]
            )
        try:
            texto_nv = chamar_nvidia_nim(
                [
                    {"role": "system", "content": PESQUISA_PECA_SYSTEM_INSTRUCTION},
                    {"role": "user", "content": f"{contexto_web}\n\n[PERGUNTA]\n{prompt_usuario}".strip()},
                ],
                nvidia_key,
                nvidia_model,
                timeout=30,
                max_tokens=700,
                temperature=0.15,
            )
            dados_nv = _extrair_json_pesquisa_peca(texto_nv)
            return {
                "ok": True,
                "provedor": "nvidia",
                "modelo": nvidia_model,
                "google_search_utilizado": False,
                "dados": dados_nv,
                "fontes_web": _mesclar_fontes_web(ddg_itens, [], limite=6),
            }
        except Exception:
            pass

    return {
        "ok": False,
        "erro": "Não foi possível consultar os agentes de IA agora. Verifique as chaves no servidor.",
        "fontes_web": _mesclar_fontes_web(ddg_itens, [], limite=6),
    }


def _montar_contexto(
    segmento: str,
    estoque_itens: list[dict[str, Any]],
    repositorio_trechos: list[dict[str, Any]],
    web_itens: list[dict[str, Any]],
    n8n_dados: Any = None,
    *,
    incluir_estoque: bool = True,
    incluir_web_e_pdfs: bool = True,
) -> str:
    blocos: list[str] = [f"[SEG]: {segmento or 'Todos'}"]

    if incluir_estoque:
        if estoque_itens:
            linhas = []
            for p in estoque_itens[:5]:
                ref = p.get("codigo_fabrica") or p.get("codigo") or "—"
                aplic = str(p.get("aplicacao") or "—")[:80]
                linhas.append(
                    f"- {p.get('nome', '')}|{ref}|{p.get('marca') or '—'}|{aplic}|"
                    f"Est:{p.get('estoque_total', 0)}|R${p.get('preco_venda', 0)}"
                )
            blocos.append("[ESTOQUE]\n" + "\n".join(linhas))
        else:
            blocos.append("[ESTOQUE]\nSem item exato.")

    if incluir_web_e_pdfs:
        if repositorio_trechos:
            linhas_rep = [
                f"- [{r.get('titulo', 'PDF')}]: {str(r.get('trecho', ''))[:320]}"
                for r in repositorio_trechos[:2]
            ]
            blocos.append("[PDFS]\n" + "\n".join(linhas_rep))

        if web_itens:
            linhas_web = [
                f"- {str(w.get('titulo', ''))[:70]}: {str(w.get('resumo', ''))[:160]}"
                for w in web_itens[:3]
            ]
            blocos.append("[WEB]\n" + "\n".join(linhas_web))

        if n8n_dados:
            blocos.append(f"[N8N]\n{json.dumps(n8n_dados, ensure_ascii=False)[:600]}")

    return "\n\n".join(blocos)


def _resposta_fallback_local(
    pergunta: str,
    segmento: str,
    estoque_itens: list[dict[str, Any]],
    repositorio_trechos: list[dict[str, Any]],
    web_itens: list[dict[str, Any]],
    aviso: str,
) -> str:
    partes = [f"### Consulta rápida no balcão ({segmento or 'Todos'})\nPergunta: *{pergunta}*"]
    if estoque_itens:
        linhas = [
            f"- **{p.get('nome')}** · Ref: `{p.get('codigo_fabrica') or p.get('codigo')}` · Marca: {p.get('marca') or '—'} · "
            f"Estoque: **{p.get('estoque_total', 0)} un** · R$ {p.get('preco_venda', 0)}"
            for p in estoque_itens[:6]
        ]
        partes.append("**1. Estoque PULO DO GATO:**\n" + "\n".join(linhas))
    else:
        partes.append("**1. Estoque PULO DO GATO:** Nenhum item localizado com esses termos.")

    if repositorio_trechos:
        linhas_r = [f"- **{r.get('titulo')}**: {r.get('trecho')}" for r in repositorio_trechos[:3]]
        partes.append("**2. Catálogos / PDFs salvos:**\n" + "\n".join(linhas_r))

    if web_itens:
        linhas_w = [f"- **{w.get('titulo')}**: {w.get('resumo')} ({w.get('url')})" for w in web_itens[:4]]
        partes.append("**3. Pesquisa na Internet:**\n" + "\n".join(linhas_w))

    partes.append(f"> **Aviso:** {aviso}")
    return "\n\n".join(partes)


def responder_consulta(
    pergunta: str,
    *,
    segmento: str = "Todos",
    historico: list[dict[str, str]] | None = None,
    repositorio_trechos: list[dict[str, Any]] | None = None,
    fontes_estoque: list[dict[str, Any]] | None = None,
    usar_auxiliar: bool = False,
    modo_auxiliar: str = "auto",
    buscar_web: bool = True,
    consultar_estoque: bool = True,
    config_override: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Orquestra Gemini Administrador + NVIDIA Auxiliar complementar com mínimo de tokens."""
    cfg = config_override or {}
    provedor = (cfg.get("provedor") or os.environ.get("AI_PROVIDER") or "gemini").strip().lower()
    nvidia_key = (cfg.get("nvidia_api_key") or os.environ.get("NVIDIA_API_KEY") or "").strip()
    nvidia_model = (cfg.get("nvidia_model") or os.environ.get("NVIDIA_MODEL") or DEFAULT_NVIDIA_MODEL).strip()
    gemini_key = (cfg.get("gemini_api_key") or os.environ.get("GEMINI_API_KEY") or "").strip()
    gemini_model = (cfg.get("gemini_model") or os.environ.get("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL).strip()
    n8n_url = (cfg.get("n8n_webhook_url") or os.environ.get("N8N_WEBHOOK_URL") or "").strip()
    modo_efetivo = (
        "sempre"
        if (usar_auxiliar or cfg.get("usar_auxiliar_nvidia"))
        else str(cfg.get("modo_auxiliar") or modo_auxiliar or "auto").strip().lower()
    )

    estoque_itens: list[dict[str, Any]] = []
    if fontes_estoque is not None and isinstance(fontes_estoque, list):
        estoque_itens = list(fontes_estoque)
    elif consultar_estoque:
        est_res = buscar_estoque_supabase(
            pergunta,
            tipo_veiculo="" if segmento == "Todos" else segmento,
            limite=8,
            config=cfg,
        )
        estoque_itens = est_res.get("itens") or []

    web_itens: list[dict[str, Any]] = []
    usar_ddg = buscar_web and not (provedor == "gemini" and gemini_key and (modo_efetivo == "nunca" or not nvidia_key))
    if usar_ddg:
        query_web = f"{pergunta} {'' if segmento == 'Todos' else segmento} autopeça aplicação equivalente".strip()
        web_res = buscar_internet_duckduckgo(query_web, limite=5)
        web_itens = web_res.get("itens") or []

    n8n_dados = None
    if n8n_url:
        n8n_res = consultar_webhook_n8n(n8n_url, {"pergunta": pergunta, "segmento": segmento})
        if n8n_res.get("ok"):
            n8n_dados = n8n_res.get("dados")

    trechos = repositorio_trechos or []
    contexto_completo = _montar_contexto(segmento, estoque_itens, trechos, web_itens, n8n_dados)

    def _montar_mensagens_nvidia(ctx: str) -> list[dict[str, str]]:
        msgs: list[dict[str, str]] = [{"role": "system", "content": SYSTEM_INSTRUCTION}]
        for h in (historico or [])[-2:]:
            role = "assistant" if h.get("role") == "assistant" else "user"
            if h.get("content"):
                msgs.append({"role": role, "content": str(h["content"])[:220]})
        msgs.append({"role": "user", "content": f"{ctx}\n\n[PERGUNTA]\n{pergunta}"})
        return msgs

    # Fluxo principal: Gemini Administrador (+ NVIDIA Auxiliar complementar econômico + fallback)
    if provedor == "gemini":
        if gemini_key:
            acionar_aux, motivo = _decidir_acionar_auxiliar(
                pergunta, segmento, estoque_itens, trechos, web_itens, modo_efetivo
            )
            parecer_auxiliar = ""
            if acionar_aux and nvidia_key:
                # Auxiliar digere APENAS Web/PDF/N8N (sem estoque nem histórico)
                contexto_aux = _montar_contexto(
                    segmento,
                    estoque_itens,
                    trechos,
                    web_itens,
                    n8n_dados,
                    incluir_estoque=False,
                    incluir_web_e_pdfs=True,
                )
                parecer_auxiliar = _chamar_auxiliar_nvidia(pergunta, contexto_aux, nvidia_key, nvidia_model)

            if parecer_auxiliar:
                # Administrador recebe APENAS estoque + boletim do Auxiliar (zero duplicação de Web/PDF!)
                contexto_admin = _montar_contexto(
                    segmento,
                    estoque_itens,
                    trechos,
                    web_itens,
                    n8n_dados,
                    incluir_estoque=True,
                    incluir_web_e_pdfs=False,
                )
                contexto_admin = (
                    f"{contexto_admin}\n\n"
                    f"[BOLETIM AUXILIAR]\n{parecer_auxiliar}"
                )
                modo_execucao = "complementar"
            else:
                contexto_admin = contexto_completo
                modo_execucao = "economico"

            try:
                gem_out = chamar_gemini(
                    pergunta,
                    contexto_admin,
                    gemini_key,
                    gemini_model,
                    historico=historico,
                    usar_google_search=buscar_web,
                    retornar_fontes=True,
                )
                if isinstance(gem_out, tuple):
                    resposta, fontes_google = gem_out
                else:
                    resposta, fontes_google = str(gem_out or ""), []
                fontes_web_finais = _mesclar_fontes_web(fontes_google, web_itens, limite=8)
                aux_ok = bool(parecer_auxiliar)
                modelo_label = (
                    f"{gemini_model} + {nvidia_model.split('/')[-1]}" if aux_ok else gemini_model
                )
                return {
                    "ok": True,
                    "resposta": resposta,
                    "provedor": "gemini+nvidia" if aux_ok else "gemini",
                    "modelo": modelo_label,
                    "auxiliar_utilizado": aux_ok,
                    "google_search_utilizado": bool(fontes_google),
                    "modo_execucao": modo_execucao,
                    "motivo_roteamento": motivo,
                    "fontes_estoque": estoque_itens,
                    "fontes_repositorio": trechos,
                    "fontes_web": fontes_web_finais,
                }
            except Exception as exc:
                if nvidia_key:
                    try:
                        resposta = chamar_nvidia_nim(_montar_mensagens_nvidia(contexto_completo), nvidia_key, nvidia_model)
                        return {
                            "ok": True,
                            "resposta": resposta,
                            "provedor": "nvidia",
                            "modelo": nvidia_model,
                            "auxiliar_utilizado": False,
                            "modo_execucao": "fallback",
                            "motivo_roteamento": "Gemini indisponível — Auxiliar assumiu automaticamente",
                            "fontes_estoque": estoque_itens,
                            "fontes_repositorio": trechos,
                            "fontes_web": web_itens,
                            "aviso": "Gemini temporariamente indisponível; respondido automaticamente pelo auxiliar NVIDIA.",
                        }
                    except Exception as exc_nv:
                        aviso = f"Gemini e NVIDIA indisponíveis ({type(exc).__name__} / {type(exc_nv).__name__})."
                else:
                    aviso = f"Erro ao chamar Gemini ({type(exc).__name__}). Exibindo dados diretos."
                return {
                    "ok": True,
                    "resposta": _resposta_fallback_local(pergunta, segmento, estoque_itens, trechos, web_itens, aviso),
                    "provedor": "local",
                    "modelo": "fallback-local",
                    "auxiliar_utilizado": False,
                    "modo_execucao": "local",
                    "fontes_estoque": estoque_itens,
                    "fontes_repositorio": trechos,
                    "fontes_web": web_itens,
                    "aviso": aviso,
                }

        if nvidia_key:
            try:
                resposta = chamar_nvidia_nim(_montar_mensagens_nvidia(contexto_completo), nvidia_key, nvidia_model)
                return {
                    "ok": True,
                    "resposta": resposta,
                    "provedor": "nvidia",
                    "modelo": nvidia_model,
                    "auxiliar_utilizado": False,
                    "modo_execucao": "fallback",
                    "motivo_roteamento": "Chave Gemini ausente — Auxiliar assumiu automaticamente",
                    "fontes_estoque": estoque_itens,
                    "fontes_repositorio": trechos,
                    "fontes_web": web_itens,
                    "aviso": "Chave Gemini ausente; respondido automaticamente pelo auxiliar NVIDIA.",
                }
            except Exception as exc:
                aviso = f"Falha ao chamar NVIDIA NIM ({type(exc).__name__}). Exibindo dados diretos."
                return {
                    "ok": True,
                    "resposta": _resposta_fallback_local(pergunta, segmento, estoque_itens, trechos, web_itens, aviso),
                    "provedor": "local",
                    "modelo": "fallback-local",
                    "auxiliar_utilizado": False,
                    "modo_execucao": "local",
                    "fontes_estoque": estoque_itens,
                    "fontes_repositorio": trechos,
                    "fontes_web": web_itens,
                    "aviso": aviso,
                }

        aviso = (
            "Nenhuma chave GEMINI_API_KEY ou NVIDIA_API_KEY configurada no servidor ainda. "
            "Configure as chaves nas variáveis de ambiente do servidor Oracle e nos Secrets do Supabase."
        )
        return {
            "ok": True,
            "resposta": _resposta_fallback_local(pergunta, segmento, estoque_itens, trechos, web_itens, aviso),
            "provedor": "local",
            "modelo": "consulta-direta",
            "auxiliar_utilizado": False,
            "modo_execucao": "local",
            "fontes_estoque": estoque_itens,
            "fontes_repositorio": trechos,
            "fontes_web": web_itens,
            "aviso": aviso,
        }

    # Modo legado/explícito: NVIDIA principal + fallback para Gemini
    if provedor == "nvidia" and nvidia_key:
        try:
            resposta = chamar_nvidia_nim(_montar_mensagens_nvidia(contexto_completo), nvidia_key, nvidia_model)
            return {
                "ok": True,
                "resposta": resposta,
                "provedor": "nvidia",
                "modelo": nvidia_model,
                "auxiliar_utilizado": False,
                "modo_execucao": "manual-nvidia",
                "fontes_estoque": estoque_itens,
                "fontes_repositorio": trechos,
                "fontes_web": web_itens,
            }
        except Exception as exc:
            if gemini_key:
                try:
                    resposta = chamar_gemini(pergunta, contexto_completo, gemini_key, gemini_model, historico=historico)
                    return {
                        "ok": True,
                        "resposta": resposta,
                        "provedor": "gemini",
                        "modelo": gemini_model,
                        "auxiliar_utilizado": False,
                        "modo_execucao": "fallback",
                        "fontes_estoque": estoque_itens,
                        "fontes_repositorio": trechos,
                        "fontes_web": web_itens,
                        "aviso": f"NVIDIA NIM indisponível ({type(exc).__name__}); respondido via Gemini.",
                    }
                except Exception:
                    pass
            return {
                "ok": True,
                "resposta": _resposta_fallback_local(
                    pergunta, segmento, estoque_itens, trechos, web_itens,
                    f"Falha ao chamar NVIDIA NIM ({type(exc).__name__}). Exibindo resultados diretos do estoque/catálogo/web.",
                ),
                "provedor": "local",
                "modelo": "fallback-local",
                "auxiliar_utilizado": False,
                "modo_execucao": "local",
                "fontes_estoque": estoque_itens,
                "fontes_repositorio": trechos,
                "fontes_web": web_itens,
                "aviso": type(exc).__name__,
            }

    if gemini_key:
        try:
            resposta = chamar_gemini(pergunta, contexto_completo, gemini_key, gemini_model, historico=historico)
            return {
                "ok": True,
                "resposta": resposta,
                "provedor": "gemini",
                "modelo": gemini_model,
                "auxiliar_utilizado": False,
                "modo_execucao": "economico",
                "fontes_estoque": estoque_itens,
                "fontes_repositorio": trechos,
                "fontes_web": web_itens,
            }
        except Exception as exc:
            aviso = f"Erro ao chamar Gemini ({type(exc).__name__}). Exibindo dados diretos."
    else:
        aviso = (
            "Nenhuma chave GEMINI_API_KEY ou NVIDIA_API_KEY configurada ainda. "
            "Configure as chaves nas variáveis de ambiente do servidor."
        )

    return {
        "ok": True,
        "resposta": _resposta_fallback_local(pergunta, segmento, estoque_itens, trechos, web_itens, aviso),
        "provedor": "local",
        "modelo": "consulta-direta",
        "auxiliar_utilizado": False,
        "modo_execucao": "local",
        "fontes_estoque": estoque_itens,
        "fontes_repositorio": trechos,
        "fontes_web": web_itens,
        "aviso": aviso,
    }


def _validar_jwt_supabase(auth_header: str) -> tuple[bool, str, str]:
    """Valida o access_token Supabase via /auth/v1/user com cache curto (60s)."""
    match = re.match(r"^Bearer\s+(\S+)$", (auth_header or "").strip(), re.IGNORECASE)
    if not match:
        return False, "Autenticação obrigatória.", ""
    token = match.group(1)
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    now = time.monotonic()

    with _JWT_CACHE_LOCK:
        cached = _JWT_CACHE.get(token_hash)
        if cached and cached[0] > now:
            return True, "", cached[1]
        if cached:
            _JWT_CACHE.pop(token_hash, None)

    supa_url = (os.environ.get("SUPABASE_URL") or DEFAULT_SUPABASE_URL).rstrip("/")
    supa_key = os.environ.get("SUPABASE_KEY") or DEFAULT_SUPABASE_KEY
    req = urllib.request.Request(
        f"{supa_url}/auth/v1/user",
        headers={"apikey": supa_key, "Authorization": f"Bearer {token}"},
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            if resp.status == 200:
                body = json.loads(resp.read().decode("utf-8", errors="replace"))
                user_id = str(body.get("id") or "").strip()
                with _JWT_CACHE_LOCK:
                    if len(_JWT_CACHE) > 256:
                        _JWT_CACHE.clear()
                    _JWT_CACHE[token_hash] = (now + _JWT_CACHE_TTL_S, user_id)
                return True, "", user_id
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            return False, "Sessão inválida ou expirada.", ""
        return False, f"Falha ao validar sessão (HTTP {exc.code}).", ""
    except Exception:
        return False, "Não foi possível validar sua sessão.", ""
    return False, "Sessão inválida.", ""


def _obter_roles_supabase(user_id: str, auth_header: str) -> set[str]:
    """Consulta papéis do usuário autenticado via RLS (zero service_role na VM)."""
    if not user_id:
        return set()
    now = time.monotonic()
    with _ROLE_CACHE_LOCK:
        cached = _ROLE_CACHE.get(user_id)
        if cached and cached[0] > now:
            return set(cached[1])
        if cached:
            _ROLE_CACHE.pop(user_id, None)

    supa_url = (os.environ.get("SUPABASE_URL") or DEFAULT_SUPABASE_URL).rstrip("/")
    supa_key = os.environ.get("SUPABASE_KEY") or DEFAULT_SUPABASE_KEY
    encoded_uid = urllib.parse.quote(user_id, safe="")
    req = urllib.request.Request(
        f"{supa_url}/rest/v1/user_roles?select=role&user_id=eq.{encoded_uid}",
        headers={
            "apikey": supa_key,
            "Authorization": auth_header.strip(),
            "Accept": "application/json",
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            if resp.status == 200:
                rows = json.loads(resp.read().decode("utf-8", errors="replace"))
                roles = {str(r.get("role") or "").strip() for r in rows if isinstance(r, dict) and r.get("role")}
                with _ROLE_CACHE_LOCK:
                    if len(_ROLE_CACHE) > 256:
                        _ROLE_CACHE.clear()
                    _ROLE_CACHE[user_id] = (now + _JWT_CACHE_TTL_S, roles)
                return set(roles)
    except Exception:
        return set()
    return set()


def _resolver_allow_origin(req_origin: str | None, host: str) -> tuple[str, bool]:
    raw_env = (os.environ.get("ALLOWED_ORIGINS") or "").strip()
    if not raw_env and host == "127.0.0.1":
        return "*", False
    allowed = [o.strip().rstrip("/") for o in (raw_env or DEFAULT_ALLOWED_ORIGINS).split(",") if o.strip()]
    req_norm = (req_origin or "").strip().rstrip("/")
    if req_norm and req_norm in allowed:
        return req_norm, True
    return (allowed[0] if allowed else "https://pulodogato-erp.g-autopecaseacessorios.workers.dev"), True


def _log_security_event(event: str, **fields: Any) -> None:
    payload = {"ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "event": event, **fields}
    print(json.dumps(payload, ensure_ascii=False), file=sys.stderr, flush=True)


def _check_rate_limit(client_ip: str) -> tuple[bool, int]:
    max_req = max(1, int(os.environ.get("BRIDGE_RATE_LIMIT_MAX") or "60"))
    window_s = max(1, int(os.environ.get("BRIDGE_RATE_LIMIT_WINDOW_S") or "60"))
    now = time.monotonic()
    with _RATE_LOCK:
        if len(_RATE_BUCKETS) > 1024:
            _RATE_BUCKETS.clear()
        recent = [t for t in _RATE_BUCKETS.get(client_ip, []) if now - t < window_s]
        if len(recent) >= max_req:
            _RATE_BUCKETS[client_ip] = recent
            retry_after = max(1, int(window_s - (now - recent[0])))
            return False, retry_after
        recent.append(now)
        _RATE_BUCKETS[client_ip] = recent
    return True, 0


def _criar_handler(require_auth: bool = False, host: str = "127.0.0.1"):
    class EspecialistaHTTPHandler(BaseHTTPRequestHandler):
        def _send_json(self, code: int, body: dict[str, Any], extra_headers: dict[str, str] | None = None) -> None:
            raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
            allow_origin, use_vary = _resolver_allow_origin(self.headers.get("Origin"), host)
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Access-Control-Allow-Origin", allow_origin)
            if use_vary:
                self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("X-Content-Type-Options", "nosniff")
            for hk, hv in (extra_headers or {}).items():
                self.send_header(hk, hv)
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            return

        def do_OPTIONS(self) -> None:  # noqa: N802
            self._send_json(200, {"ok": True})

        def do_GET(self) -> None:  # noqa: N802
            if self.path.rstrip("/") == "/health":
                try:
                    import pypdf  # noqa: F401
                    has_pypdf = True
                except ImportError:
                    has_pypdf = False
                self._send_json(
                    200,
                    {
                        "ok": True,
                        "provider": os.environ.get("AI_PROVIDER", "gemini"),
                        "nvidia_configured": bool(os.environ.get("NVIDIA_API_KEY")),
                        "gemini_configured": bool(os.environ.get("GEMINI_API_KEY")),
                        "google_search_enabled": True,
                        "pypdf_available": has_pypdf,
                        "sefaz_dfe_available": bool(sefaz_dfe_bridge and sefaz_dfe_bridge.CRYPTOGRAPHY_AVAILABLE),
                        "sefaz_emissao_available": bool(sefaz_emissao and sefaz_dfe_bridge and sefaz_dfe_bridge.CRYPTOGRAPHY_AVAILABLE),
                        "a1_vault_configured": bool(sefaz_dfe_bridge and sefaz_dfe_bridge.tem_cofre_a1()),
                        "auth_required": require_auth,
                    },
                )
                return
            self._send_json(404, {"ok": False, "erro": "Rota não encontrada."})

        def do_POST(self) -> None:  # noqa: N802
            client_ip = (self.headers.get("X-Forwarded-For") or "").split(",")[0].strip() or self.client_address[0]
            route = self.path.rstrip("/")

            allowed_rate, retry_after = _check_rate_limit(client_ip)
            if not allowed_rate:
                _log_security_event("rate_limit_exceeded", ip=client_ip, route=route, status=429)
                self._send_json(
                    429,
                    {"ok": False, "erro": "Muitas requisições. Aguarde antes de tentar novamente."},
                    extra_headers={"Retry-After": str(retry_after)},
                )
                return

            caller_roles: set[str] = set()
            auth_header = self.headers.get("Authorization") or ""
            if require_auth:
                ok_auth, err_auth, caller_uid = _validar_jwt_supabase(auth_header)
                if not ok_auth:
                    _log_security_event("auth_rejected", ip=client_ip, route=route, status=401)
                    self._send_json(401, {"ok": False, "erro": err_auth})
                    return
                if route.startswith("/sefaz-dfe/"):
                    caller_roles = _obter_roles_supabase(caller_uid, auth_header)
                    if route == "/sefaz-dfe/salvar-certificado" and "admin" not in caller_roles:
                        _log_security_event("rbac_denied", ip=client_ip, route=route, status=403)
                        self._send_json(403, {"ok": False, "erro": "Apenas administradores podem atualizar o Certificado Digital A1."})
                        return
                    if route != "/sefaz-dfe/salvar-certificado" and not (caller_roles & _SEFAZ_READ_ROLES):
                        _log_security_event("rbac_denied", ip=client_ip, route=route, status=403)
                        self._send_json(403, {"ok": False, "erro": "Sem permissão para consultar a SEFAZ."})
                        return
                elif route.startswith("/sefaz-nfe/"):
                    caller_roles = _obter_roles_supabase(caller_uid, auth_header)
                    if not (caller_roles & _SEFAZ_EMISSAO_ROLES):
                        _log_security_event("rbac_denied", ip=client_ip, route=route, status=403)
                        self._send_json(403, {"ok": False, "erro": "Sem permissão para emitir ou cancelar documentos fiscais."})
                        return

            raw_len = (self.headers.get("Content-Length") or "0").strip()
            try:
                length = int(raw_len)
            except ValueError:
                self._send_json(400, {"ok": False, "erro": "Content-Length inválido."})
                return
            if length < 0:
                self._send_json(400, {"ok": False, "erro": "Content-Length inválido."})
                return
            if length > MAX_BODY_BYTES:
                _log_security_event("payload_too_large", ip=client_ip, route=route, status=413, content_length=length)
                self._send_json(413, {"ok": False, "erro": "Payload excede o limite máximo permitido."})
                return
            raw_body = self.rfile.read(length) if length > 0 else b""

            if route == "/extract-pdf":
                try:
                    content_type = (self.headers.get("Content-Type") or "").lower()
                    if "application/json" in content_type:
                        payload = json.loads(raw_body.decode("utf-8"))
                        pdf_bytes = base64.b64decode(payload.get("base64", ""))
                    else:
                        pdf_bytes = raw_body
                    if len(pdf_bytes) > MAX_PDF_BYTES:
                        _log_security_event("pdf_too_large", ip=client_ip, route=route, status=413, bytes=len(pdf_bytes))
                        self._send_json(413, {"ok": False, "erro": "PDF excede o limite máximo de 10 MB."})
                        return
                    if not pdf_bytes.startswith(b"%PDF-"):
                        self._send_json(400, {"ok": False, "erro": "Arquivo inválido: envie um PDF válido."})
                        return
                    res = extrair_texto_pdf_bytes(pdf_bytes)
                    self._send_json(200 if res.get("ok") else 422, res)
                except Exception as exc:
                    _log_security_event("extract_pdf_error", ip=client_ip, route=route, status=400, error_type=type(exc).__name__)
                    self._send_json(400, {"ok": False, "erro": "Não foi possível processar o arquivo PDF."})
                return

            if route == "/pesquisar-peca":
                try:
                    payload = json.loads(raw_body.decode("utf-8") or "{}")
                    if not isinstance(payload, dict):
                        payload = {}
                    res = pesquisar_peca_web(payload, config_override=payload.get("config") if isinstance(payload.get("config"), dict) else None)
                    self._send_json(200 if res.get("ok") else 422, res)
                except Exception as exc:
                    _log_security_event("pesquisar_peca_error", ip=client_ip, route=route, status=500, error_type=type(exc).__name__)
                    self._send_json(500, {"ok": False, "erro": "Erro interno ao pesquisar a peça na internet."})
                return

            if route == "/chat":
                try:
                    payload = json.loads(raw_body.decode("utf-8") or "{}")
                    pergunta = str(payload.get("pergunta") or "").strip()
                    if not pergunta:
                        self._send_json(400, {"ok": False, "erro": "Campo 'pergunta' é obrigatório."})
                        return
                    cfg_req = payload.get("config") or {}
                    modo_req = str(
                        payload.get("modo_auxiliar")
                        or cfg_req.get("modo_auxiliar")
                        or ("sempre" if (payload.get("usar_auxiliar") or cfg_req.get("usar_auxiliar_nvidia")) else "auto")
                    )
                    res = responder_consulta(
                        pergunta,
                        segmento=str(payload.get("segmento") or "Todos"),
                        historico=payload.get("historico") or [],
                        repositorio_trechos=payload.get("repositorio_trechos") or [],
                        fontes_estoque=payload.get("fontes_estoque") if isinstance(payload.get("fontes_estoque"), list) else None,
                        modo_auxiliar=modo_req,
                        buscar_web=bool(payload.get("buscar_web", True)),
                        consultar_estoque=bool(payload.get("consultar_estoque", True)),
                        config_override=cfg_req,
                    )
                    self._send_json(200, res)
                except Exception as exc:
                    _log_security_event("chat_error", ip=client_ip, route=route, status=500, error_type=type(exc).__name__)
                    self._send_json(500, {"ok": False, "erro": "Erro interno ao processar a solicitação."})
                return

            if route in ("/sefaz-dfe/listar", "/sefaz-dfe/baixar", "/sefaz-dfe/baixar-lote", "/sefaz-dfe/salvar-certificado"):
                if not sefaz_dfe_bridge:
                    self._send_json(501, {"ok": False, "erro": "Módulo sefaz_dfe_bridge indisponível no servidor local."})
                    return
                try:
                    payload = json.loads(raw_body.decode("utf-8") or "{}")
                    if not isinstance(payload, dict):
                        payload = {}
                    # Sempre sobrescreve _is_admin server-side
                    payload["_is_admin"] = bool("admin" in caller_roles) if require_auth else True
                    if route == "/sefaz-dfe/listar":
                        res = sefaz_dfe_bridge.listar_notas_dfe(payload)
                        self._send_json(200, res)
                    elif route == "/sefaz-dfe/baixar":
                        res = sefaz_dfe_bridge.baixar_xml_dfe(payload)
                        self._send_json(200 if res.get("ok") else 422, res)
                    elif route == "/sefaz-dfe/salvar-certificado":
                        res = sefaz_dfe_bridge.salvar_certificado_local(
                            str(payload.get("pfxBase64") or ""),
                            str(payload.get("arquivo") or "certificado-a1.pfx"),
                            pfx_password=str(payload.get("pfxPassword") or ""),
                        )
                        self._send_json(200, res)
                    else:
                        res = sefaz_dfe_bridge.baixar_lote_dfe(payload)
                        self._send_json(200, res)
                except ValueError as exc:
                    self._send_json(400, {"ok": False, "erro": str(exc)})
                except FileNotFoundError as exc:
                    self._send_json(404, {"ok": False, "erro": str(exc)})
                except Exception as exc:
                    _log_security_event("sefaz_bridge_error", ip=client_ip, route=route, status=500, error_type=type(exc).__name__)
                    self._send_json(500, {"ok": False, "erro": "Erro interno ao processar a solicitação."})
                return

            if route in ("/sefaz-nfe/status", "/sefaz-nfe/emitir", "/sefaz-nfe/cancelar", "/sefaz-nfe/consultar"):
                if not sefaz_emissao:
                    self._send_json(501, {"ok": False, "erro": "Módulo sefaz_emissao indisponível no servidor."})
                    return
                try:
                    payload = json.loads(raw_body.decode("utf-8") or "{}")
                    if not isinstance(payload, dict):
                        payload = {}
                    payload["_is_admin"] = bool("admin" in caller_roles) if require_auth else True
                    if route == "/sefaz-nfe/status":
                        res = sefaz_emissao.status_servico_sefaz(payload)
                        self._send_json(200, res)
                    elif route == "/sefaz-nfe/emitir":
                        res = sefaz_emissao.emitir_nfe_sefaz(payload)
                        self._send_json(200 if res.get("ok") else 422, res)
                    elif route == "/sefaz-nfe/cancelar":
                        res = sefaz_emissao.cancelar_nfe_sefaz(payload)
                        self._send_json(200 if res.get("ok") else 422, res)
                    else:
                        res = sefaz_emissao.consultar_protocolo_sefaz(payload)
                        self._send_json(200 if res.get("ok") else 422, res)
                except ValueError as exc:
                    self._send_json(400, {"ok": False, "erro": str(exc)})
                except FileNotFoundError as exc:
                    self._send_json(404, {"ok": False, "erro": str(exc)})
                except Exception as exc:
                    _log_security_event("sefaz_emissao_error", ip=client_ip, route=route, status=500, error_type=type(exc).__name__)
                    self._send_json(500, {"ok": False, "erro": "Erro interno ao transmitir para a SEFAZ MS."})
                return

            self._send_json(404, {"ok": False, "erro": "Rota não encontrada."})

    return EspecialistaHTTPHandler


def executar_servidor_http(port: int = 8765, host: str | None = None) -> None:
    bind_host = (host or os.environ.get("HOST") or "127.0.0.1").strip()
    env_auth = (os.environ.get("BRIDGE_REQUIRE_AUTH") or "").strip().lower()
    require_auth = bind_host != "127.0.0.1" or env_auth in ("1", "true", "yes")
    server = ThreadingHTTPServer((bind_host, port), _criar_handler(require_auth=require_auth, host=bind_host))
    print(f"Agente Autopeças PULO DO GATO ouvindo em http://{bind_host}:{port} (auth={require_auth})")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()


def _formatar_estoque_cli(res: dict[str, Any]) -> str:
    if not res.get("ok"):
        return f"Erro ao consultar Supabase: {res.get('erro')}"
    itens = res.get("itens") or []
    if not itens:
        return "Nenhuma peça encontrada no catálogo para esse filtro."
    linhas = [f"Encontradas {len(itens)} peça(s) no catálogo PULO DO GATO:\n"]
    for p in itens:
        cod = p.get("codigo_fabrica") or p.get("codigo") or "—"
        linhas.append(
            f"- {p.get('nome', '')} | Cód: {cod} | Marca: {p.get('marca') or '—'} | "
            f"Tipo: {p.get('tipo_veiculo') or '—'} | Estoque: {p.get('estoque_total', 0)} un | "
            f"Preço: R$ {p.get('preco_venda', 0)} | Aplic: {p.get('aplicacao') or '—'}"
        )
    return "\n".join(linhas)


def main() -> int:
    load_env_files()
    parser = argparse.ArgumentParser(description="Especialista Sênior em Autopeças — PULO DO GATO")
    parser.add_argument("consulta", nargs="?", help="Pergunta técnica ou pedido de peça")
    parser.add_argument("--estoque", help="Consulta direta no catálogo Supabase")
    parser.add_argument("--codigo", help="Consulta direta por código/referência")
    parser.add_argument("--web", help="Pesquisa rápida na internet (DuckDuckGo)")
    parser.add_argument("--segmento", default="Todos", help="Carro, Moto, Pesado, Agrícola ou Todos")
    parser.add_argument("--serve", action="store_true", help="Inicia ponte HTTP para o SaaS")
    parser.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"), help="Host de escuta (padrão 127.0.0.1)")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8765")), help="Porta HTTP (padrão 8765)")
    parser.add_argument("--json", action="store_true", help="Imprime saída em JSON")
    args = parser.parse_args()

    if args.serve:
        executar_servidor_http(args.port, args.host)
        return 0

    if args.estoque:
        res = buscar_estoque_supabase(args.estoque, tipo_veiculo="" if args.segmento == "Todos" else args.segmento)
        print(json.dumps(res, ensure_ascii=False, indent=2) if args.json else _formatar_estoque_cli(res))
        return 0

    if args.codigo:
        res = buscar_por_codigo_referencia(args.codigo)
        print(json.dumps(res, ensure_ascii=False, indent=2) if args.json else _formatar_estoque_cli(res))
        return 0

    if args.web:
        res = buscar_internet_duckduckgo(args.web)
        if args.json:
            print(json.dumps(res, ensure_ascii=False, indent=2))
        else:
            for item in res.get("itens") or []:
                print(f"- {item['titulo']}\n  {item['url']}\n  {item['resumo']}\n")
        return 0

    if args.consulta:
        res = responder_consulta(args.consulta, segmento=args.segmento)
        print(json.dumps(res, ensure_ascii=False, indent=2) if args.json else res["resposta"])
        return 0

    # Chat interativo
    print("=== Especialista Sênior PULO DO GATO (Carros · Motos · Caminhões · Agrícola) ===")
    print("Comandos: /estoque <termo> | /web <termo> | /baixo | /reset | /sair\n")
    historico: list[dict[str, str]] = []
    while True:
        try:
            entrada = input("Você: ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\nEncerrado.")
            break
        if not entrada:
            continue
        if entrada.lower() in ("/sair", "sair", "exit", "quit"):
            break
        if entrada.lower() == "/reset":
            historico.clear()
            print("Histórico reiniciado.\n")
            continue
        if entrada.lower().startswith("/estoque "):
            print(_formatar_estoque_cli(buscar_estoque_supabase(entrada[9:].strip())), "\n")
            continue
        if entrada.lower().startswith("/web "):
            w = buscar_internet_duckduckgo(entrada[5:].strip())
            for it in w.get("itens") or []:
                print(f"- {it['titulo']} -> {it['url']}\n  {it['resumo']}")
            print()
            continue
        if entrada.lower() == "/baixo":
            print(_formatar_estoque_cli(listar_estoque_baixo()), "\n")
            continue

        res = responder_consulta(entrada, segmento=args.segmento, historico=historico)
        print(f"\nEspecialista ({res.get('modelo')}):\n{res['resposta']}\n")
        historico.append({"role": "user", "content": entrada})
        historico.append({"role": "assistant", "content": res["resposta"]})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

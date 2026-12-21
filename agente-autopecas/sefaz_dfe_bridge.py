#!/usr/bin/env python3
"""Ponte local HTTP/1.1 mTLS para SEFAZ DistDFe (Ambiente Nacional).

Resolve a limitação da Edge Function em nuvem (HTTP/2 vs HTTP/1.1 obrigatório da SEFAZ)
executando consultas `NFeDistribuicaoDFe` (NSU, chave e baixa em lote) e manifestação
`Ciência da Operação (210210)` via `http.client.HTTPSConnection` (HTTP/1.1 puro) com
Certificado Digital A1 (.pfx) via `cryptography`.

Nenhuma credencial, senha ou token é fixado no código-fonte: tudo é lido do payload
da requisição autenticado, da tabela `configuracoes`/Storage do Supabase ou de variáveis
de ambiente (`SEFAZ_PFX_PATH`, `SEFAZ_PFX_PASSWORD`).
"""

from __future__ import annotations

import base64
import gzip
import hashlib
import http.client
import json
import os
import re
import ssl
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterator

try:
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.serialization import pkcs12

    CRYPTOGRAPHY_AVAILABLE = True
except ImportError:  # pragma: no cover
    CRYPTOGRAPHY_AVAILABLE = False

DEFAULT_SUPABASE_URL = "https://kxloxvlguxvvqckiahur.supabase.co"
DEFAULT_SUPABASE_KEY = "sb_publishable_Ml4kZ3wdccfCZ_TAiu1tzg__-mgizb7"

UF_CODES: dict[str, str] = {
    "RO": "11", "AC": "12", "AM": "13", "RR": "14", "PA": "15", "AP": "16", "TO": "17",
    "MA": "21", "PI": "22", "CE": "23", "RN": "24", "PB": "25", "PE": "26", "AL": "27",
    "SE": "28", "BA": "29", "MG": "31", "ES": "32", "RJ": "33", "SP": "35", "PR": "41",
    "SC": "42", "RS": "43", "MS": "50", "MT": "51", "GO": "52", "DF": "53",
}

DIST_ENDPOINTS = {
    "1": "https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx",
    "2": "https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx",
}

EVENTO_ENDPOINTS = {
    "1": "https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx",
    "2": "https://hom.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx",
}

SOAP_ACTIONS = {
    "dist": "http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse",
    "evento": "http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4/nfeRecepcaoEventoNF",
}

LOCAL_CERTS_DIR = Path(__file__).resolve().parent / ".local-certs"
A1_VAULT_FILE = LOCAL_CERTS_DIR / "a1-vault.enc"
A1_VAULT_AAD = b"pulodogato:a1-vault:v1"
_CACHE_PROC_NFE: dict[str, str] = {}


def _limpar_digitos(valor: Any) -> str:
    return re.sub(r"\D", "", str(valor or ""))


def _local_name(tag: str) -> str:
    return tag.split("}", 1)[-1] if "}" in tag else tag


def _find_text(el: ET.Element | None, *tag_names: str) -> str:
    if el is None:
        return ""
    targets = {t.lower() for t in tag_names}
    for node in el.iter():
        if _local_name(node.tag).lower() in targets and node.text and node.text.strip():
            return node.text.strip()
    return ""


def _find_child(el: ET.Element | None, tag_name: str) -> ET.Element | None:
    if el is None:
        return None
    target = tag_name.lower()
    for node in el.iter():
        if _local_name(node.tag).lower() == target:
            return node
    return None


def _http_request_raw(
    url: str,
    *,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    body: bytes | None = None,
    timeout: int = 25,
) -> tuple[int, bytes]:
    req = urllib.request.Request(url, data=body, method=method)
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.status, resp.read()


def _carregar_config_supabase(config: dict[str, Any]) -> tuple[str, dict[str, str], dict[str, str]]:
    base_url = (
        str(config.get("supabase_url") or os.environ.get("SUPABASE_URL") or DEFAULT_SUPABASE_URL)
        .strip()
        .rstrip("/")
    )
    api_key = str(config.get("supabase_key") or os.environ.get("SUPABASE_KEY") or DEFAULT_SUPABASE_KEY).strip()
    bearer = str(config.get("supabase_access_token") or os.environ.get("SUPABASE_ACCESS_TOKEN") or api_key).strip()
    headers = {
        "apikey": api_key,
        "Authorization": f"Bearer {bearer}",
        "Accept": "application/json",
    }

    config_map: dict[str, str] = {}
    try:
        status, raw = _http_request_raw(
            f"{base_url}/rest/v1/configuracoes?select=chave,valor",
            headers=headers,
            timeout=15,
        )
        if 200 <= status < 300 and raw:
            rows = json.loads(raw.decode("utf-8", errors="replace"))
            if isinstance(rows, list):
                for row in rows:
                    chave = str(row.get("chave") or "").strip()
                    if chave:
                        config_map[chave] = str(row.get("valor") or "")
    except Exception:
        # Se não houver sessão autenticada ou rede Supabase, seguimos com payload/env
        pass

    return base_url, headers, config_map


def _baixar_pfx_supabase_storage(
    base_url: str,
    headers: dict[str, str],
    arquivo_preferido: str = "",
) -> bytes | None:
    storage_headers = {k: v for k, v in headers.items() if k.lower() != "accept"}

    candidatos: list[str] = []
    if arquivo_preferido:
        candidatos.append(arquivo_preferido)

    try:
        list_body = json.dumps({"prefix": "empresa/", "limit": 20}).encode("utf-8")
        _, raw_list = _http_request_raw(
            f"{base_url}/storage/v1/object/list/certificados-a1",
            method="POST",
            headers={**storage_headers, "Content-Type": "application/json"},
            body=list_body,
            timeout=15,
        )
        items = json.loads(raw_list.decode("utf-8", errors="replace"))
        if isinstance(items, list):
            for item in items:
                nome = str(item.get("name") or "")
                if re.search(r"\.(pfx|p12)$", nome, re.IGNORECASE) and nome not in candidatos:
                    candidatos.append(nome)
    except Exception:
        pass

    for nome in candidatos:
        encoded_path = urllib.parse.quote(f"empresa/{nome}", safe="/")
        for url_dl in (
            f"{base_url}/storage/v1/object/authenticated/certificados-a1/{encoded_path}",
            f"{base_url}/storage/v1/object/certificados-a1/{encoded_path}",
        ):
            try:
                status, data = _http_request_raw(
                    url_dl,
                    headers=storage_headers,
                    timeout=20,
                )
                if 200 <= status < 300 and data:
                    return data
            except Exception:
                continue

    return None


def _buscar_pfx_local_dir() -> bytes | None:
    if not LOCAL_CERTS_DIR.is_dir():
        return None
    arquivos = sorted(
        (p for p in LOCAL_CERTS_DIR.iterdir() if p.is_file() and re.search(r"\.(pfx|p12)$", p.name, re.IGNORECASE)),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    for arq in arquivos:
        try:
            data = arq.read_bytes()
            if data:
                return data
        except OSError:
            continue
    return None


MAX_PFX_BYTES = 256 * 1024


def _obter_chave_cofre() -> bytes | None:
    raw = (os.environ.get("A1_VAULT_KEY") or "").strip()
    if not raw:
        return None
    return hashlib.sha256(raw.encode("utf-8")).digest()


def tem_cofre_a1() -> bool:
    return bool(_obter_chave_cofre() and A1_VAULT_FILE.is_file())


def salvar_cofre_a1(pfx_bytes: bytes, password: str, filename: str = "certificado-a1.pfx") -> dict[str, Any]:
    """Salva o Certificado A1 (.pfx + senha) cifrado com AES-256-GCM em disco (0600)."""
    if not CRYPTOGRAPHY_AVAILABLE:
        raise RuntimeError("Biblioteca 'cryptography' não instalada no Python.")
    key = _obter_chave_cofre()
    if not key:
        raise RuntimeError("A1_VAULT_KEY não configurada no servidor.")
    if not pfx_bytes:
        raise ValueError("Arquivo .pfx vazio.")
    if len(pfx_bytes) > MAX_PFX_BYTES:
        raise ValueError("Arquivo .pfx excede o limite máximo de 256 KB.")
    if pfx_bytes[0] != 0x30:
        raise ValueError("Arquivo .pfx inválido.")
    if not password:
        raise ValueError("Senha do Certificado Digital A1 é obrigatória.")

    try:
        private_key, cert, _ = pkcs12.load_key_and_certificates(pfx_bytes, password.encode("utf-8"))
    except Exception as exc:
        raise ValueError("Senha do Certificado Digital A1 incorreta ou arquivo .pfx incompatível.") from exc
    if private_key is None or cert is None:
        raise ValueError("Certificado A1 inválido: chave privada ou certificado X.509 ausente no .pfx.")

    safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", Path(filename or "certificado-a1.pfx").name)
    if not re.search(r"\.(pfx|p12)$", safe_name, re.IGNORECASE):
        safe_name += ".pfx"

    payload_bytes = json.dumps(
        {
            "pfx_b64": base64.b64encode(pfx_bytes).decode("ascii"),
            "password": password,
            "arquivo": safe_name,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        },
        ensure_ascii=False,
    ).encode("utf-8")

    nonce = os.urandom(12)
    ciphertext = AESGCM(key).encrypt(nonce, payload_bytes, A1_VAULT_AAD)
    blob = b"\x01" + nonce + ciphertext

    LOCAL_CERTS_DIR.mkdir(parents=True, exist_ok=True)
    tmp_path = A1_VAULT_FILE.with_suffix(".enc.tmp")
    tmp_path.write_bytes(blob)
    try:
        os.chmod(tmp_path, 0o600)
    except OSError:
        pass
    os.replace(tmp_path, A1_VAULT_FILE)
    try:
        os.chmod(A1_VAULT_FILE, 0o600)
    except OSError:
        pass

    return {"ok": True, "vault": True, "arquivo": safe_name, "tamanho": len(pfx_bytes)}


def carregar_cofre_a1() -> tuple[bytes, str] | None:
    """Carrega (pfx_bytes, password) do cofre AES-256-GCM no servidor."""
    if not CRYPTOGRAPHY_AVAILABLE:
        return None
    key = _obter_chave_cofre()
    if not key or not A1_VAULT_FILE.is_file():
        return None
    try:
        blob = A1_VAULT_FILE.read_bytes()
        if len(blob) < 14 or blob[0] != 1:
            return None
        nonce = blob[1:13]
        ciphertext = blob[13:]
        plaintext = AESGCM(key).decrypt(nonce, ciphertext, A1_VAULT_AAD)
        data = json.loads(plaintext.decode("utf-8"))
        pfx_bytes = base64.b64decode(str(data.get("pfx_b64") or ""))
        password = str(data.get("password") or "")
        if not pfx_bytes or not password:
            return None
        return pfx_bytes, password
    except Exception:
        return None


def salvar_certificado_local(pfx_base64: str, filename: str = "certificado-a1.pfx", pfx_password: str = "") -> dict[str, Any]:
    """Salva o A1 no cofre AES-256-GCM (quando A1_VAULT_KEY + senha presentes) ou fallback local."""
    password = str(pfx_password or "")
    has_vault_key = bool(_obter_chave_cofre())

    if password and has_vault_key:
        if pfx_base64 and str(pfx_base64).strip():
            raw = base64.b64decode(str(pfx_base64).strip())
        else:
            existing = carregar_cofre_a1()
            if not existing:
                raise ValueError("Envie o arquivo .pfx antes de atualizar apenas a senha.")
            raw = existing[0]
        res = salvar_cofre_a1(raw, password, filename)
        if LOCAL_CERTS_DIR.is_dir():
            for p in LOCAL_CERTS_DIR.iterdir():
                if p.is_file() and re.search(r"\.(pfx|p12)$", p.name, re.IGNORECASE):
                    try:
                        p.unlink()
                    except OSError:
                        pass
        return res

    if not pfx_base64 or not str(pfx_base64).strip():
        raise ValueError("Conteúdo base64 do certificado .pfx é obrigatório.")
    raw = base64.b64decode(str(pfx_base64).strip())
    if not raw:
        raise ValueError("Arquivo .pfx vazio.")
    if len(raw) > MAX_PFX_BYTES:
        raise ValueError("Arquivo .pfx excede o limite máximo de 256 KB.")
    if raw[0] != 0x30:
        raise ValueError("Arquivo .pfx inválido.")
    LOCAL_CERTS_DIR.mkdir(parents=True, exist_ok=True)
    safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", Path(filename or "certificado-a1.pfx").name)
    if not re.search(r"\.(pfx|p12)$", safe_name, re.IGNORECASE):
        safe_name += ".pfx"
    destino = LOCAL_CERTS_DIR / safe_name
    destino.write_bytes(raw)
    return {"ok": True, "vault": False, "arquivo": safe_name, "tamanho": len(raw)}


def carregar_certificado_a1(
    payload: dict[str, Any],
    config_map: dict[str, str],
    base_url: str,
    headers: dict[str, str],
    allow_auto_hydrate_vault: bool = False,
) -> dict[str, Any]:
    """Carrega chave privada, cadeia PEM e DER do Certificado Digital A1 (.pfx/.p12)."""
    if not CRYPTOGRAPHY_AVAILABLE:
        raise RuntimeError("Biblioteca 'cryptography' não instalada no Python para leitura de Certificado A1 (.pfx).")

    loaded_from_vault = False
    pfx_bytes: bytes | None = None
    password = ""

    # Prioridade 1: cofre AES-256-GCM server-side (permite estoque/vendedor sem baixar .pfx no navegador)
    vault_data = carregar_cofre_a1()
    if vault_data is not None:
        pfx_bytes, password = vault_data
        loaded_from_vault = True
    else:
        password = str(
            payload.get("pfxPassword")
            or config_map.get("nfe_certificado_senha")
            or os.environ.get("SEFAZ_PFX_PASSWORD")
            or ""
        )
        if not password:
            raise ValueError(
                "Senha do Certificado Digital A1 não informada/configurada. Salve a senha em Configuração Fiscal -> Certificado Digital A1."
            )

        if payload.get("pfxBase64"):
            pfx_bytes = base64.b64decode(str(payload["pfxBase64"]))
        else:
            pfx_path_str = str(payload.get("pfxPath") or os.environ.get("SEFAZ_PFX_PATH") or "").strip()
            if pfx_path_str and Path(pfx_path_str).is_file():
                pfx_bytes = Path(pfx_path_str).read_bytes()

        if not pfx_bytes:
            pfx_bytes = _buscar_pfx_local_dir()

        if not pfx_bytes:
            arquivo = config_map.get("nfe_certificado_arquivo", "")
            pfx_bytes = _baixar_pfx_supabase_storage(base_url, headers, arquivo_preferido=arquivo)

        if not pfx_bytes:
            raise FileNotFoundError(
                "Certificado Digital A1 (.pfx) não encontrado no cofre do servidor nem no Storage. Peça ao administrador para validar em Configuração Fiscal."
            )

    try:
        private_key, cert, additional_certs = pkcs12.load_key_and_certificates(
            pfx_bytes, password.encode("utf-8")
        )
    except Exception as exc:
        raise ValueError(
            f"Senha do Certificado Digital A1 incorreta ou arquivo .pfx incompatível ({exc})."
        ) from exc

    if private_key is None or cert is None:
        raise ValueError("Certificado A1 inválido: chave privada ou certificado X.509 ausente no .pfx.")

    if allow_auto_hydrate_vault and not loaded_from_vault and _obter_chave_cofre() and not tem_cofre_a1():
        try:
            salvar_cofre_a1(pfx_bytes, password, config_map.get("nfe_certificado_arquivo") or "certificado-a1.pfx")
        except Exception:
            pass

    certs_ordenados = [cert] + list(additional_certs or [])
    cert_chain_pem = b"\n".join(
        c.public_bytes(serialization.Encoding.PEM) for c in certs_ordenados
    )
    key_pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    )
    cert_der_b64 = base64.b64encode(cert.public_bytes(serialization.Encoding.DER)).decode("ascii")

    return {
        "private_key": private_key,
        "cert_chain_pem": cert_chain_pem,
        "key_pem": key_pem,
        "cert_der_b64": cert_der_b64,
    }


@contextmanager
def _criar_ssl_context(cert_chain_pem: bytes, key_pem: bytes) -> Iterator[ssl.SSLContext]:
    with tempfile.TemporaryDirectory(prefix="sefaz_a1_") as tmp_dir:
        tmp = Path(tmp_dir)
        cert_file = tmp / "cert.pem"
        key_file = tmp / "key.pem"
        cert_file.write_bytes(cert_chain_pem)
        key_file.write_bytes(key_pem)

        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        ctx.load_cert_chain(certfile=str(cert_file), keyfile=str(key_file))
        yield ctx


def post_soap_http11(
    url_str: str,
    soap_xml: str,
    ssl_ctx: ssl.SSLContext,
    *,
    soap_action: str = "",
    timeout: int = 35,
) -> str:
    """Envia envelope SOAP 1.2 estritamente em HTTP/1.1 via mTLS."""
    parsed = urllib.parse.urlparse(url_str)
    host = parsed.hostname or ""
    port = parsed.port or 443
    path = parsed.path or "/"
    if parsed.query:
        path = f"{path}?{parsed.query}"

    conn = http.client.HTTPSConnection(host, port, context=ssl_ctx, timeout=timeout)
    try:
        payload_bytes = soap_xml.encode("utf-8")
        content_type = (
            f'application/soap+xml; charset=utf-8; action="{soap_action}"'
            if soap_action
            else "application/soap+xml; charset=utf-8"
        )
        headers = {
            "Host": host,
            "Content-Type": content_type,
            "Content-Length": str(len(payload_bytes)),
            "Connection": "close",
        }
        if soap_action:
            headers["SOAPAction"] = f'"{soap_action}"'
        conn.request("POST", path, body=payload_bytes, headers=headers)
        resp = conn.getresponse()
        raw = resp.read().decode("utf-8", errors="replace")
        if resp.status >= 400 and "<soap" not in raw.lower() and "<retDistDFeInt" not in raw:
            raise RuntimeError(f"SEFAZ retornou HTTP {resp.status}: {raw[:300]}")
        return raw
    finally:
        conn.close()


def build_dist_dfe_soap(
    *,
    tp_amb: str,
    c_uf_autor: str,
    cnpj: str,
    chave_acesso: str | None = None,
    ult_nsu: str = "0",
) -> str:
    """Monta envelope SOAP 1.2 oficial para NFeDistribuicaoDFe (versão 1.01)."""
    if chave_acesso:
        chave_limpa = _limpar_digitos(chave_acesso)
        inner = f"<consChNFe><chNFe>{chave_limpa}</chNFe></consChNFe>"
    else:
        nsu_fmt = _limpar_digitos(ult_nsu or "0").zfill(15)[-15:]
        inner = f"<distNSU><ultNSU>{nsu_fmt}</ultNSU></distNSU>"

    cnpj_limpo = _limpar_digitos(cnpj).zfill(14)[-14:]
    c_uf_fmt = _limpar_digitos(c_uf_autor or "50").zfill(2)[-2:]

    return (
        '<?xml version="1.0" encoding="utf-8"?>'
        '<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '
        'xmlns:xsd="http://www.w3.org/2001/XMLSchema" '
        'xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">'
        "<soap12:Body>"
        '<nfeDistDFeInteresse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe">'
        "<nfeDadosMsg>"
        '<distDFeInt versao="1.01" xmlns="http://www.portalfiscal.inf.br/nfe">'
        f"<tpAmb>{tp_amb}</tpAmb>"
        f"<cUFAutor>{c_uf_fmt}</cUFAutor>"
        f"<CNPJ>{cnpj_limpo}</CNPJ>"
        f"{inner}"
        "</distDFeInt>"
        "</nfeDadosMsg>"
        "</nfeDistDFeInteresse>"
        "</soap12:Body>"
        "</soap12:Envelope>"
    )


def build_manifestacao_soap(
    *,
    chave_acesso: str,
    cnpj: str,
    tp_amb: str,
    private_key: Any,
    cert_der_b64: str,
    tp_evento: str = "210210",
    desc_evento: str = "Ciencia da Operacao",
    dh_evento: str | None = None,
) -> str:
    """Monta e assina evento de Manifestação do Destinatário (210210 ou 210200) em C14N estrito."""
    if not CRYPTOGRAPHY_AVAILABLE:
        raise RuntimeError("Biblioteca 'cryptography' necessária para assinar evento da SEFAZ.")

    chave_limpa = _limpar_digitos(chave_acesso)
    cnpj_limpo = _limpar_digitos(cnpj).zfill(14)[-14:]
    n_seq = "1"
    evento_id = f"ID{tp_evento}{chave_limpa}01"

    if not dh_evento:
        tz_ms = timezone(timedelta(hours=-4))
        dh_evento = datetime.now(tz_ms).strftime("%Y-%m-%dT%H:%M:%S-04:00")

    inf_evento = (
        f'<infEvento xmlns="http://www.portalfiscal.inf.br/nfe" Id="{evento_id}">'
        "<cOrgao>91</cOrgao>"
        f"<tpAmb>{tp_amb}</tpAmb>"
        f"<CNPJ>{cnpj_limpo}</CNPJ>"
        f"<chNFe>{chave_limpa}</chNFe>"
        f"<dhEvento>{dh_evento}</dhEvento>"
        f"<tpEvento>{tp_evento}</tpEvento>"
        f"<nSeqEvento>{n_seq}</nSeqEvento>"
        "<verEvento>1.00</verEvento>"
        f'<detEvento versao="1.00"><descEvento>{desc_evento}</descEvento></detEvento>'
        "</infEvento>"
    )

    digest_b64 = base64.b64encode(hashlib.sha1(inf_evento.encode("utf-8")).digest()).decode("ascii")

    # C14N estrito para SEFAZ: tags explícitas de abertura/fechamento (sem `/>`) dentro de <SignedInfo>
    signed_info = (
        '<SignedInfo xmlns="http://www.w3.org/2000/09/xmldsig#">'
        '<CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></CanonicalizationMethod>'
        '<SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"></SignatureMethod>'
        f'<Reference URI="#{evento_id}">'
        "<Transforms>"
        '<Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></Transform>'
        '<Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></Transform>'
        "</Transforms>"
        '<DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></DigestMethod>'
        f"<DigestValue>{digest_b64}</DigestValue>"
        "</Reference>"
        "</SignedInfo>"
    )

    signature_raw = private_key.sign(
        signed_info.encode("utf-8"),
        padding.PKCS1v15(),
        hashes.SHA1(),
    )
    signature_b64 = base64.b64encode(signature_raw).decode("ascii")

    signature_xml = (
        '<Signature xmlns="http://www.w3.org/2000/09/xmldsig#">'
        f"{signed_info}"
        f"<SignatureValue>{signature_b64}</SignatureValue>"
        f"<KeyInfo><X509Data><X509Certificate>{cert_der_b64}</X509Certificate></X509Data></KeyInfo>"
        "</Signature>"
    )

    evento_xml = f'<evento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00">{inf_evento}{signature_xml}</evento>'
    id_lote = str(int(time.time() * 1000))[-15:]

    return (
        '<?xml version="1.0" encoding="utf-8"?>'
        '<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '
        'xmlns:xsd="http://www.w3.org/2001/XMLSchema" '
        'xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">'
        "<soap12:Body>"
        '<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4">'
        f'<envEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00">'
        f"<idLote>{id_lote}</idLote>"
        f"{evento_xml}"
        "</envEvento>"
        "</nfeDadosMsg>"
        "</soap12:Body>"
        "</soap12:Envelope>"
    )


def build_manifestacao_ciencia_soap(
    *,
    chave_acesso: str,
    cnpj: str,
    tp_amb: str,
    private_key: Any,
    cert_der_b64: str,
    dh_evento: str | None = None,
) -> str:
    """Atalho retrocompatível para Ciência da Operação (210210)."""
    return build_manifestacao_soap(
        chave_acesso=chave_acesso,
        cnpj=cnpj,
        tp_amb=tp_amb,
        private_key=private_key,
        cert_der_b64=cert_der_b64,
        tp_evento="210210",
        desc_evento="Ciencia da Operacao",
        dh_evento=dh_evento,
    )


def _descompactar_doc_zip(b64_gzip: str) -> str:
    compressed = base64.b64decode(b64_gzip.strip())
    return gzip.decompress(compressed).decode("utf-8", errors="replace")


def _parse_doc_xml(doc_xml: str, cnpj_destinatario: str, nsu: str = "", schema: str = "") -> dict[str, Any] | None:
    try:
        root = ET.fromstring(doc_xml)
    except ET.ParseError:
        return None

    root_name = _local_name(root.tag)

    # Eventos (ex.: cancelamento 110111)
    if root_name in ("resEvento", "procEventoNFe"):
        ch = _find_text(root, "chNFe")
        tp_ev = _find_text(root, "tpEvento")
        if ch and tp_ev in ("110111", "110112"):
            return {
                "_evento_cancelamento": True,
                "chaveAcesso": ch,
                "nsu": nsu,
            }
        return None

    # XML Completo da NF-e (procNFe / NFe)
    inf_nfe = _find_child(root, "infNFe")
    if inf_nfe is not None or root_name in ("nfeProc", "NFe"):
        ch_attr = (inf_nfe.attrib.get("Id", "") if inf_nfe is not None else "").replace("NFe", "")
        ch = _find_text(root, "chNFe") or _limpar_digitos(ch_attr)
        if len(ch) != 44:
            return None

        nfe_base = inf_nfe if inf_nfe is not None else root
        ide = _find_child(nfe_base, "ide")
        emit = _find_child(nfe_base, "emit")
        dest = _find_child(nfe_base, "dest")
        total = _find_child(nfe_base, "ICMSTot")
        inf_prot = _find_child(root, "infProt")
        c_stat_prot = _find_text(inf_prot, "cStat")

        dh_emi = _find_text(ide, "dhEmi", "dEmi")
        data_emi = dh_emi.split("T")[0] if dh_emi else ""
        try:
            valor_total = float(_find_text(total if total is not None else root, "vNF") or "0")
        except ValueError:
            valor_total = 0.0

        return {
            "chaveAcesso": ch,
            "numero": _find_text(ide, "nNF") or str(int(ch[25:34])),
            "serie": (_find_text(ide, "serie") or ch[22:25]).zfill(3)[-3:],
            "emitenteNome": _find_text(emit, "xNome", "xFant") or "Fornecedor",
            "emitenteCnpj": _find_text(emit, "CNPJ", "CPF") or ch[6:20],
            "destinatarioCnpj": _find_text(dest, "CNPJ", "CPF") or cnpj_destinatario,
            "dataEmissao": data_emi or datetime.now().strftime("%Y-%m-%d"),
            "valorTotal": valor_total,
            "status": "cancelada" if c_stat_prot in ("101", "151", "155") else "autorizada",
            "temXmlLocal": True,
            "temXmlCompleto": True,
            "tipoDocumento": "procNFe",
            "nsu": nsu,
            "xmlText": doc_xml,
        }

    # Resumo da NF-e (resNFe)
    if root_name == "resNFe" or "resNFe" in schema:
        ch = _find_text(root, "chNFe")
        if len(ch) != 44:
            return None
        dh_emi = _find_text(root, "dhEmi", "dEmi")
        data_emi = dh_emi.split("T")[0] if dh_emi else ""
        c_sit = _find_text(root, "cSitNFe")
        try:
            valor_total = float(_find_text(root, "vNF") or "0")
        except ValueError:
            valor_total = 0.0

        return {
            "chaveAcesso": ch,
            "numero": str(int(ch[25:34])),
            "serie": ch[22:25],
            "emitenteNome": _find_text(root, "xNome") or f"Fornecedor {ch[6:20]}",
            "emitenteCnpj": _find_text(root, "CNPJ", "CPF") or ch[6:20],
            "destinatarioCnpj": cnpj_destinatario,
            "dataEmissao": data_emi or datetime.now().strftime("%Y-%m-%d"),
            "valorTotal": valor_total,
            "status": "cancelada" if c_sit == "3" else "autorizada",
            "temXmlLocal": False,
            "temXmlCompleto": False,
            "tipoDocumento": "resNFe",
            "nsu": nsu,
        }

    return None


def parse_ret_dist_dfe(xml_resp: str, cnpj_destinatario: str = "") -> dict[str, Any]:
    """Interpreta `<retDistDFeInt>` da SEFAZ, descompacta os `docZip` e mescla resumos + XMLs."""
    try:
        root = ET.fromstring(xml_resp)
    except ET.ParseError as exc:
        return {
            "cStat": "",
            "xMotivo": f"XML de resposta inválido da SEFAZ: {exc}",
            "ultNSU": "000000000000000",
            "maxNSU": "000000000000000",
            "notas": [],
            "canceladas": [],
        }

    ret_node = _find_child(root, "retDistDFeInt")
    ret = ret_node if ret_node is not None else root
    c_stat = _find_text(ret, "cStat")
    x_motivo = _find_text(ret, "xMotivo")
    ult_nsu = (_find_text(ret, "ultNSU") or "0").zfill(15)[-15:]
    max_nsu = (_find_text(ret, "maxNSU") or ult_nsu).zfill(15)[-15:]

    notas_por_chave: dict[str, dict[str, Any]] = {}
    chaves_canceladas: set[str] = set()

    for node in ret.iter():
        if _local_name(node.tag) != "docZip" or not node.text:
            continue
        nsu_doc = str(node.attrib.get("NSU") or "")
        schema_doc = str(node.attrib.get("schema") or "")
        try:
            doc_xml = _descompactar_doc_zip(node.text)
        except Exception:
            continue

        parsed = _parse_doc_xml(doc_xml, cnpj_destinatario, nsu=nsu_doc, schema=schema_doc)
        if not parsed:
            continue

        if parsed.get("_evento_cancelamento"):
            chaves_canceladas.add(parsed["chaveAcesso"])
            continue

        ch = parsed["chaveAcesso"]
        atual = notas_por_chave.get(ch)
        if not atual or (parsed.get("temXmlCompleto") and not atual.get("temXmlCompleto")):
            notas_por_chave[ch] = parsed

    for ch in chaves_canceladas:
        if ch in notas_por_chave:
            notas_por_chave[ch]["status"] = "cancelada"

    return {
        "cStat": c_stat,
        "xMotivo": x_motivo,
        "ultNSU": ult_nsu,
        "maxNSU": max_nsu,
        "notas": list(notas_por_chave.values()),
        "canceladas": list(chaves_canceladas),
    }


def _resolver_parametros_sefaz(payload: dict[str, Any]) -> tuple[dict[str, str], str, dict[str, str], dict[str, str]]:
    base_url, headers, config_map = _carregar_config_supabase(payload.get("config") or payload)

    cnpj = _limpar_digitos(payload.get("cnpjDestinatario") or config_map.get("empresa_cnpj") or "")
    if len(cnpj) != 14:
        raise ValueError("CNPJ da empresa (14 dígitos) não informado/configurado para consulta na SEFAZ.")

    uf = str(payload.get("ufEmitente") or config_map.get("empresa_uf") or "MS").strip().upper()
    c_uf_autor = UF_CODES.get(uf, "50")

    # NF-e recebida de fornecedores existe em produção (tpAmb=1); só usa 2 se explicitamente homologacao
    amb_raw = str(payload.get("ambiente") or "producao").lower()
    tp_amb = "2" if "homolog" in amb_raw else "1"

    params = {
        "cnpj": cnpj,
        "uf": uf,
        "cUFAutor": c_uf_autor,
        "tpAmb": tp_amb,
    }
    return params, base_url, headers, config_map


def listar_notas_dfe(payload: dict[str, Any]) -> dict[str, Any]:
    """Consulta notas emitidas contra o CNPJ na SEFAZ (NFeDistribuicaoDFe por NSU)."""
    params, base_url, headers, config_map = _resolver_parametros_sefaz(payload)
    creds = carregar_certificado_a1(
        payload, config_map, base_url, headers, allow_auto_hydrate_vault=bool(payload.get("_is_admin"))
    )

    ult_nsu_atual = _limpar_digitos(payload.get("ultNSU") or "0").zfill(15)[-15:]
    max_paginas = max(1, min(20, int(payload.get("maxPaginas") or 10)))
    dist_endpoint = DIST_ENDPOINTS[params["tpAmb"]]

    notas_map: dict[str, dict[str, Any]] = {}
    canceladas: set[str] = set()
    c_stat = ""
    x_motivo = ""
    max_nsu = ult_nsu_atual
    paginas_consultadas = 0

    with _criar_ssl_context(creds["cert_chain_pem"], creds["key_pem"]) as ssl_ctx:
        for idx_pag in range(max_paginas):
            soap = build_dist_dfe_soap(
                tp_amb=params["tpAmb"],
                c_uf_autor=params["cUFAutor"],
                cnpj=params["cnpj"],
                ult_nsu=ult_nsu_atual,
            )
            xml_resp = post_soap_http11(dist_endpoint, soap, ssl_ctx, soap_action=SOAP_ACTIONS["dist"])
            parsed = parse_ret_dist_dfe(xml_resp, cnpj_destinatario=params["cnpj"])
            paginas_consultadas += 1

            c_stat = parsed["cStat"]
            x_motivo = parsed["xMotivo"]
            ult_nsu_atual = parsed["ultNSU"]
            max_nsu = parsed["maxNSU"]
            canceladas.update(parsed["canceladas"])

            for nota in parsed["notas"]:
                ch = nota["chaveAcesso"]
                if nota.get("temXmlCompleto") and nota.get("xmlText"):
                    _CACHE_PROC_NFE[ch] = nota["xmlText"]
                atual = notas_map.get(ch)
                if not atual or (nota.get("temXmlCompleto") and not atual.get("temXmlCompleto")):
                    notas_map[ch] = nota

            # 138 = Documento(s) localizado(s); se ultNSU < maxNSU, há mais páginas
            if c_stat != "138" or int(ult_nsu_atual or "0") >= int(max_nsu or "0"):
                break
            if idx_pag + 1 < max_paginas:
                time.sleep(0.25)

    for ch in canceladas:
        if ch in notas_map:
            notas_map[ch]["status"] = "cancelada"

    notas_list = sorted(
        notas_map.values(),
        key=lambda n: (str(n.get("dataEmissao") or ""), str(n.get("nsu") or "")),
        reverse=True,
    )

    aviso = ""
    if c_stat == "137":
        aviso = "SEFAZ 137: Nenhum documento novo disponível a partir do NSU consultado."
    elif c_stat == "656":
        aviso = (
            "SEFAZ 656 (Consumo Indevido): aguarde cerca de 1 hora antes de consultar o NSU novamente "
            "quando não houver novos documentos. Notas em cache ou busca por chave continuam disponíveis."
        )
    elif c_stat not in ("138", ""):
        aviso = f"SEFAZ {c_stat}: {x_motivo}"

    return {
        "ok": True,
        "origem": "sefaz_local_http11",
        "cStat": c_stat,
        "xMotivo": x_motivo,
        "ultNSU": ult_nsu_atual,
        "maxNSU": max_nsu,
        "paginasConsultadas": paginas_consultadas,
        "temMaisPaginas": c_stat == "138" and int(ult_nsu_atual or "0") < int(max_nsu or "0"),
        "aviso": aviso,
        "notas": notas_list,
    }


def _enviar_manifestacao(
    evento_endpoint: str,
    chave_limpa: str,
    params: dict[str, str],
    creds: dict[str, Any],
    ssl_ctx: ssl.SSLContext,
    tp_evento: str,
    desc_evento: str,
) -> tuple[str, str]:
    evento_soap = build_manifestacao_soap(
        chave_acesso=chave_limpa,
        cnpj=params["cnpj"],
        tp_amb=params["tpAmb"],
        private_key=creds["private_key"],
        cert_der_b64=creds["cert_der_b64"],
        tp_evento=tp_evento,
        desc_evento=desc_evento,
    )
    try:
        ev_resp = post_soap_http11(evento_endpoint, evento_soap, ssl_ctx, soap_action=SOAP_ACTIONS["evento"])
        ev_root = ET.fromstring(ev_resp)
        fault_txt = _find_text(ev_root, "Text", "faultstring")
        if fault_txt:
            return "SOAP_FAULT", fault_txt
        ret_ev_node = _find_child(ev_root, "retEvento")
        ret_ev = ret_ev_node if ret_ev_node is not None else ev_root
        return _find_text(ret_ev, "cStat"), _find_text(ret_ev, "xMotivo")
    except Exception as exc_ev:
        return "ERR_EVENTO", str(exc_ev)


def _varrer_dist_nsu_para_chave(
    dist_endpoint: str,
    chave_limpa: str,
    params: dict[str, str],
    ssl_ctx: ssl.SSLContext,
    max_paginas: int = 5,
) -> tuple[str | None, str, str]:
    """Fallback: varre `distNSU` desde o início quando `consChNFe` devolve 137 apesar do XML estar no fluxo NSU."""
    ult_nsu = "000000000000000"
    last_c_stat = ""
    last_x_motivo = ""
    for idx in range(max_paginas):
        soap = build_dist_dfe_soap(
            tp_amb=params["tpAmb"],
            c_uf_autor=params["cUFAutor"],
            cnpj=params["cnpj"],
            ult_nsu=ult_nsu,
        )
        resp = post_soap_http11(dist_endpoint, soap, ssl_ctx, soap_action=SOAP_ACTIONS["dist"])
        parsed = parse_ret_dist_dfe(resp, cnpj_destinatario=params["cnpj"])
        last_c_stat = parsed["cStat"] or last_c_stat
        last_x_motivo = parsed["xMotivo"] or last_x_motivo
        ult_nsu = parsed["ultNSU"]
        max_nsu = parsed["maxNSU"]

        for nota in parsed["notas"]:
            if nota.get("temXmlCompleto") and nota.get("xmlText"):
                _CACHE_PROC_NFE[nota["chaveAcesso"]] = nota["xmlText"]

        if chave_limpa in _CACHE_PROC_NFE:
            return _CACHE_PROC_NFE[chave_limpa], last_c_stat, last_x_motivo

        if last_c_stat != "138" or int(ult_nsu or "0") >= int(max_nsu or "0"):
            break
        if idx + 1 < max_paginas:
            time.sleep(0.25)

    return _CACHE_PROC_NFE.get(chave_limpa), last_c_stat, last_x_motivo


def _consultar_e_manifestar_chave(
    chave_limpa: str,
    *,
    params: dict[str, str],
    creds: dict[str, Any],
    ssl_ctx: ssl.SSLContext,
    manifestar_ciencia: bool = True,
) -> dict[str, Any]:
    if chave_limpa in _CACHE_PROC_NFE:
        return {
            "ok": True,
            "chaveAcesso": chave_limpa,
            "xmlText": _CACHE_PROC_NFE[chave_limpa],
            "origem": "sefaz_dfe",
            "cStat": "138",
            "xMotivo": "Documento localizado no cache NSU",
            "manifestada": False,
        }

    dist_endpoint = DIST_ENDPOINTS[params["tpAmb"]]
    evento_endpoint = EVENTO_ENDPOINTS[params["tpAmb"]]

    soap1 = build_dist_dfe_soap(
        tp_amb=params["tpAmb"],
        c_uf_autor=params["cUFAutor"],
        cnpj=params["cnpj"],
        chave_acesso=chave_limpa,
    )
    resp1 = post_soap_http11(dist_endpoint, soap1, ssl_ctx, soap_action=SOAP_ACTIONS["dist"])
    parsed1 = parse_ret_dist_dfe(resp1, cnpj_destinatario=params["cnpj"])
    c_stat = parsed1["cStat"]
    x_motivo = parsed1["xMotivo"]

    for nota in parsed1["notas"]:
        if nota.get("temXmlCompleto") and nota.get("xmlText"):
            _CACHE_PROC_NFE[chave_limpa] = nota["xmlText"]
            return {
                "ok": True,
                "chaveAcesso": chave_limpa,
                "xmlText": nota["xmlText"],
                "origem": "sefaz_dfe",
                "cStat": c_stat,
                "xMotivo": x_motivo,
                "manifestada": False,
            }

    if c_stat == "656":
        return {
            "ok": False,
            "chaveAcesso": chave_limpa,
            "cStat": c_stat,
            "xMotivo": x_motivo,
            "erro": f"SEFAZ 656 (Consumo Indevido): {x_motivo}",
        }

    manifestada = False
    evento_tipo = "210210"
    evento_c_stat = ""
    evento_motivo = ""
    if manifestar_ciencia:
        evento_c_stat, evento_motivo = _enviar_manifestacao(
            evento_endpoint, chave_limpa, params, creds, ssl_ctx, "210210", "Ciencia da Operacao"
        )
        # cStat 596 = prazo de 10 dias da Ciência (210210) expirou -> usa Confirmação da Operação (210200, até 180 dias)
        if evento_c_stat == "596":
            evento_tipo = "210200"
            evento_c_stat, evento_motivo = _enviar_manifestacao(
                evento_endpoint, chave_limpa, params, creds, ssl_ctx, "210200", "Confirmacao da Operacao"
            )

        if evento_c_stat in ("135", "136", "573"):
            manifestada = True
            time.sleep(2.0)

        for tentativa in range(2):
            soap2 = build_dist_dfe_soap(
                tp_amb=params["tpAmb"],
                c_uf_autor=params["cUFAutor"],
                cnpj=params["cnpj"],
                chave_acesso=chave_limpa,
            )
            resp2 = post_soap_http11(dist_endpoint, soap2, ssl_ctx, soap_action=SOAP_ACTIONS["dist"])
            parsed2 = parse_ret_dist_dfe(resp2, cnpj_destinatario=params["cnpj"])
            c_stat = parsed2["cStat"] or c_stat
            x_motivo = parsed2["xMotivo"] or x_motivo

            for nota in parsed2["notas"]:
                if nota.get("temXmlCompleto") and nota.get("xmlText"):
                    _CACHE_PROC_NFE[chave_limpa] = nota["xmlText"]
                    return {
                        "ok": True,
                        "chaveAcesso": chave_limpa,
                        "xmlText": nota["xmlText"],
                        "origem": "sefaz_dfe",
                        "cStat": c_stat,
                        "xMotivo": x_motivo,
                        "manifestada": manifestada,
                        "eventoTipo": evento_tipo,
                        "eventoCStat": evento_c_stat,
                        "eventoMotivo": evento_motivo,
                    }

            if tentativa == 0 and manifestada and c_stat == "137":
                time.sleep(2.5)
                continue
            break

    # Fallback final: quando consChNFe devolve 137 mas o documento está no lote distNSU
    if c_stat == "137":
        xml_nsu, nsu_stat, nsu_motivo = _varrer_dist_nsu_para_chave(dist_endpoint, chave_limpa, params, ssl_ctx)
        if xml_nsu:
            return {
                "ok": True,
                "chaveAcesso": chave_limpa,
                "xmlText": xml_nsu,
                "origem": "sefaz_dfe",
                "cStat": nsu_stat or "138",
                "xMotivo": nsu_motivo or "Documento localizado via distNSU",
                "manifestada": manifestada,
                "eventoTipo": evento_tipo,
                "eventoCStat": evento_c_stat,
                "eventoMotivo": evento_motivo,
            }

    detalhe_ev = ""
    if evento_c_stat or evento_motivo:
        ev_label = "Confirmação 210200" if evento_tipo == "210200" else "Ciência 210210"
        detalhe_ev = f" | {ev_label} ({evento_c_stat or '—'}): {evento_motivo}"

    return {
        "ok": False,
        "chaveAcesso": chave_limpa,
        "cStat": c_stat,
        "xMotivo": x_motivo,
        "manifestada": manifestada,
        "eventoTipo": evento_tipo,
        "eventoCStat": evento_c_stat,
        "eventoMotivo": evento_motivo,
        "erro": f"SEFAZ ({c_stat or 'sem código'}): {x_motivo or 'XML completo ainda não disponibilizado.'}{detalhe_ev}",
    }


def baixar_xml_dfe(payload: dict[str, Any]) -> dict[str, Any]:
    """Baixa o XML completo de uma NF-e por chave de acesso via HTTP/1.1 mTLS."""
    chave_limpa = _limpar_digitos(payload.get("chaveAcesso") or "")
    if len(chave_limpa) != 44:
        raise ValueError("Chave de acesso inválida (deve conter exatamente 44 dígitos).")

    params, base_url, headers, config_map = _resolver_parametros_sefaz(payload)
    creds = carregar_certificado_a1(
        payload, config_map, base_url, headers, allow_auto_hydrate_vault=bool(payload.get("_is_admin"))
    )
    manifestar = bool(payload.get("manifestarCiencia", True))

    with _criar_ssl_context(creds["cert_chain_pem"], creds["key_pem"]) as ssl_ctx:
        return _consultar_e_manifestar_chave(
            chave_limpa,
            params=params,
            creds=creds,
            ssl_ctx=ssl_ctx,
            manifestar_ciencia=manifestar,
        )


def baixar_lote_dfe(payload: dict[str, Any]) -> dict[str, Any]:
    """Baixa XMLs em lote (reaproveitando o mesmo mTLS SSLContext) para até 50 chaves."""
    chaves_raw = payload.get("chaves") or []
    if not isinstance(chaves_raw, list) or not chaves_raw:
        raise ValueError("Informe ao menos uma chave em 'chaves'.")

    chaves: list[str] = []
    vistas: set[str] = set()
    for c in chaves_raw:
        limpa = _limpar_digitos(c)
        if len(limpa) == 44 and limpa not in vistas:
            vistas.add(limpa)
            chaves.append(limpa)
    chaves = chaves[:50]

    if not chaves:
        raise ValueError("Nenhuma chave válida de 44 dígitos informada para baixa em lote.")

    params, base_url, headers, config_map = _resolver_parametros_sefaz(payload)
    creds = carregar_certificado_a1(
        payload, config_map, base_url, headers, allow_auto_hydrate_vault=bool(payload.get("_is_admin"))
    )
    manifestar = bool(payload.get("manifestarCiencia", True))

    resultados: list[dict[str, Any]] = []
    baixados = 0
    erros = 0

    with _criar_ssl_context(creds["cert_chain_pem"], creds["key_pem"]) as ssl_ctx:
        bloqueio_656 = False
        for idx, chave in enumerate(chaves):
            if bloqueio_656:
                erros += 1
                resultados.append(
                    {
                        "ok": False,
                        "chaveAcesso": chave,
                        "cStat": "656",
                        "erro": "Lote interrompido por consumo indevido na SEFAZ (cStat 656). Aguarde e tente novamente.",
                    }
                )
                continue

            res = _consultar_e_manifestar_chave(
                chave,
                params=params,
                creds=creds,
                ssl_ctx=ssl_ctx,
                manifestar_ciencia=manifestar,
            )
            resultados.append(res)
            if res.get("ok"):
                baixados += 1
            else:
                erros += 1
                if res.get("cStat") == "656":
                    bloqueio_656 = True

            if idx + 1 < len(chaves) and not bloqueio_656:
                time.sleep(0.35)

    return {
        "ok": True,
        "total": len(chaves),
        "baixados": baixados,
        "erros": erros,
        "resultados": resultados,
    }

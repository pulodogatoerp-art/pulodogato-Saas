#!/usr/bin/env python3
"""Motor oficial de emissão, cancelamento, consulta e status SEFAZ MS 4.00 (NF-e 55 / NFC-e 65).

Reutiliza a infraestrutura mTLS HTTP/1.1 e o cofre AES-256-GCM do Certificado A1
implementados em `sefaz_dfe_bridge.py`.

Nunca simula protocolo de autorização: toda resposta de autorização ou rejeição
vem diretamente dos Web Services oficiais da SEFAZ MS.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import random
import re
import time
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Any

import sefaz_dfe_bridge as dfe

try:
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import padding

    CRYPTOGRAPHY_AVAILABLE = True
except ImportError:  # pragma: no cover
    CRYPTOGRAPHY_AVAILABLE = False

MS_TZ = timezone(timedelta(hours=-4))

SEFAZ_MS_ENDPOINTS: dict[str, dict[str, dict[str, str]]] = {
    "65": {
        "1": {
            "autorizacao": "https://nfce.sefaz.ms.gov.br/ws/NFeAutorizacao4",
            "ret_autorizacao": "https://nfce.sefaz.ms.gov.br/ws/NFeRetAutorizacao4",
            "consulta": "https://nfce.sefaz.ms.gov.br/ws/NFeConsultaProtocolo4",
            "status": "https://nfce.sefaz.ms.gov.br/ws/NFeStatusServico4",
            "evento": "https://nfce.sefaz.ms.gov.br/ws/NFeRecepcaoEvento4",
        },
        "2": {
            "autorizacao": "https://hom.nfce.sefaz.ms.gov.br/ws/NFeAutorizacao4",
            "ret_autorizacao": "https://hom.nfce.sefaz.ms.gov.br/ws/NFeRetAutorizacao4",
            "consulta": "https://hom.nfce.sefaz.ms.gov.br/ws/NFeConsultaProtocolo4",
            "status": "https://hom.nfce.sefaz.ms.gov.br/ws/NFeStatusServico4",
            "evento": "https://hom.nfce.sefaz.ms.gov.br/ws/NFeRecepcaoEvento4",
        },
    },
    "55": {
        "1": {
            "autorizacao": "https://nfe.sefaz.ms.gov.br/ws/NFeAutorizacao4",
            "ret_autorizacao": "https://nfe.sefaz.ms.gov.br/ws/NFeRetAutorizacao4",
            "consulta": "https://nfe.sefaz.ms.gov.br/ws/NFeConsultaProtocolo4",
            "status": "https://nfe.sefaz.ms.gov.br/ws/NFeStatusServico4",
            "evento": "https://nfe.sefaz.ms.gov.br/ws/NFeRecepcaoEvento4",
        },
        "2": {
            "autorizacao": "https://hom.nfe.sefaz.ms.gov.br/ws/NFeAutorizacao4",
            "ret_autorizacao": "https://hom.nfe.sefaz.ms.gov.br/ws/NFeRetAutorizacao4",
            "consulta": "https://hom.nfe.sefaz.ms.gov.br/ws/NFeConsultaProtocolo4",
            "status": "https://hom.nfe.sefaz.ms.gov.br/ws/NFeStatusServico4",
            "evento": "https://hom.nfe.sefaz.ms.gov.br/ws/NFeRecepcaoEvento4",
        },
    },
}

SOAP_ACTIONS_400: dict[str, str] = {
    "autorizacao": "http://www.portalfiscal.inf.br/nfe/wsdl/NFeAutorizacao4/nfeAutorizacaoLote",
    "ret_autorizacao": "http://www.portalfiscal.inf.br/nfe/wsdl/NFeRetAutorizacao4/nfeRetAutorizacaoLote",
    "consulta": "http://www.portalfiscal.inf.br/nfe/wsdl/NFeConsultaProtocolo4/nfeConsultaNF",
    "status": "http://www.portalfiscal.inf.br/nfe/wsdl/NFeStatusServico4/nfeStatusServicoNF",
    "evento": "http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4/nfeRecepcaoEventoNF",
}

URL_QRCODE_MS = "http://www.dfe.ms.gov.br/nfce/qrcode"
URL_CHAVE_MS = "http://www.dfe.ms.gov.br/nfce/consulta"
HOMOLOG_XPROD_NFCE = "NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL"
HOMOLOG_XNOME_DEST = "NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL"
_CACHE_CEP_IBGE: dict[str, tuple[str, str]] = {}


def _resolver_cmun_por_cep(cep: str) -> tuple[str, str]:
    """Resolve código IBGE (7 dígitos) e UF via ViaCEP com cache em memória."""
    cep_limpo = _digits(cep)
    if len(cep_limpo) != 8 or cep_limpo.endswith("000000"):
        return "", ""
    if cep_limpo in _CACHE_CEP_IBGE:
        return _CACHE_CEP_IBGE[cep_limpo]
    try:
        req = urllib.request.Request(
            f"https://viacep.com.br/ws/{cep_limpo}/json/",
            headers={"Accept": "application/json", "User-Agent": "PuloDoGatoERP/2.0"},
            method="GET",
        )
        with urllib.request.urlopen(req, timeout=4) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
        if isinstance(data, dict) and not data.get("erro"):
            ibge = _digits(data.get("ibge"))
            uf = _limpar_texto(data.get("uf"), 2).upper()
            if len(ibge) == 7:
                if len(_CACHE_CEP_IBGE) > 512:
                    _CACHE_CEP_IBGE.clear()
                _CACHE_CEP_IBGE[cep_limpo] = (ibge, uf)
                return ibge, uf
    except Exception:
        pass
    return "", ""


def _digits(value: Any) -> str:
    return re.sub(r"\D", "", str(value or ""))


def _escape_xml(value: Any) -> str:
    txt = str(value or "").strip()
    return (
        txt.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
    )


def _limpar_texto(value: Any, max_len: int) -> str:
    txt = re.sub(r"\s+", " ", str(value or "")).strip()
    return txt[:max_len]


def _dec(value: Any) -> Decimal:
    try:
        return Decimal(str(value if value is not None and value != "" else "0"))
    except Exception:
        return Decimal("0")


def _fmt2(value: Decimal | float | int) -> str:
    return str(_dec(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def _fmt4(value: Decimal | float | int) -> str:
    return str(_dec(value).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP))


def _now_ms_iso(dt: datetime | None = None) -> str:
    base = dt.astimezone(MS_TZ) if dt is not None else datetime.now(MS_TZ)
    return base.strftime("%Y-%m-%dT%H:%M:%S-04:00")


def _normalizar_ambiente(valor: Any) -> str:
    raw = str(valor or "2").strip().lower()
    if raw in ("1", "producao", "produção", "prod"):
        return "1"
    return "2"


def _normalizar_modelo(valor: Any, tipo: Any = "") -> str:
    mod = _digits(valor)
    if mod in ("55", "65"):
        return mod
    return "65" if "nfce" in str(tipo or "").lower() else "55"


def calcular_dv_chave(chave43: str) -> int:
    pesos = [2, 3, 4, 5, 6, 7, 8, 9]
    soma = 0
    idx = 0
    for ch in reversed(chave43):
        soma += int(ch) * pesos[idx]
        idx = (idx + 1) % len(pesos)
    resto = soma % 11
    return 0 if resto in (0, 1) else 11 - resto


def gerar_chave_acesso(
    *,
    c_uf: str,
    cnpj: str,
    modelo: str,
    serie: Any,
    numero: Any,
    dh_emi: datetime,
    tp_emis: str = "1",
    c_nf: str | None = None,
) -> tuple[str, str, str]:
    c_uf_fmt = _digits(c_uf or "50").zfill(2)[-2:]
    aa_mm = dh_emi.strftime("%y%m")
    cnpj_fmt = _digits(cnpj).zfill(14)[-14:]
    mod_fmt = _normalizar_modelo(modelo)
    serie_fmt = str(int(_digits(serie) or "1")).zfill(3)[-3:]
    n_nf_fmt = str(int(_digits(numero) or "1")).zfill(9)[-9:]
    c_nf_fmt = _digits(c_nf).zfill(8)[-8:] if c_nf else str(random.randint(10000000, 99999999))
    chave43 = f"{c_uf_fmt}{aa_mm}{cnpj_fmt}{mod_fmt}{serie_fmt}{n_nf_fmt}{tp_emis}{c_nf_fmt}"
    dv = str(calcular_dv_chave(chave43))
    return f"{chave43}{dv}", c_nf_fmt, dv


def gerar_qrcode_nfce_ms(chave_acesso: str, tp_amb: str, csc_id: str, csc_token: str) -> str:
    id_csc = str(int(_digits(csc_id) or "1"))
    token = str(csc_token or "").strip()
    if not token:
        raise ValueError(
            "Código CSC da NFC-e não configurado. Cadastre o ID CSC e o Código CSC em Configuração Fiscal -> Cupom Fiscal (NFC-e)."
        )
    base_param = f"{chave_acesso}|2|{tp_amb}|{id_csc}"
    c_hash = hashlib.sha1(f"{base_param}{token}".encode("utf-8")).hexdigest().upper()
    return f"{URL_QRCODE_MS}?p={base_param}|{c_hash}"


def _mapear_forma_pagamento(forma: Any, is_devolucao: bool) -> str:
    if is_devolucao:
        return "90"
    txt = str(forma or "").strip().lower()
    if "link" in txt:
        return "99"
    if "pix" in txt:
        return "17"
    if "crédito" in txt or "credito" in txt:
        return "03"
    if "débito" in txt or "debito" in txt:
        return "04"
    if "boleto" in txt:
        return "15"
    if "transfer" in txt or "ted" in txt or "depósito" in txt or "deposito" in txt:
        return "18"
    if "cheque" in txt:
        return "02"
    if "dinheiro" in txt or not txt:
        return "01"
    return "99"


def _distribuir_desconto(itens: list[dict[str, Any]], desconto_total: Decimal) -> list[Decimal]:
    if desconto_total <= Decimal("0") or not itens:
        return [Decimal("0.00")] * len(itens)
    soma_prod = sum((_dec(it.get("valorTotal")) for it in itens), Decimal("0"))
    if soma_prod <= Decimal("0"):
        return [Decimal("0.00")] * len(itens)
    restante = desconto_total.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    valores: list[Decimal] = []
    for idx, it in enumerate(itens):
        v_prod = _dec(it.get("valorTotal")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if idx == len(itens) - 1:
            desc_i = restante
        else:
            desc_i = (desconto_total * v_prod / soma_prod).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            if desc_i > restante:
                desc_i = restante
        if desc_i >= v_prod:
            desc_i = max(Decimal("0.00"), v_prod - Decimal("0.01"))
        valores.append(desc_i)
        restante -= desc_i
    return valores


def _montar_icms_item(csosn_ou_cst: str, crt: str, is_devolucao: bool) -> str:
    default_code = "900" if (is_devolucao and crt != "3") else ("90" if crt == "3" else "102")
    code = _digits(csosn_ou_cst or default_code) or default_code
    if crt == "3":
        if code == "60":
            return "<ICMS60><orig>0</orig><CST>60</CST></ICMS60>"
        return (
            "<ICMS90><orig>0</orig><CST>90</CST>"
            "<modBC>3</modBC><vBC>0.00</vBC><pICMS>0.00</pICMS><vICMS>0.00</vICMS>"
            "</ICMS90>"
        )
    if code == "900":
        return "<ICMSSN900><orig>0</orig><CSOSN>900</CSOSN></ICMSSN900>"
    if code == "500":
        return "<ICMSSN500><orig>0</orig><CSOSN>500</CSOSN></ICMSSN500>"
    if code == "103":
        return "<ICMSSN103><orig>0</orig><CSOSN>103</CSOSN></ICMSSN103>"
    if code == "300":
        return "<ICMSSN300><orig>0</orig><CSOSN>300</CSOSN></ICMSSN300>"
    return "<ICMSSN102><orig>0</orig><CSOSN>102</CSOSN></ICMSSN102>"


def assinar_inf_nfe(inf_nfe_xml: str, chave_acesso: str, private_key: Any, cert_der_b64: str) -> str:
    """Assina `<infNFe>` com XMLDSig RSA-SHA1 C14N estrito (ordem de atributos + canonicalização W3C)."""
    if not CRYPTOGRAPHY_AVAILABLE:
        raise RuntimeError("Biblioteca 'cryptography' necessária para assinar NF-e/NFC-e.")

    inf_nfe_c14n = ET.canonicalize(inf_nfe_xml)
    digest_b64 = base64.b64encode(hashlib.sha1(inf_nfe_c14n.encode("utf-8")).digest()).decode("ascii")
    signed_info = (
        '<SignedInfo xmlns="http://www.w3.org/2000/09/xmldsig#">'
        '<CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></CanonicalizationMethod>'
        '<SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"></SignatureMethod>'
        f'<Reference URI="#NFe{chave_acesso}">'
        "<Transforms>"
        '<Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></Transform>'
        '<Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"></Transform>'
        "</Transforms>"
        '<DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></DigestMethod>'
        f"<DigestValue>{digest_b64}</DigestValue>"
        "</Reference>"
        "</SignedInfo>"
    )
    signed_info_c14n = ET.canonicalize(signed_info)
    signature_raw = private_key.sign(
        signed_info_c14n.encode("utf-8"),
        padding.PKCS1v15(),
        hashes.SHA1(),
    )
    signature_b64 = base64.b64encode(signature_raw).decode("ascii")
    return (
        '<Signature xmlns="http://www.w3.org/2000/09/xmldsig#">'
        f"{signed_info_c14n}"
        f"<SignatureValue>{signature_b64}</SignatureValue>"
        f"<KeyInfo><X509Data><X509Certificate>{cert_der_b64}</X509Certificate></X509Data></KeyInfo>"
        "</Signature>"
    )


def build_nfe_assinada(
    payload: dict[str, Any],
    *,
    config_map: dict[str, str],
    private_key: Any,
    cert_der_b64: str,
    dh_emi: datetime | None = None,
    c_nf: str | None = None,
) -> dict[str, Any]:
    """Constrói e assina `<NFe>` Layout 4.00 compatível com SEFAZ MS (mod 55 e 65)."""
    emit = payload.get("emitente") or {}
    dest = payload.get("destinatario") or {}
    itens_in = payload.get("itens") or []
    if not itens_in:
        raise ValueError("O documento fiscal não possui itens para emissão.")

    modelo = _normalizar_modelo(payload.get("modelo"), payload.get("tipo"))
    is_nfce = modelo == "65"
    tp_amb = _normalizar_ambiente(payload.get("ambiente") or config_map.get("nfe_ambiente") or "2")
    finalidade = str(int(payload.get("finalidade") or 1))
    is_devolucao = finalidade == "4"
    if is_devolucao and is_nfce:
        raise ValueError("Devolução de mercadoria exige NF-e Modelo 55, não NFC-e.")

    cnpj_emit = _digits(emit.get("cnpj") or config_map.get("empresa_cnpj"))
    if len(cnpj_emit) != 14:
        raise ValueError("CNPJ do emitente inválido (14 dígitos obrigatórios).")

    uf_emit = _limpar_texto(emit.get("uf") or config_map.get("empresa_uf") or "MS", 2).upper()
    c_uf = dfe.UF_CODES.get(uf_emit, "50")
    c_mun_emit = _digits(emit.get("cmun") or config_map.get("empresa_cmun") or "5002704").zfill(7)[-7:]
    ie_emit = _digits(emit.get("ie") or config_map.get("empresa_ie"))
    if not ie_emit:
        raise ValueError("Inscrição Estadual (IE) do emitente é obrigatória para transmitir na SEFAZ MS.")

    serie = str(int(_digits(payload.get("serie") or (config_map.get("nfce_serie") if is_nfce else config_map.get("nfe_serie")) or "1") or "1"))
    numero = int(_digits(payload.get("numero") or "1") or "1")
    crt = _digits(emit.get("regimeTributario") or config_map.get("nfe_regime_tributario") or "1") or "1"

    dt_emi = (dh_emi or datetime.now(MS_TZ)).astimezone(MS_TZ)
    dh_emi_str = _now_ms_iso(dt_emi)

    chave, c_nf_usado, c_dv = gerar_chave_acesso(
        c_uf=c_uf,
        cnpj=cnpj_emit,
        modelo=modelo,
        serie=serie,
        numero=numero,
        dh_emi=dt_emi,
        c_nf=c_nf,
    )

    uf_dest = _limpar_texto(dest.get("uf") or uf_emit, 2).upper()
    primeiro_cfop = _digits(itens_in[0].get("cfop"))
    if is_nfce:
        id_dest = "1"
        ind_final = "1"
        ind_pres = "1"
        mod_frete = "9"
    else:
        id_dest = str(payload.get("idDest") or ("2" if (primeiro_cfop.startswith("6") or uf_dest != uf_emit) else "1"))
        ind_final = str(payload.get("indFinal") if payload.get("indFinal") is not None else ("0" if is_devolucao else "1"))
        ind_pres = str(payload.get("indPres") or ("9" if is_devolucao else "1"))
        mod_frete = str(payload.get("freteModalidade") if payload.get("freteModalidade") is not None else "9")

    chaves_ref_raw = list(payload.get("chavesReferenciadas") or [])
    if payload.get("chaveReferenciada"):
        chaves_ref_raw.append(payload.get("chaveReferenciada"))
    chaves_ref = []
    for ch_r in chaves_ref_raw:
        dig = _digits(ch_r)
        if len(dig) == 44 and dig not in chaves_ref:
            chaves_ref.append(dig)
    if is_devolucao and not chaves_ref:
        raise ValueError("NF-e de devolução exige ao menos uma chave referenciada de 44 dígitos.")

    nat_op = _escape_xml(
        _limpar_texto(
            payload.get("naturezaOperacao")
            or ("VENDA AO CONSUMIDOR" if is_nfce else ("DEVOLUCAO DE COMPRA" if is_devolucao else "VENDA DE MERCADORIA")),
            60,
        )
    )
    nf_ref_xml = "".join(f"<NFref><refNFe>{ch}</refNFe></NFref>" for ch in chaves_ref)

    # Emitente
    x_nome_emit = _escape_xml(_limpar_texto(emit.get("razaoSocial") or config_map.get("empresa_nome") or "EMITENTE", 60))
    x_fant_emit = _escape_xml(_limpar_texto(emit.get("nomeFantasia") or config_map.get("empresa_nome_fantasia") or x_nome_emit, 60))
    end_raw = str(emit.get("endereco") or config_map.get("empresa_endereco") or "Rua Principal").strip()
    nro_emit = _limpar_texto(emit.get("numero") or config_map.get("empresa_numero") or "S/N", 60) or "S/N"
    bairro_emit = _limpar_texto(emit.get("bairro") or config_map.get("empresa_bairro") or "Centro", 60) or "Centro"
    x_mun_emit = _limpar_texto(emit.get("cidade") or config_map.get("empresa_cidade") or "Campo Grande", 60) or "Campo Grande"
    cep_emit = _digits(emit.get("cep") or config_map.get("empresa_cep") or "79000000").zfill(8)[-8:]
    fone_emit = _digits(emit.get("telefone") or config_map.get("empresa_telefone"))
    ender_emit_fone = f"<fone>{fone_emit[:14]}</fone>" if len(fone_emit) >= 6 else ""

    emit_xml = (
        "<emit>"
        f"<CNPJ>{cnpj_emit}</CNPJ>"
        f"<xNome>{x_nome_emit}</xNome>"
        f"<xFant>{x_fant_emit}</xFant>"
        "<enderEmit>"
        f"<xLgr>{_escape_xml(_limpar_texto(end_raw, 60))}</xLgr>"
        f"<nro>{_escape_xml(nro_emit)}</nro>"
        f"<xBairro>{_escape_xml(bairro_emit)}</xBairro>"
        f"<cMun>{c_mun_emit}</cMun>"
        f"<xMun>{_escape_xml(x_mun_emit)}</xMun>"
        f"<UF>{uf_emit}</UF>"
        f"<CEP>{cep_emit}</CEP>"
        "<cPais>1058</cPais>"
        "<xPais>Brasil</xPais>"
        f"{ender_emit_fone}"
        "</enderEmit>"
        f"<IE>{ie_emit}</IE>"
        f"<CRT>{crt}</CRT>"
        "</emit>"
    )

    # Destinatário
    doc_dest = _digits(dest.get("cpfCnpj"))
    dest_xml = ""
    if is_nfce:
        if len(doc_dest) in (11, 14):
            tag_doc = "CNPJ" if len(doc_dest) == 14 else "CPF"
            x_nome_dest = HOMOLOG_XNOME_DEST if tp_amb == "2" else _limpar_texto(dest.get("nome") or "CONSUMIDOR", 60)
            dest_xml = (
                "<dest>"
                f"<{tag_doc}>{doc_dest}</{tag_doc}>"
                f"<xNome>{_escape_xml(x_nome_dest)}</xNome>"
                "<indIEDest>9</indIEDest>"
                "</dest>"
            )
    else:
        if len(doc_dest) not in (11, 14):
            raise ValueError("CPF (11 dígitos) ou CNPJ (14 dígitos) do destinatário é obrigatório para NF-e Modelo 55.")
        tag_doc = "CNPJ" if len(doc_dest) == 14 else "CPF"
        x_nome_dest = HOMOLOG_XNOME_DEST if tp_amb == "2" else _limpar_texto(dest.get("nome") or "CLIENTE", 60)
        ie_dest = _digits(dest.get("ie"))
        ind_ie_dest = "1" if ie_dest else str(dest.get("indIEDest") or "9")
        cep_dest = _digits(dest.get("cep") or cep_emit).zfill(8)[-8:]
        c_mun_dest_raw = _digits(dest.get("cmun"))
        if len(c_mun_dest_raw) == 7:
            c_mun_dest = c_mun_dest_raw
        else:
            ibge_cep, uf_cep = _resolver_cmun_por_cep(cep_dest)
            c_mun_dest = ibge_cep if len(ibge_cep) == 7 else c_mun_emit
            if uf_cep and not dest.get("uf"):
                uf_dest = uf_cep
        x_lgr_dest = _limpar_texto(dest.get("endereco") or "Endereco nao informado", 60)
        x_bairro_dest = _limpar_texto(dest.get("bairro") or "Centro", 60)
        x_mun_dest = _limpar_texto(dest.get("cidade") or x_mun_emit, 60)
        ie_dest_tag = f"<IE>{ie_dest}</IE>" if ie_dest and ind_ie_dest == "1" else ""
        dest_xml = (
            "<dest>"
            f"<{tag_doc}>{doc_dest}</{tag_doc}>"
            f"<xNome>{_escape_xml(x_nome_dest)}</xNome>"
            "<enderDest>"
            f"<xLgr>{_escape_xml(x_lgr_dest)}</xLgr>"
            "<nro>S/N</nro>"
            f"<xBairro>{_escape_xml(x_bairro_dest)}</xBairro>"
            f"<cMun>{c_mun_dest}</cMun>"
            f"<xMun>{_escape_xml(x_mun_dest)}</xMun>"
            f"<UF>{uf_dest}</UF>"
            f"<CEP>{cep_dest}</CEP>"
            "<cPais>1058</cPais>"
            "<xPais>Brasil</xPais>"
            "</enderDest>"
            f"<indIEDest>{ind_ie_dest}</indIEDest>"
            f"{ie_dest_tag}"
            "</dest>"
        )

    # Totais e rateio de frete/desconto para bater vNF ao centavo (evita Rejeição 610)
    frete_total = Decimal("0.00") if is_nfce else _dec(payload.get("freteValor")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    v_prod_itens = [
        (_dec(it.get("valorTotal")) if it.get("valorTotal") is not None else (_dec(it.get("quantidade") or 1) * _dec(it.get("valorUnitario")))).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        for it in itens_in
    ]
    total_prod = sum(v_prod_itens, Decimal("0.00"))
    total_ipi_devol = (
        sum((_dec(it.get("vIPIDevol")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP) for it in itens_in), Decimal("0.00"))
        if is_devolucao
        else Decimal("0.00")
    )
    total_venda_req = _dec(payload.get("totalVenda")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    esperado_sem_desc = total_prod + frete_total + total_ipi_devol
    desconto_total = (esperado_sem_desc - total_venda_req) if (Decimal("0") < total_venda_req < esperado_sem_desc) else Decimal("0.00")
    descontos_itens = _distribuir_desconto(
        [{"valorTotal": vp} for vp in v_prod_itens],
        desconto_total,
    )
    desconto_total_efetivo = sum(descontos_itens, Decimal("0.00"))
    v_nf = (total_prod - desconto_total_efetivo + frete_total + total_ipi_devol).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    # Itens
    det_xmls: list[str] = []
    frete_restante = frete_total
    for idx, it in enumerate(itens_in):
        n_item = idx + 1
        c_prod = _escape_xml(_limpar_texto(it.get("codigo") or f"PRD-{n_item}", 60))
        if is_nfce and tp_amb == "2" and idx == 0:
            x_prod_raw = HOMOLOG_XPROD_NFCE
        else:
            x_prod_raw = _limpar_texto(it.get("descricao") or f"PRODUTO {n_item}", 120)
        ncm = (_digits(it.get("ncm")) or "87082999").ljust(8, "0")[:8]
        cest = _digits(it.get("cest"))[:7]
        cfop = _digits(it.get("cfop")) or ("6411" if (is_devolucao and id_dest == "2") else ("5411" if is_devolucao else "5102"))
        u_com = _escape_xml(_limpar_texto(it.get("unidade") or "UN", 6))
        q_com = _dec(it.get("quantidade") or 1)
        if q_com <= Decimal("0"):
            q_com = Decimal("1")
        v_prod_i = v_prod_itens[idx]
        v_un_com = (v_prod_i / q_com).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
        v_desc_i = descontos_itens[idx]

        v_frete_i = Decimal("0.00")
        if frete_total > Decimal("0") and total_prod > Decimal("0"):
            if idx == len(itens_in) - 1:
                v_frete_i = frete_restante
            else:
                v_frete_i = (frete_total * v_prod_i / total_prod).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                if v_frete_i > frete_restante:
                    v_frete_i = frete_restante
            frete_restante -= v_frete_i

        cest_tag = f"<CEST>{cest}</CEST>" if len(cest) == 7 else ""
        frete_tag = f"<vFrete>{_fmt2(v_frete_i)}</vFrete>" if v_frete_i > Decimal("0") else ""
        desc_tag = f"<vDesc>{_fmt2(v_desc_i)}</vDesc>" if v_desc_i > Decimal("0") else ""

        icms_tag = _montar_icms_item(str(it.get("csosn") or ""), crt, is_devolucao)
        v_ipi_dev_i = _dec(it.get("vIPIDevol")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP) if is_devolucao else Decimal("0.00")
        p_devol_i = _dec(it.get("pDevol") if it.get("pDevol") is not None else 100)
        devol_tag = (
            f"<impostoDevol><pDevol>{_fmt2(p_devol_i)}</pDevol><IPI><vIPIDevol>{_fmt2(v_ipi_dev_i)}</vIPIDevol></IPI></impostoDevol>"
            if v_ipi_dev_i > Decimal("0")
            else ""
        )

        det_xmls.append(
            f'<det nItem="{n_item}">'
            "<prod>"
            f"<cProd>{c_prod}</cProd>"
            "<cEAN>SEM GTIN</cEAN>"
            f"<xProd>{_escape_xml(x_prod_raw)}</xProd>"
            f"<NCM>{ncm}</NCM>"
            f"{cest_tag}"
            f"<CFOP>{cfop}</CFOP>"
            f"<uCom>{u_com}</uCom>"
            f"<qCom>{_fmt4(q_com)}</qCom>"
            f"<vUnCom>{_fmt4(v_un_com)}</vUnCom>"
            f"<vProd>{_fmt2(v_prod_i)}</vProd>"
            "<cEANTrib>SEM GTIN</cEANTrib>"
            f"<uTrib>{u_com}</uTrib>"
            f"<qTrib>{_fmt4(q_com)}</qTrib>"
            f"<vUnTrib>{_fmt4(v_un_com)}</vUnTrib>"
            f"{frete_tag}"
            f"{desc_tag}"
            "<indTot>1</indTot>"
            "</prod>"
            "<imposto>"
            f"<ICMS>{icms_tag}</ICMS>"
            "<PIS><PISOutr><CST>99</CST><vBC>0.00</vBC><pPIS>0.00</pPIS><vPIS>0.00</vPIS></PISOutr></PIS>"
            "<COFINS><COFINSOutr><CST>99</CST><vBC>0.00</vBC><pCOFINS>0.00</pCOFINS><vCOFINS>0.00</vCOFINS></COFINSOutr></COFINS>"
            "</imposto>"
            f"{devol_tag}"
            "</det>"
        )

    # Pagamento
    forma_raw = str(payload.get("formaPagamento") or "").strip()
    t_pag = _mapear_forma_pagamento(forma_raw, is_devolucao)
    v_pag = Decimal("0.00") if is_devolucao else v_nf
    x_pag_tag = ""
    if t_pag == "99":
        desc_pag = "Link de Pagamento" if "link" in forma_raw.lower() else _limpar_texto(forma_raw or "Outros meios de pagamento", 60)
        x_pag_tag = f"<xPag>{_escape_xml(desc_pag)}</xPag>"
    card_tag = "<card><tpIntegra>2</tpIntegra></card>" if t_pag in ("03", "04", "17") else ""
    pag_xml = f"<pag><detPag><tPag>{t_pag}</tPag>{x_pag_tag}<vPag>{_fmt2(v_pag)}</vPag>{card_tag}</detPag></pag>"

    # Transporte
    if is_nfce:
        transp_xml = "<transp><modFrete>9</modFrete></transp>"
    else:
        transp_nome = _limpar_texto(payload.get("freteTransportadora") or "", 60)
        transporta_tag = f"<transporta><xNome>{_escape_xml(transp_nome)}</xNome></transporta>" if transp_nome else ""

        vol_parts: list[str] = []
        raw_qvol = payload.get("freteVolumes")
        try:
            q_vol = int(Decimal(str(raw_qvol or 0)))
        except Exception:
            q_vol = 0
        if q_vol > 0:
            vol_parts.append(f"<qVol>{q_vol}</qVol>")

        esp_val = _limpar_texto(payload.get("freteEspecie") or "", 60)
        if esp_val:
            vol_parts.append(f"<esp>{_escape_xml(esp_val)}</esp>")

        peso_l = _dec(payload.get("fretePesoLiquido")).quantize(Decimal("0.001"), rounding=ROUND_HALF_UP)
        if peso_l > Decimal("0"):
            vol_parts.append(f"<pesoL>{peso_l:.3f}</pesoL>")

        peso_b = _dec(payload.get("fretePesoBruto")).quantize(Decimal("0.001"), rounding=ROUND_HALF_UP)
        if peso_b > Decimal("0"):
            vol_parts.append(f"<pesoB>{peso_b:.3f}</pesoB>")

        vol_tag = f"<vol>{''.join(vol_parts)}</vol>" if vol_parts else ""
        transp_xml = f"<transp><modFrete>{mod_frete}</modFrete>{transporta_tag}{vol_tag}</transp>"

    # Informações adicionais
    inf_cpl_raw = _limpar_texto(
        payload.get("informacoesAdicionais")
        or (
            "Documento emitido por MEI optante pelo Simples Nacional."
            if crt == "4"
            else "Documento emitido por ME ou EPP optante pelo Simples Nacional."
        ),
        500,
    )
    inf_adic_xml = f"<infAdic><infCpl>{_escape_xml(inf_cpl_raw)}</infCpl></infAdic>"

    # Responsável técnico obrigatório na SEFAZ MS (NT 2018.005 / Rejeição 972)
    # Em MS, idCSRT e hashCSRT não são exigidos.
    rt_cnpj = _digits(os.environ.get("RESP_TEC_CNPJ") or config_map.get("resp_tec_cnpj") or cnpj_emit)
    if len(rt_cnpj) != 14:
        rt_cnpj = cnpj_emit
    rt_contato = _limpar_texto(
        os.environ.get("RESP_TEC_CONTATO") or config_map.get("resp_tec_contato") or "Responsavel Tecnico Pulo do Gato",
        60,
    )
    rt_email_cand = _limpar_texto(
        os.environ.get("RESP_TEC_EMAIL")
        or config_map.get("resp_tec_email")
        or emit.get("email")
        or config_map.get("empresa_email")
        or "",
        60,
    )
    rt_email = rt_email_cand if ("@" in rt_email_cand and "." in rt_email_cand and len(rt_email_cand) >= 6) else "fiscal@pulodogato.com.br"
    rt_fone = _digits(os.environ.get("RESP_TEC_FONE") or config_map.get("resp_tec_fone") or fone_emit)
    if len(rt_fone) < 6:
        rt_fone = "6733330000"
    inf_resp_tec_xml = (
        "<infRespTec>"
        f"<CNPJ>{rt_cnpj}</CNPJ>"
        f"<xContato>{_escape_xml(rt_contato)}</xContato>"
        f"<email>{_escape_xml(rt_email)}</email>"
        f"<fone>{rt_fone[:14]}</fone>"
        "</infRespTec>"
    )

    inf_nfe_xml = (
        f'<infNFe xmlns="http://www.portalfiscal.inf.br/nfe" Id="NFe{chave}" versao="4.00">'
        "<ide>"
        f"<cUF>{c_uf}</cUF>"
        f"<cNF>{c_nf_usado}</cNF>"
        f"<natOp>{nat_op}</natOp>"
        f"<mod>{modelo}</mod>"
        f"<serie>{serie}</serie>"
        f"<nNF>{numero}</nNF>"
        f"<dhEmi>{dh_emi_str}</dhEmi>"
        "<tpNF>1</tpNF>"
        f"<idDest>{id_dest}</idDest>"
        f"<cMunFG>{c_mun_emit}</cMunFG>"
        f"<tpImp>{'4' if is_nfce else '1'}</tpImp>"
        "<tpEmis>1</tpEmis>"
        f"<cDV>{c_dv}</cDV>"
        f"<tpAmb>{tp_amb}</tpAmb>"
        f"<finNFe>{finalidade}</finNFe>"
        f"<indFinal>{ind_final}</indFinal>"
        f"<indPres>{ind_pres}</indPres>"
        "<procEmi>0</procEmi>"
        "<verProc>PuloDoGato 2.0</verProc>"
        f"{nf_ref_xml}"
        "</ide>"
        f"{emit_xml}"
        f"{dest_xml}"
        f"{''.join(det_xmls)}"
        "<total><ICMSTot>"
        "<vBC>0.00</vBC><vICMS>0.00</vICMS><vICMSDeson>0.00</vICMSDeson>"
        "<vFCP>0.00</vFCP><vBCST>0.00</vBCST><vST>0.00</vST>"
        "<vFCPST>0.00</vFCPST><vFCPSTRet>0.00</vFCPSTRet>"
        f"<vProd>{_fmt2(total_prod)}</vProd>"
        f"<vFrete>{_fmt2(frete_total)}</vFrete>"
        "<vSeg>0.00</vSeg>"
        f"<vDesc>{_fmt2(desconto_total_efetivo)}</vDesc>"
        "<vII>0.00</vII><vIPI>0.00</vIPI>"
        f"<vIPIDevol>{_fmt2(total_ipi_devol)}</vIPIDevol>"
        "<vPIS>0.00</vPIS><vCOFINS>0.00</vCOFINS><vOutro>0.00</vOutro>"
        f"<vNF>{_fmt2(v_nf)}</vNF>"
        "</ICMSTot></total>"
        f"{transp_xml}"
        f"{pag_xml}"
        f"{inf_adic_xml}"
        f"{inf_resp_tec_xml}"
        "</infNFe>"
    )

    # QR Code v2.0 MS apenas para NFC-e (mod 65) — deve vir entre </infNFe> e <Signature>
    qr_code_url = ""
    inf_supl_xml = ""
    if is_nfce:
        if tp_amb == "2":
            csc_id = str(payload.get("cscId") or config_map.get("nfce_id_csc_homologacao") or config_map.get("nfce_id_csc") or "000001")
            csc_token = str(payload.get("cscToken") or config_map.get("nfce_csc_homologacao") or config_map.get("nfce_csc") or "")
        else:
            csc_id = str(payload.get("cscId") or config_map.get("nfce_id_csc") or "000001")
            csc_token = str(payload.get("cscToken") or config_map.get("nfce_csc") or "")
        qr_code_url = gerar_qrcode_nfce_ms(chave, tp_amb, csc_id, csc_token)
        inf_supl_xml = (
            "<infNFeSupl>"
            f"<qrCode><![CDATA[{qr_code_url}]]></qrCode>"
            f"<urlChave>{URL_CHAVE_MS}</urlChave>"
            "</infNFeSupl>"
        )

    signature_xml = assinar_inf_nfe(inf_nfe_xml, chave, private_key, cert_der_b64)

    # Ordem obrigatória XSD 4.00: infNFe -> (infNFeSupl se mod 65) -> Signature
    nfe_xml = (
        '<NFe xmlns="http://www.portalfiscal.inf.br/nfe">'
        f"{inf_nfe_xml}"
        f"{inf_supl_xml}"
        f"{signature_xml}"
        "</NFe>"
    )

    return {
        "nfe_xml": nfe_xml,
        "chave_acesso": chave,
        "modelo": modelo,
        "serie": serie,
        "numero": numero,
        "tp_amb": tp_amb,
        "qr_code_url": qr_code_url,
        "dh_emi": dh_emi_str,
    }


def _envelope_soap12(body_xml: str) -> str:
    return (
        '<?xml version="1.0" encoding="utf-8"?>'
        '<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '
        'xmlns:xsd="http://www.w3.org/2001/XMLSchema" '
        'xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">'
        f"<soap12:Body>{body_xml}</soap12:Body>"
        "</soap12:Envelope>"
    )


def _extrair_fault(root: ET.Element) -> str:
    fault = dfe._find_child(root, "Fault")
    if fault is None:
        return ""
    return dfe._find_text(fault, "Text", "faultstring") or "SOAP Fault retornado pela SEFAZ"


def _carregar_contexto_emissao(payload: dict[str, Any]) -> tuple[dict[str, str], dict[str, Any], str, str]:
    base_url, headers, config_map = dfe._carregar_config_supabase(payload)
    creds = dfe.carregar_certificado_a1(
        payload,
        config_map,
        base_url,
        headers,
        allow_auto_hydrate_vault=bool(payload.get("_is_admin")),
    )
    modelo = _normalizar_modelo(payload.get("modelo"), payload.get("tipo"))
    tp_amb = _normalizar_ambiente(payload.get("ambiente") or config_map.get("nfe_ambiente") or "2")
    return config_map, creds, modelo, tp_amb


def status_servico_sefaz(payload: dict[str, Any]) -> dict[str, Any]:
    """Consulta NFeStatusServico4 oficial da SEFAZ MS."""
    config_map, creds, modelo, tp_amb = _carregar_contexto_emissao(payload)
    uf = _limpar_texto(payload.get("uf") or config_map.get("empresa_uf") or "MS", 2).upper()
    c_uf = dfe.UF_CODES.get(uf, "50")
    endpoint = SEFAZ_MS_ENDPOINTS[modelo][tp_amb]["status"]

    soap = _envelope_soap12(
        '<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeStatusServico4">'
        '<consStatServ xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">'
        f"<tpAmb>{tp_amb}</tpAmb>"
        f"<cUF>{c_uf}</cUF>"
        "<xServ>STATUS</xServ>"
        "</consStatServ>"
        "</nfeDadosMsg>"
    )

    with dfe._criar_ssl_context(creds["cert_chain_pem"], creds["key_pem"]) as ssl_ctx:
        xml_resp = dfe.post_soap_http11(endpoint, soap, ssl_ctx, soap_action=SOAP_ACTIONS_400["status"])

    root = ET.fromstring(xml_resp)
    fault_txt = _extrair_fault(root)
    if fault_txt:
        return {"ok": False, "cStat": "SOAP_FAULT", "xMotivo": fault_txt, "endpoint": endpoint}

    ret = dfe._find_child(root, "retConsStatServ")
    if ret is None:
        ret = root
    c_stat = dfe._find_text(ret, "cStat")
    return {
        "ok": c_stat == "107",
        "cStat": c_stat,
        "xMotivo": dfe._find_text(ret, "xMotivo"),
        "tMed": dfe._find_text(ret, "tMed"),
        "dhRecbto": dfe._find_text(ret, "dhRecbto"),
        "modelo": modelo,
        "ambiente": "producao" if tp_amb == "1" else "homologacao",
        "endpoint": endpoint,
    }


def _parse_prot_nfe(xml_resp: str) -> tuple[str, str, str, str, str, str]:
    root = ET.fromstring(xml_resp)
    fault_txt = _extrair_fault(root)
    if fault_txt:
        return "SOAP_FAULT", fault_txt, "", "", "", ""
    ret = dfe._find_child(root, "retEnviNFe")
    if ret is None:
        ret = dfe._find_child(root, "retConsReciNFe")
    if ret is None:
        ret = root
    c_stat_lote = dfe._find_text(ret, "cStat")
    x_motivo_lote = dfe._find_text(ret, "xMotivo")
    n_rec = dfe._find_text(ret, "nRec")
    prot_el = dfe._find_child(ret, "protNFe")
    if prot_el is None:
        return c_stat_lote, x_motivo_lote, "", "", n_rec, ""
    inf_prot = dfe._find_child(prot_el, "infProt")
    if inf_prot is None:
        inf_prot = prot_el
    c_stat_prot = dfe._find_text(inf_prot, "cStat") or c_stat_lote
    x_motivo_prot = dfe._find_text(inf_prot, "xMotivo") or x_motivo_lote
    n_prot = dfe._find_text(inf_prot, "nProt")
    dh_recbto = dfe._find_text(inf_prot, "dhRecbto")
    prot_xml = ET.tostring(prot_el, encoding="unicode")
    prot_xml = re.sub(r'\s+xmlns:ns\d+="[^"]*"', "", prot_xml)
    prot_xml = re.sub(r"</?ns\d+:", lambda m: m.group(0)[0 : 2 if m.group(0).startswith("</") else 1], prot_xml)
    if 'xmlns="http://www.portalfiscal.inf.br/nfe"' not in prot_xml:
        prot_xml = prot_xml.replace("<protNFe", '<protNFe xmlns="http://www.portalfiscal.inf.br/nfe"', 1)
    return c_stat_prot, x_motivo_prot, n_prot, dh_recbto, n_rec, prot_xml


def emitir_nfe_sefaz(payload: dict[str, Any]) -> dict[str, Any]:
    """Transmite NF-e (55) ou NFC-e (65) em tempo real para a SEFAZ MS."""
    config_map, creds, modelo, tp_amb = _carregar_contexto_emissao(payload)
    doc = build_nfe_assinada(
        payload,
        config_map=config_map,
        private_key=creds["private_key"],
        cert_der_b64=creds["cert_der_b64"],
    )

    endpoints = SEFAZ_MS_ENDPOINTS[doc["modelo"]][doc["tp_amb"]]
    id_lote = str(int(time.time() * 1000))[-15:]
    soap_envio = _envelope_soap12(
        '<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeAutorizacao4">'
        '<enviNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">'
        f"<idLote>{id_lote}</idLote>"
        "<indSinc>1</indSinc>"
        f"{doc['nfe_xml']}"
        "</enviNFe>"
        "</nfeDadosMsg>"
    )

    with dfe._criar_ssl_context(creds["cert_chain_pem"], creds["key_pem"]) as ssl_ctx:
        xml_resp = dfe.post_soap_http11(
            endpoints["autorizacao"],
            soap_envio,
            ssl_ctx,
            soap_action=SOAP_ACTIONS_400["autorizacao"],
            timeout=45,
        )
        c_stat, x_motivo, n_prot, dh_recbto, n_rec, prot_xml = _parse_prot_nfe(xml_resp)

        # Fallback caso a SEFAZ devolva processamento assíncrono (cStat 103 + nRec)
        if c_stat == "103" and n_rec:
            soap_rec = _envelope_soap12(
                '<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeRetAutorizacao4">'
                '<consReciNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">'
                f"<tpAmb>{doc['tp_amb']}</tpAmb>"
                f"<nRec>{_digits(n_rec)}</nRec>"
                "</consReciNFe>"
                "</nfeDadosMsg>"
            )
            for _ in range(3):
                time.sleep(1.5)
                resp_rec = dfe.post_soap_http11(
                    endpoints["ret_autorizacao"],
                    soap_rec,
                    ssl_ctx,
                    soap_action=SOAP_ACTIONS_400["ret_autorizacao"],
                )
                c_stat, x_motivo, n_prot, dh_recbto, _, prot_xml = _parse_prot_nfe(resp_rec)
                if c_stat != "105":
                    break

    autorizada = c_stat in ("100", "150") and bool(n_prot)
    xml_proc = (
        f'<?xml version="1.0" encoding="UTF-8"?>'
        f'<nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">'
        f"{doc['nfe_xml']}{prot_xml}"
        f"</nfeProc>"
        if autorizada and prot_xml
        else ""
    )

    return {
        "ok": autorizada,
        "autorizada": autorizada,
        "cStat": c_stat,
        "xMotivo": x_motivo,
        "protocolo": n_prot,
        "dhRecbto": dh_recbto,
        "chaveAcesso": doc["chave_acesso"],
        "modelo": doc["modelo"],
        "serie": doc["serie"],
        "numero": doc["numero"],
        "ambiente": "producao" if doc["tp_amb"] == "1" else "homologacao",
        "qrCodeUrl": doc["qr_code_url"],
        "xmlProc": xml_proc,
        "endpoint": endpoints["autorizacao"],
    }


def cancelar_nfe_sefaz(payload: dict[str, Any]) -> dict[str, Any]:
    """Envia evento de Cancelamento (110111) oficial para NFeRecepcaoEvento4 da SEFAZ MS."""
    config_map, creds, modelo, tp_amb = _carregar_contexto_emissao(payload)
    chave = _digits(payload.get("chaveAcesso"))
    if len(chave) != 44:
        raise ValueError("Chave de acesso inválida (44 dígitos obrigatórios).")
    n_prot = _digits(payload.get("protocoloAutorizacao"))
    if not n_prot:
        raise ValueError("Protocolo de autorização original é obrigatório para cancelar na SEFAZ.")
    just = _limpar_texto(payload.get("justificativa"), 255)
    if len(just) < 15:
        raise ValueError("A justificativa do cancelamento deve ter no mínimo 15 caracteres.")

    cnpj = _digits(payload.get("cnpjEmitente") or config_map.get("empresa_cnpj"))
    if len(cnpj) != 14:
        raise ValueError("CNPJ do emitente inválido para cancelamento.")
    c_orgao = chave[:2] or "50"
    n_seq = "1"
    evento_id = f"ID110111{chave}01"
    dh_evento = _now_ms_iso()

    inf_evento = (
        f'<infEvento xmlns="http://www.portalfiscal.inf.br/nfe" Id="{evento_id}">'
        f"<cOrgao>{c_orgao}</cOrgao>"
        f"<tpAmb>{tp_amb}</tpAmb>"
        f"<CNPJ>{cnpj}</CNPJ>"
        f"<chNFe>{chave}</chNFe>"
        f"<dhEvento>{dh_evento}</dhEvento>"
        "<tpEvento>110111</tpEvento>"
        f"<nSeqEvento>{n_seq}</nSeqEvento>"
        "<verEvento>1.00</verEvento>"
        '<detEvento versao="1.00">'
        "<descEvento>Cancelamento</descEvento>"
        f"<nProt>{n_prot}</nProt>"
        f"<xJust>{_escape_xml(just)}</xJust>"
        "</detEvento>"
        "</infEvento>"
    )

    inf_evento_c14n = ET.canonicalize(inf_evento)
    digest_b64 = base64.b64encode(hashlib.sha1(inf_evento_c14n.encode("utf-8")).digest()).decode("ascii")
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
    signed_info_c14n = ET.canonicalize(signed_info)
    signature_raw = creds["private_key"].sign(
        signed_info_c14n.encode("utf-8"),
        padding.PKCS1v15(),
        hashes.SHA1(),
    )
    signature_b64 = base64.b64encode(signature_raw).decode("ascii")
    signature_xml = (
        '<Signature xmlns="http://www.w3.org/2000/09/xmldsig#">'
        f"{signed_info_c14n}"
        f"<SignatureValue>{signature_b64}</SignatureValue>"
        f"<KeyInfo><X509Data><X509Certificate>{creds['cert_der_b64']}</X509Certificate></X509Data></KeyInfo>"
        "</Signature>"
    )

    id_lote = str(int(time.time() * 1000))[-15:]
    soap = _envelope_soap12(
        '<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4">'
        '<envEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00">'
        f"<idLote>{id_lote}</idLote>"
        f'<evento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00">{inf_evento}{signature_xml}</evento>'
        "</envEvento>"
        "</nfeDadosMsg>"
    )

    endpoint = SEFAZ_MS_ENDPOINTS[modelo][tp_amb]["evento"]
    with dfe._criar_ssl_context(creds["cert_chain_pem"], creds["key_pem"]) as ssl_ctx:
        xml_resp = dfe.post_soap_http11(endpoint, soap, ssl_ctx, soap_action=SOAP_ACTIONS_400["evento"])

    root = ET.fromstring(xml_resp)
    fault_txt = _extrair_fault(root)
    if fault_txt:
        return {"ok": False, "cStat": "SOAP_FAULT", "xMotivo": fault_txt, "endpoint": endpoint}

    ret_ev = dfe._find_child(root, "retEvento")
    if ret_ev is None:
        ret_ev = root
    c_stat = dfe._find_text(ret_ev, "cStat")
    x_motivo = dfe._find_text(ret_ev, "xMotivo")
    prot_canc = dfe._find_text(ret_ev, "nProt")
    dh_reg = dfe._find_text(ret_ev, "dhRegEvento")
    ok_canc = c_stat in ("135", "136", "155")

    return {
        "ok": ok_canc,
        "cStat": c_stat,
        "xMotivo": x_motivo,
        "protocoloCancelamento": prot_canc,
        "dhRegEvento": dh_reg,
        "endpoint": endpoint,
    }


def consultar_protocolo_sefaz(payload: dict[str, Any]) -> dict[str, Any]:
    """Consulta a situação atual de uma NF-e/NFC-e pela chave em NFeConsultaProtocolo4."""
    _, creds, modelo, tp_amb = _carregar_contexto_emissao(payload)
    chave = _digits(payload.get("chaveAcesso"))
    if len(chave) != 44:
        raise ValueError("Chave de acesso inválida (44 dígitos obrigatórios).")
    endpoint = SEFAZ_MS_ENDPOINTS[modelo][tp_amb]["consulta"]

    soap = _envelope_soap12(
        '<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeConsultaProtocolo4">'
        '<consSitNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">'
        f"<tpAmb>{tp_amb}</tpAmb>"
        "<xServ>CONSULTAR</xServ>"
        f"<chNFe>{chave}</chNFe>"
        "</consSitNFe>"
        "</nfeDadosMsg>"
    )

    with dfe._criar_ssl_context(creds["cert_chain_pem"], creds["key_pem"]) as ssl_ctx:
        xml_resp = dfe.post_soap_http11(endpoint, soap, ssl_ctx, soap_action=SOAP_ACTIONS_400["consulta"])

    root = ET.fromstring(xml_resp)
    fault_txt = _extrair_fault(root)
    if fault_txt:
        return {"ok": False, "cStat": "SOAP_FAULT", "xMotivo": fault_txt, "endpoint": endpoint}

    ret = dfe._find_child(root, "retConsSitNFe")
    if ret is None:
        ret = root
    c_stat = dfe._find_text(ret, "cStat")
    return {
        "ok": c_stat in ("100", "101", "110", "150", "151", "155"),
        "cStat": c_stat,
        "xMotivo": dfe._find_text(ret, "xMotivo"),
        "protocolo": dfe._find_text(ret, "nProt"),
        "dhRecbto": dfe._find_text(ret, "dhRecbto"),
        "chaveAcesso": chave,
        "endpoint": endpoint,
    }

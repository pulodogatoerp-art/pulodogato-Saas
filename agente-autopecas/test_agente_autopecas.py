import base64
import gzip
import http.client
import json
import os
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import MagicMock, patch

import agente_autopecas as ag
import sefaz_dfe_bridge as dfe


class TestAgenteAutopecas(unittest.TestCase):
    def test_load_env_files_carrega_chaves(self):
        with tempfile.TemporaryDirectory() as tmp:
            env_path = Path(tmp) / ".env"
            env_path.write_text('NVIDIA_API_KEY="nvapi-teste-123"\n# comentario\nAI_PROVIDER=nvidia\n', encoding="utf-8")
            os.environ.pop("NVIDIA_API_KEY", None)
            os.environ.pop("AI_PROVIDER", None)
            ag.load_env_files(Path(tmp))
            self.assertEqual(os.environ.get("NVIDIA_API_KEY"), "nvapi-teste-123")
            self.assertEqual(os.environ.get("AI_PROVIDER"), "nvidia")
            os.environ.pop("NVIDIA_API_KEY", None)
            os.environ.pop("AI_PROVIDER", None)

    def test_parse_duckduckgo_html_extrai_links_e_snippets(self):
        sample_html = """
        <div class="result">
          <a class="result__a" href="https://duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fpsl55">Filtro PSL55 Tecfil Equivalente</a>
          <a class="result__snippet">Equivalente W712/75 Mann, OC90 Mahle e PH5949 Fram para GM Onix/Celta.</a>
        </div>
        """
        res = ag.parse_duckduckgo_html(sample_html, limite=5)
        self.assertEqual(len(res), 1)
        self.assertEqual(res[0]["titulo"], "Filtro PSL55 Tecfil Equivalente")
        self.assertEqual(res[0]["url"], "https://example.com/psl55")
        self.assertIn("OC90 Mahle", res[0]["resumo"])

    def test_responder_consulta_com_nvidia_nim_e_estoque(self):
        mock_estoque = {
            "ok": True,
            "quantidade": 1,
            "itens": [
                {
                    "nome": "FILTRO DE OLEO PSL55",
                    "codigo_fabrica": "PSL55",
                    "marca": "TECFIL",
                    "aplicacao": "GM Onix 1.0 1.4",
                    "estoque_total": 8,
                    "preco_venda": 32.5,
                    "localizacao": "A1",
                }
            ],
        }
        mock_web = {
            "ok": True,
            "quantidade": 1,
            "itens": [{"titulo": "Tecfil PSL55", "url": "https://tecfil.com.br", "resumo": "Equivalente OC90"}],
        }

        with (
            patch.object(ag, "buscar_estoque_supabase", return_value=mock_estoque),
            patch.object(ag, "buscar_internet_duckduckgo", return_value=mock_web),
            patch.object(ag, "chamar_nvidia_nim", return_value="Use o PSL55 Tecfil (8 em estoque). Confirme ano do Onix.") as mock_nvidia,
        ):
            res = ag.responder_consulta(
                "Qual filtro para Onix 2019?",
                segmento="Carro",
                repositorio_trechos=[{"titulo": "Catálogo Tecfil", "fabricante": "Tecfil", "trecho": "PSL55 -> Onix 1.0/1.4"}],
                config_override={"provedor": "nvidia", "nvidia_api_key": "nvapi-fake"},
            )

        self.assertTrue(res["ok"])
        self.assertEqual(res["provedor"], "nvidia")
        self.assertEqual(res["modelo"], ag.DEFAULT_NVIDIA_MODEL)
        self.assertIn("PSL55 Tecfil", res["resposta"])
        self.assertEqual(len(res["fontes_estoque"]), 1)
        mock_nvidia.assert_called_once()
        mensagens_enviadas = mock_nvidia.call_args[0][0]
        self.assertEqual(mensagens_enviadas[0]["role"], "system")
        self.assertIn("FILTRO DE OLEO PSL55", mensagens_enviadas[-1]["content"])
        self.assertIn("Catálogo Tecfil", mensagens_enviadas[-1]["content"])

    def test_chamar_gemini_sdk_atual_interactions(self):
        fake_client = MagicMock()
        fake_interaction = MagicMock()
        fake_interaction.output_text = "Filtro hidráulico John Deere AT308569."
        fake_client.interactions.create.return_value = fake_interaction

        with patch("google.genai.Client", return_value=fake_client) as mock_cls:
            out = ag.chamar_gemini("Filtro John Deere 6110J", "[ESTOQUE]: vazio", "gemini-key-test")

        mock_cls.assert_called_once_with(api_key="gemini-key-test")
        fake_client.interactions.create.assert_called_once()
        kwargs = fake_client.interactions.create.call_args.kwargs
        self.assertEqual(kwargs["model"], ag.DEFAULT_GEMINI_MODEL)
        self.assertEqual(kwargs["store"], False)
        self.assertEqual(kwargs["generation_config"], {"thinking_level": "low", "temperature": 0.2})
        self.assertIn("Agrícola", kwargs["system_instruction"])
        self.assertEqual(out, "Filtro hidráulico John Deere AT308569.")

    def test_responder_consulta_gemini_administrador_economico_com_estoque(self):
        estoque_front = [
            {
                "nome": "FILTRO DE OLEO W712/75",
                "codigo_fabrica": "W712/75",
                "marca": "MANN",
                "aplicacao": "Onix 1.0",
                "estoque_total": 4,
                "preco_venda": 38.0,
            }
        ]
        with (
            patch.object(ag, "buscar_estoque_supabase") as mock_supa,
            patch.object(ag, "buscar_internet_duckduckgo", return_value={"ok": True, "itens": []}),
            patch.object(ag, "chamar_nvidia_nim") as mock_nv,
            patch.object(ag, "chamar_gemini", return_value="Use MANN W712/75 (4 un em estoque).") as mock_gem,
        ):
            res = ag.responder_consulta(
                "Filtro Onix",
                segmento="Carro",
                fontes_estoque=estoque_front,
                consultar_estoque=False,
                modo_auxiliar="auto",
                config_override={
                    "provedor": "gemini",
                    "gemini_api_key": "AQ.fake",
                    "nvidia_api_key": "nvapi-fake",
                },
            )
        mock_supa.assert_not_called()
        mock_nv.assert_not_called()
        self.assertTrue(res["ok"])
        self.assertEqual(res["provedor"], "gemini")
        self.assertEqual(res["modo_execucao"], "economico")
        self.assertFalse(res["auxiliar_utilizado"])
        self.assertIn("W712/75", mock_gem.call_args[0][1])

    def test_responder_consulta_gemini_administrador_com_auxiliar_sem_duplicar_web(self):
        estoque_front = [{"nome": "FILTRO OLEO", "codigo_fabrica": "LF16015", "estoque_total": 2, "preco_venda": 95}]
        web_mock = {"ok": True, "itens": [{"titulo": "Catalogo Cummins", "url": "https://x.com", "resumo": "LF16015 = PSL339"}]}
        with (
            patch.object(ag, "buscar_estoque_supabase", return_value={"ok": True, "itens": []}),
            patch.object(ag, "buscar_internet_duckduckgo", return_value=web_mock),
            patch.object(ag, "chamar_nvidia_nim", return_value="Equiv: LF16015 / PSL339.") as mock_nv,
            patch.object(ag, "chamar_gemini", return_value="Consolidado pelo Administrador Gemini.") as mock_gem,
        ):
            res = ag.responder_consulta(
                "Equivalente filtro Cummins Euro 5",
                segmento="Pesado",
                fontes_estoque=estoque_front,
                consultar_estoque=False,
                modo_auxiliar="auto",
                config_override={
                    "provedor": "gemini",
                    "gemini_api_key": "AQ.fake",
                    "nvidia_api_key": "nvapi-fake",
                },
            )
        mock_nv.assert_called_once()
        mock_gem.assert_called_once()
        # Auxiliar NÃO recebeu estoque; Administrador NÃO recebeu bloco bruto [WEB]
        prompt_aux = mock_nv.call_args[0][0][-1]["content"]
        prompt_admin = mock_gem.call_args[0][1]
        self.assertNotIn("[ESTOQUE]", prompt_aux)
        self.assertIn("[WEB]", prompt_aux)
        self.assertIn("[ESTOQUE]", prompt_admin)
        self.assertIn("[BOLETIM AUXILIAR]", prompt_admin)
        self.assertNotIn("[WEB]", prompt_admin)
        self.assertEqual(res["provedor"], "gemini+nvidia")
        self.assertEqual(res["modo_execucao"], "complementar")
        self.assertTrue(res["auxiliar_utilizado"])

    def test_responder_consulta_fallback_gemini_para_nvidia(self):
        with (
            patch.object(ag, "buscar_estoque_supabase", return_value={"ok": True, "itens": []}),
            patch.object(ag, "buscar_internet_duckduckgo", return_value={"ok": True, "itens": []}),
            patch.object(ag, "chamar_gemini", side_effect=RuntimeError("quota")),
            patch.object(ag, "chamar_nvidia_nim", return_value="Resposta via fallback NVIDIA."),
        ):
            res = ag.responder_consulta(
                "Pastilha Gol G6",
                segmento="Carro",
                modo_auxiliar="nunca",
                config_override={
                    "provedor": "gemini",
                    "gemini_api_key": "AQ.fake",
                    "nvidia_api_key": "nvapi-fake",
                },
            )
        self.assertTrue(res["ok"])
        self.assertEqual(res["provedor"], "nvidia")
        self.assertEqual(res["modo_execucao"], "fallback")
        self.assertFalse(res["auxiliar_utilizado"])
        self.assertIn("auxiliar NVIDIA", res.get("aviso", ""))


class TestSefazDfeBridge(unittest.TestCase):
    def test_build_dist_dfe_soap_nsu_e_chave(self):
        soap_nsu = dfe.build_dist_dfe_soap(
            tp_amb="1",
            c_uf_autor="50",
            cnpj="64.514.013/0001-61",
            ult_nsu="123",
        )
        self.assertIn("<tpAmb>1</tpAmb>", soap_nsu)
        self.assertIn("<cUFAutor>50</cUFAutor>", soap_nsu)
        self.assertIn("<CNPJ>64514013000161</CNPJ>", soap_nsu)
        self.assertIn("<ultNSU>000000000000123</ultNSU>", soap_nsu)

        chave = "50261264514013000161550010000009731623209881"
        soap_ch = dfe.build_dist_dfe_soap(
            tp_amb="1",
            c_uf_autor="50",
            cnpj="64514013000161",
            chave_acesso=chave,
        )
        self.assertIn(f"<consChNFe><chNFe>{chave}</chNFe></consChNFe>", soap_ch)

    def test_parse_ret_dist_dfe_mescla_resnfe_procnfe_e_cancelamento(self):
        ch1 = "35261112345678000195550010000012341000012345"
        ch2 = "35261112345678000195550010000056781000056789"

        res_nfe_1 = (
            '<resNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01">'
            f"<chNFe>{ch1}</chNFe><CNPJ>12345678000195</CNPJ><xNome>DISTRIBUIDORA ALFA</xNome>"
            "<dhEmi>2026-11-20T10:00:00-03:00</dhEmi><vNF>1250.50</vNF><cSitNFe>1</cSitNFe>"
            "</resNFe>"
        )
        proc_nfe_1 = (
            '<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">'
            f'<NFe><infNFe Id="NFe{ch1}" versao="4.00">'
            "<ide><nNF>1234</nNF><serie>1</serie><dhEmi>2026-11-20T10:00:00-03:00</dhEmi></ide>"
            "<emit><CNPJ>12345678000195</CNPJ><xNome>DISTRIBUIDORA ALFA LTDA</xNome></emit>"
            "<dest><CNPJ>64514013000161</CNPJ></dest>"
            "<total><ICMSTot><vNF>1250.50</vNF></ICMSTot></total>"
            "</infNFe></NFe>"
            "<protNFe><infProt><cStat>100</cStat></infProt></protNFe>"
            "</nfeProc>"
        )
        res_nfe_2 = (
            '<resNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01">'
            f"<chNFe>{ch2}</chNFe><CNPJ>12345678000195</CNPJ><xNome>FORNECEDOR BETA</xNome>"
            "<dhEmi>2026-11-21T11:00:00-03:00</dhEmi><vNF>320.00</vNF><cSitNFe>1</cSitNFe>"
            "</resNFe>"
        )
        ev_canc_2 = (
            '<resEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01">'
            f"<chNFe>{ch2}</chNFe><tpEvento>110111</tpEvento>"
            "</resEvento>"
        )

        def gz(txt: str) -> str:
            return base64.b64encode(gzip.compress(txt.encode("utf-8"))).decode("ascii")

        xml_ret = (
            '<retDistDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01">'
            "<cStat>138</cStat><xMotivo>Documento localizado</xMotivo>"
            "<ultNSU>000000000000010</ultNSU><maxNSU>000000000000015</maxNSU>"
            "<loteDistDFeInt>"
            f'<docZip NSU="000000000000007" schema="resNFe_v1.01.xsd">{gz(res_nfe_1)}</docZip>'
            f'<docZip NSU="000000000000008" schema="procNFe_v4.00.xsd">{gz(proc_nfe_1)}</docZip>'
            f'<docZip NSU="000000000000009" schema="resNFe_v1.01.xsd">{gz(res_nfe_2)}</docZip>'
            f'<docZip NSU="000000000000010" schema="resEvento_v1.01.xsd">{gz(ev_canc_2)}</docZip>'
            "</loteDistDFeInt>"
            "</retDistDFeInt>"
        )

        parsed = dfe.parse_ret_dist_dfe(xml_ret, cnpj_destinatario="64514013000161")
        self.assertEqual(parsed["cStat"], "138")
        self.assertEqual(parsed["ultNSU"], "000000000000010")
        self.assertEqual(parsed["maxNSU"], "000000000000015")
        self.assertEqual(len(parsed["notas"]), 2)

        by_ch = {n["chaveAcesso"]: n for n in parsed["notas"]}
        self.assertTrue(by_ch[ch1]["temXmlCompleto"])
        self.assertEqual(by_ch[ch1]["tipoDocumento"], "procNFe")
        self.assertEqual(by_ch[ch1]["emitenteNome"], "DISTRIBUIDORA ALFA LTDA")
        self.assertEqual(by_ch[ch2]["status"], "cancelada")
        self.assertFalse(by_ch[ch2]["temXmlCompleto"])

    def test_build_manifestacao_ciencia_soap_sem_auto_fechamento_em_signed_info(self):
        from cryptography.hazmat.primitives.asymmetric import rsa

        fake_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        soap = dfe.build_manifestacao_ciencia_soap(
            chave_acesso="50261264514013000161550010000009731623209881",
            cnpj="64514013000161",
            tp_amb="1",
            private_key=fake_key,
            cert_der_b64="REVSUkVTVA==",
            dh_evento="2026-12-07T09:00:00-04:00",
        )
        signed_block = soap.split("<SignedInfo", 1)[1].split("</SignedInfo>", 1)[0]
        self.assertNotIn("/>", signed_block)
        self.assertIn("<tpEvento>210210</tpEvento>", soap)
        self.assertIn("<descEvento>Ciencia da Operacao</descEvento>", soap)

    def test_post_soap_http11_envia_soap_action_e_buscar_pfx_local_dir(self):
        mock_conn = MagicMock()
        mock_resp = MagicMock()
        mock_resp.status = 200
        mock_resp.read.return_value = b"<retEvento><cStat>135</cStat></retEvento>"
        mock_conn.getresponse.return_value = mock_resp

        with patch("http.client.HTTPSConnection", return_value=mock_conn):
            out = dfe.post_soap_http11(
                dfe.EVENTO_ENDPOINTS["1"],
                "<soap12:Envelope/>",
                MagicMock(),
                soap_action=dfe.SOAP_ACTIONS["evento"],
            )

        self.assertIn("<cStat>135</cStat>", out)
        _, _, kwargs = mock_conn.request.mock_calls[0]
        headers = kwargs["headers"]
        self.assertIn(f'action="{dfe.SOAP_ACTIONS["evento"]}"', headers["Content-Type"])
        self.assertEqual(headers["SOAPAction"], f'"{dfe.SOAP_ACTIONS["evento"]}"')

        with tempfile.TemporaryDirectory() as tmp:
            certs_dir = Path(tmp) / ".local-certs"
            certs_dir.mkdir()
            (certs_dir / "teste-a1.pfx").write_bytes(b"PFX_BYTES_OK")
            with patch.object(dfe, "LOCAL_CERTS_DIR", certs_dir):
                self.assertEqual(dfe._buscar_pfx_local_dir(), b"PFX_BYTES_OK")

    def test_build_manifestacao_200_e_fallback_596_mais_dist_nsu(self):
        from cryptography.hazmat.primitives.asymmetric import rsa

        fake_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        chave = "50261148263262000418550010000134081002400155"
        soap_200 = dfe.build_manifestacao_soap(
            chave_acesso=chave,
            cnpj="64514013000161",
            tp_amb="1",
            private_key=fake_key,
            cert_der_b64="REVSUkVTVA==",
            tp_evento="210200",
            desc_evento="Confirmacao da Operacao",
            dh_evento="2026-12-07T09:00:00-04:00",
        )
        signed_block = soap_200.split("<SignedInfo", 1)[1].split("</SignedInfo>", 1)[0]
        self.assertNotIn("/>", signed_block)
        self.assertIn("<tpEvento>210200</tpEvento>", soap_200)
        self.assertIn("<descEvento>Confirmacao da Operacao</descEvento>", soap_200)

        proc_nfe = (
            '<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">'
            f'<NFe><infNFe Id="NFe{chave}" versao="4.00">'
            "<ide><nNF>13408</nNF><serie>1</serie><dhEmi>2026-11-10T10:00:00-04:00</dhEmi></ide>"
            "<emit><CNPJ>48263262000418</CNPJ><xNome>FORNECEDOR TESTE</xNome></emit>"
            "<dest><CNPJ>64514013000161</CNPJ></dest>"
            "<total><ICMSTot><vNF>500.00</vNF></ICMSTot></total>"
            "</infNFe></NFe><protNFe><infProt><cStat>100</cStat></infProt></protNFe></nfeProc>"
        )
        gz_b64 = base64.b64encode(gzip.compress(proc_nfe.encode("utf-8"))).decode("ascii")
        ret_137 = '<retDistDFeInt xmlns="http://www.portalfiscal.inf.br/nfe"><cStat>137</cStat><xMotivo>Nenhum</xMotivo><ultNSU>0</ultNSU><maxNSU>0</maxNSU></retDistDFeInt>'
        ret_138 = (
            '<retDistDFeInt xmlns="http://www.portalfiscal.inf.br/nfe">'
            "<cStat>138</cStat><xMotivo>OK</xMotivo><ultNSU>1</ultNSU><maxNSU>1</maxNSU>"
            f'<loteDistDFeInt><docZip NSU="1" schema="procNFe_v4.00.xsd">{gz_b64}</docZip></loteDistDFeInt>'
            "</retDistDFeInt>"
        )
        ev_596 = '<retEvento xmlns="http://www.portalfiscal.inf.br/nfe"><infEvento><cStat>596</cStat><xMotivo>Prazo 10 dias</xMotivo></infEvento></retEvento>'
        ev_135 = '<retEvento xmlns="http://www.portalfiscal.inf.br/nfe"><infEvento><cStat>135</cStat><xMotivo>Evento registrado</xMotivo></infEvento></retEvento>'

        respostas = [ret_137, ev_596, ev_135, ret_137, ret_137, ret_138]
        dfe._CACHE_PROC_NFE.pop(chave, None)
        with (
            patch.object(dfe, "post_soap_http11", side_effect=respostas),
            patch("sefaz_dfe_bridge.time.sleep"),
        ):
            res = dfe._consultar_e_manifestar_chave(
                chave,
                params={"tpAmb": "1", "cUFAutor": "50", "cnpj": "64514013000161", "uf": "MS"},
                creds={"private_key": fake_key, "cert_der_b64": "REVSUkVTVA=="},
                ssl_ctx=MagicMock(),
                manifestar_ciencia=True,
            )
        dfe._CACHE_PROC_NFE.pop(chave, None)

        self.assertTrue(res["ok"])
        self.assertEqual(res["eventoTipo"], "210200")
        self.assertEqual(res["eventoCStat"], "135")
        self.assertIn("<nNF>13408</nNF>", res["xmlText"])


class TestBridgeAuthAndCors(unittest.TestCase):
    def test_cors_local_vs_producao(self):
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("ALLOWED_ORIGINS", None)
            self.assertEqual(ag._resolver_allow_origin(None, "127.0.0.1"), ("*", False))
            self.assertEqual(
                ag._resolver_allow_origin("https://pulodogato-erp.g-autopecaseacessorios.workers.dev", "0.0.0.0"),
                ("https://pulodogato-erp.g-autopecaseacessorios.workers.dev", True),
            )
            self.assertEqual(
                ag._resolver_allow_origin("https://evil.example.com", "0.0.0.0"),
                ("https://pulodogato-erp.g-autopecaseacessorios.workers.dev", True),
            )

    def test_http_post_exige_jwt_quando_require_auth_true(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), ag._criar_handler(require_auth=True, host="0.0.0.0"))
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
            conn.request("GET", "/health")
            health_resp = conn.getresponse()
            health_body = json.loads(health_resp.read().decode("utf-8"))
            self.assertEqual(health_resp.status, 200)
            self.assertTrue(health_body["auth_required"])

            conn.request("POST", "/chat", body=b"{}", headers={"Content-Type": "application/json"})
            unauth_resp = conn.getresponse()
            unauth_body = json.loads(unauth_resp.read().decode("utf-8"))
            self.assertEqual(unauth_resp.status, 401)
            self.assertFalse(unauth_body["ok"])

            with patch.object(ag, "_validar_jwt_supabase", return_value=(True, "", "user-123")) as mock_jwt:
                conn.request(
                    "POST",
                    "/chat",
                    body=b"{}",
                    headers={"Content-Type": "application/json", "Authorization": "Bearer fake-jwt"},
                )
                auth_resp = conn.getresponse()
                auth_resp.read()
                self.assertEqual(auth_resp.status, 400)
                mock_jwt.assert_called_once_with("Bearer fake-jwt")
        finally:
            server.shutdown()
            server.server_close()


    def test_upload_limits_pdf_validation_rate_limit_e_pfx(self):
        ag._RATE_BUCKETS.clear()
        server = ThreadingHTTPServer(("127.0.0.1", 0), ag._criar_handler(require_auth=False, host="127.0.0.1"))
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
            # 1) Oversized Content-Length -> 413
            conn.request(
                "POST",
                "/chat",
                body=b"",
                headers={"Content-Type": "application/json", "Content-Length": str(ag.MAX_BODY_BYTES + 1)},
            )
            r_big = conn.getresponse()
            r_big.read()
            self.assertEqual(r_big.status, 413)

            # 2) Non-PDF upload to /extract-pdf -> 400
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
            conn.request(
                "POST",
                "/extract-pdf",
                body=b"NOT_A_PDF",
                headers={"Content-Type": "application/pdf"},
            )
            r_pdf = conn.getresponse()
            r_pdf.read()
            self.assertEqual(r_pdf.status, 400)

            # 3) Rate limit -> 429
            ag._RATE_BUCKETS.clear()
            with patch.dict(os.environ, {"BRIDGE_RATE_LIMIT_MAX": "2", "BRIDGE_RATE_LIMIT_WINDOW_S": "60"}):
                for expected in (400, 400, 429):
                    conn.request("POST", "/chat", body=b"{}", headers={"Content-Type": "application/json"})
                    resp = conn.getresponse()
                    resp.read()
                    self.assertEqual(resp.status, expected)
        finally:
            ag._RATE_BUCKETS.clear()
            server.shutdown()
            server.server_close()

        # 4) Oversized and non-DER .pfx rejected
        oversized_b64 = base64.b64encode(b"\x30" + b"A" * dfe.MAX_PFX_BYTES).decode("ascii")
        with self.assertRaises(ValueError):
            dfe.salvar_certificado_local(oversized_b64, "grande.pfx")
        invalid_der_b64 = base64.b64encode(b"NAO_DER").decode("ascii")
        with self.assertRaises(ValueError):
            dfe.salvar_certificado_local(invalid_der_b64, "invalido.pfx")


    def test_cofre_a1_criptografado_e_rbac_sefaz(self):
        from datetime import datetime, timedelta, timezone
        from cryptography import x509
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import rsa
        from cryptography.hazmat.primitives.serialization import pkcs12
        from cryptography.x509.oid import NameOID

        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        subject = issuer = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "TESTE A1")])
        now = datetime.now(timezone.utc)
        cert = (
            x509.CertificateBuilder()
            .subject_name(subject)
            .issuer_name(issuer)
            .public_key(key.public_key())
            .serial_number(x509.random_serial_number())
            .not_valid_before(now - timedelta(days=1))
            .not_valid_after(now + timedelta(days=30))
            .sign(key, hashes.SHA256())
        )
        pfx_pwd = "S3nhaForteA1!"
        pfx_bytes = pkcs12.serialize_key_and_certificates(
            b"teste-a1",
            key,
            cert,
            None,
            serialization.BestAvailableEncryption(pfx_pwd.encode("utf-8")),
        )

        with tempfile.TemporaryDirectory() as tmp:
            certs_dir = Path(tmp) / ".local-certs"
            vault_file = certs_dir / "a1-vault.enc"
            with (
                patch.object(dfe, "LOCAL_CERTS_DIR", certs_dir),
                patch.object(dfe, "A1_VAULT_FILE", vault_file),
                patch.dict(os.environ, {"A1_VAULT_KEY": "chave-mestra-teste-256bits"}),
            ):
                self.assertFalse(dfe.tem_cofre_a1())
                with self.assertRaises(ValueError):
                    dfe.salvar_cofre_a1(pfx_bytes, "senha-errada", "teste.pfx")

                res = dfe.salvar_cofre_a1(pfx_bytes, pfx_pwd, "teste.pfx")
                self.assertTrue(res["ok"])
                self.assertTrue(res["vault"])
                self.assertTrue(dfe.tem_cofre_a1())
                self.assertNotIn(pfx_pwd.encode("utf-8"), vault_file.read_bytes())

                loaded = dfe.carregar_cofre_a1()
                self.assertIsNotNone(loaded)
                self.assertEqual(loaded[0], pfx_bytes)
                self.assertEqual(loaded[1], pfx_pwd)

        # RBAC tests on HTTP handler
        server = ThreadingHTTPServer(("127.0.0.1", 0), ag._criar_handler(require_auth=True, host="0.0.0.0"))
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
            with (
                patch.object(ag, "_validar_jwt_supabase", return_value=(True, "", "u-vend")),
                patch.object(ag, "_obter_roles_supabase", return_value={"vendedor"}),
            ):
                conn.request(
                    "POST",
                    "/sefaz-dfe/salvar-certificado",
                    body=b"{}",
                    headers={"Content-Type": "application/json", "Authorization": "Bearer jwt"},
                )
                r1 = conn.getresponse()
                r1.read()
                self.assertEqual(r1.status, 403)

            with (
                patch.object(ag, "_validar_jwt_supabase", return_value=(True, "", "u-caixa")),
                patch.object(ag, "_obter_roles_supabase", return_value={"caixa"}),
            ):
                conn.request(
                    "POST",
                    "/sefaz-dfe/listar",
                    body=b"{}",
                    headers={"Content-Type": "application/json", "Authorization": "Bearer jwt"},
                )
                r2 = conn.getresponse()
                r2.read()
                self.assertEqual(r2.status, 403)

            with (
                patch.object(ag, "_validar_jwt_supabase", return_value=(True, "", "u-est")),
                patch.object(ag, "_obter_roles_supabase", return_value={"estoque"}),
                patch.object(dfe, "listar_notas_dfe", return_value={"ok": True, "notas": []}) as mock_list,
            ):
                conn.request(
                    "POST",
                    "/sefaz-dfe/listar",
                    body=json.dumps({"_is_admin": True}).encode("utf-8"),
                    headers={"Content-Type": "application/json", "Authorization": "Bearer jwt"},
                )
                r3 = conn.getresponse()
                r3.read()
                self.assertEqual(r3.status, 200)
                # Garante que _is_admin enviado pelo cliente foi sobrescrito para False
                self.assertFalse(mock_list.call_args[0][0]["_is_admin"])
        finally:
            server.shutdown()
            server.server_close()


class TestSefazEmissaoMS(unittest.TestCase):
    def _gerar_creds_teste(self) -> dict:
        from datetime import datetime, timedelta, timezone
        from cryptography import x509
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import rsa
        from cryptography.x509.oid import NameOID

        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        subject = issuer = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "PULO DO GATO TESTE")])
        now = datetime.now(timezone.utc)
        cert = (
            x509.CertificateBuilder()
            .subject_name(subject)
            .issuer_name(issuer)
            .public_key(key.public_key())
            .serial_number(x509.random_serial_number())
            .not_valid_before(now - timedelta(days=1))
            .not_valid_after(now + timedelta(days=365))
            .sign(key, hashes.SHA256())
        )
        return {
            "private_key": key,
            "cert_chain_pem": cert.public_bytes(serialization.Encoding.PEM),
            "key_pem": key.private_bytes(
                serialization.Encoding.PEM,
                serialization.PrivateFormat.PKCS8,
                serialization.NoEncryption(),
            ),
            "cert_der_b64": base64.b64encode(cert.public_bytes(serialization.Encoding.DER)).decode("ascii"),
            "_cert": cert,
        }

    def _payload_nfce_base(self) -> dict:
        return {
            "modelo": "65",
            "tipo": "nfce",
            "ambiente": "homologacao",
            "serie": "1",
            "numero": 9,
            "formaPagamento": "PIX",
            "freteValor": 0,
            "totalProdutos": 100.0,
            "totalVenda": 90.0,
            "cscId": "000001",
            "cscToken": "ffa0a4ef9c0175f8e08893a1b45c5ef39661",
            "emitente": {
                "cnpj": "64514013000161",
                "razaoSocial": "G AUTOPECAS LTDA",
                "nomeFantasia": "G AUTOPECAS",
                "ie": "281234567",
                "endereco": "Rua Principal",
                "numero": "100",
                "bairro": "Centro",
                "cidade": "Campo Grande",
                "cmun": "5002704",
                "uf": "MS",
                "cep": "79000000",
                "regimeTributario": "1",
            },
            "destinatario": {"nome": "CONSUMIDOR FINAL"},
            "itens": [
                {
                    "codigo": "P1",
                    "descricao": "FILTRO DE OLEO",
                    "ncm": "84212300",
                    "cfop": "5102",
                    "unidade": "UN",
                    "quantidade": 1,
                    "valorUnitario": 100.0,
                    "valorTotal": 100.0,
                }
            ],
        }

    def test_build_nfe_assinada_nfce_ordem_tags_homologacao_e_desconto(self):
        import hashlib
        import xml.etree.ElementTree as ET
        import sefaz_emissao as emi
        from cryptography.hazmat.primitives import hashes
        from cryptography.hazmat.primitives.asymmetric import padding

        creds = self._gerar_creds_teste()
        payload = self._payload_nfce_base()
        payload["emitente"]["razaoSocial"] = "G AUTOPECAS & ACESSORIOS'S LTDA"
        doc = emi.build_nfe_assinada(
            payload,
            config_map={},
            private_key=creds["private_key"],
            cert_der_b64=creds["cert_der_b64"],
            c_nf="12345678",
        )
        xml = doc["nfe_xml"]
        self.assertIn(emi.HOMOLOG_XPROD_NFCE, xml)
        self.assertTrue(doc["qr_code_url"].startswith("http://www.dfe.ms.gov.br/nfce/qrcode?p="))
        self.assertIn("<vDesc>10.00</vDesc>", xml)
        self.assertIn("<vNF>90.00</vNF>", xml)
        self.assertIn("<tPag>17</tPag>", xml)
        self.assertIn("<card><tpIntegra>2</tpIntegra></card>", xml)
        self.assertIn("<infRespTec>", xml)
        self.assertIn("<CNPJ>64514013000161</CNPJ>", xml)
        self.assertIn("<xContato>", xml)
        self.assertIn("<email>", xml)
        self.assertIn("<fone>", xml)
        self.assertLess(xml.index("</infAdic>"), xml.index("<infRespTec>"))
        self.assertLess(xml.index("</infRespTec>"), xml.index("</infNFe>"))

        # Ordem estrita XSD 4.00: infNFe -> infNFeSupl -> Signature
        pos_inf = xml.index("</infNFe>")
        pos_supl = xml.index("<infNFeSupl>")
        pos_sig = xml.index("<Signature ")
        self.assertLess(pos_inf, pos_supl)
        self.assertLess(pos_supl, pos_sig)

        # Valida C14N estrito e DigestValue exato de <infNFe> (evita Rejeição 297)
        inf_start = xml.index("<infNFe ")
        inf_end = pos_inf + len("</infNFe>")
        inf_nfe = xml[inf_start:inf_end]
        inf_nfe_c14n = ET.canonicalize(inf_nfe)
        self.assertEqual(inf_nfe, inf_nfe_c14n)
        dv_start = xml.index("<DigestValue>") + len("<DigestValue>")
        dv_end = xml.index("</DigestValue>")
        dv_xml = xml[dv_start:dv_end]
        dv_esperado = base64.b64encode(hashlib.sha1(inf_nfe_c14n.encode("utf-8")).digest()).decode("ascii")
        self.assertEqual(dv_xml, dv_esperado)

        # Verifica assinatura RSA-SHA1 sobre <SignedInfo> canonicalizado
        si_start = xml.index("<SignedInfo ")
        si_end = xml.index("</SignedInfo>") + len("</SignedInfo>")
        signed_info = xml[si_start:si_end]
        self.assertEqual(signed_info, ET.canonicalize(signed_info))
        sv_start = xml.index("<SignatureValue>") + len("<SignatureValue>")
        sv_end = xml.index("</SignatureValue>")
        sig_bytes = base64.b64decode(xml[sv_start:sv_end])
        creds["_cert"].public_key().verify(sig_bytes, signed_info.encode("utf-8"), padding.PKCS1v15(), hashes.SHA1())

    def test_emitir_nfe_sefaz_autorizacao_e_rejeicao_real(self):
        import sefaz_emissao as emi

        creds = self._gerar_creds_teste()
        soap_ok = (
            '<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body>'
            '<retEnviNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">'
            "<cStat>104</cStat><xMotivo>Lote processado</xMotivo>"
            '<protNFe versao="4.00"><infProt><tpAmb>2</tpAmb><verAplic>MS4</verAplic>'
            "<chNFe>50261264514013000161650010000000091123456780</chNFe>"
            "<dhRecbto>2026-12-28T15:00:00-04:00</dhRecbto><nProt>150260000012345</nProt>"
            "<cStat>100</cStat><xMotivo>Autorizado o uso da NFC-e</xMotivo></infProt></protNFe>"
            "</retEnviNFe></soap:Body></soap:Envelope>"
        )
        soap_rej = (
            '<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body>'
            '<retEnviNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">'
            "<cStat>104</cStat><xMotivo>Lote processado</xMotivo>"
            '<protNFe versao="4.00"><infProt><cStat>539</cStat>'
            "<xMotivo>Rejeicao: Duplicidade de NF-e com diferenca na Chave de Acesso</xMotivo>"
            "</infProt></protNFe></retEnviNFe></soap:Body></soap:Envelope>"
        )

        with (
            patch.object(dfe, "_carregar_config_supabase", return_value=("", {}, {})),
            patch.object(dfe, "carregar_certificado_a1", return_value=creds),
            patch.object(dfe, "post_soap_http11", return_value=soap_ok),
        ):
            res_ok = emi.emitir_nfe_sefaz(self._payload_nfce_base())
        self.assertTrue(res_ok["ok"])
        self.assertTrue(res_ok["autorizada"])
        self.assertEqual(res_ok["cStat"], "100")
        self.assertEqual(res_ok["protocolo"], "150260000012345")
        self.assertIn("<nfeProc ", res_ok["xmlProc"])

        with (
            patch.object(dfe, "_carregar_config_supabase", return_value=("", {}, {})),
            patch.object(dfe, "carregar_certificado_a1", return_value=creds),
            patch.object(dfe, "post_soap_http11", return_value=soap_rej),
        ):
            res_rej = emi.emitir_nfe_sefaz(self._payload_nfce_base())
        self.assertFalse(res_rej["ok"])
        self.assertFalse(res_rej["autorizada"])
        self.assertEqual(res_rej["cStat"], "539")
        self.assertEqual(res_rej["xmlProc"], "")

    def test_cancelar_e_status_sefaz_ms(self):
        import sefaz_emissao as emi

        creds = self._gerar_creds_teste()
        soap_status = (
            '<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body>'
            '<retConsStatServ xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">'
            "<cStat>107</cStat><xMotivo>Servico em Operacao</xMotivo><tMed>1</tMed>"
            "</retConsStatServ></soap:Body></soap:Envelope>"
        )
        soap_canc = (
            '<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body>'
            '<retEnvEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00">'
            '<retEvento versao="1.00"><infEvento><cStat>135</cStat>'
            "<xMotivo>Evento registrado e vinculado a NF-e</xMotivo>"
            "<nProt>150260000099999</nProt></infEvento></retEvento>"
            "</retEnvEvento></soap:Body></soap:Envelope>"
        )

        with (
            patch.object(dfe, "_carregar_config_supabase", return_value=("", {}, {})),
            patch.object(dfe, "carregar_certificado_a1", return_value=creds),
            patch.object(dfe, "post_soap_http11", return_value=soap_status),
        ):
            st = emi.status_servico_sefaz({"modelo": "65", "ambiente": "homologacao"})
        self.assertTrue(st["ok"])
        self.assertEqual(st["cStat"], "107")

        with (
            patch.object(dfe, "_carregar_config_supabase", return_value=("", {}, {})),
            patch.object(dfe, "carregar_certificado_a1", return_value=creds),
            patch.object(dfe, "post_soap_http11", return_value=soap_canc),
        ):
            canc = emi.cancelar_nfe_sefaz(
                {
                    "chaveAcesso": "50261264514013000161650010000000091123456780",
                    "protocoloAutorizacao": "150260000012345",
                    "justificativa": "Cancelamento de teste em homologacao SEFAZ MS.",
                    "cnpjEmitente": "64514013000161",
                    "modelo": "65",
                    "ambiente": "homologacao",
                }
            )
        self.assertTrue(canc["ok"])
        self.assertEqual(canc["cStat"], "135")
        self.assertEqual(canc["protocoloCancelamento"], "150260000099999")

    def test_build_nfe_mod55_cmun_por_cep_sem_inf_supl(self):
        import xml.etree.ElementTree as ET
        import sefaz_emissao as emi

        creds = self._gerar_creds_teste()
        payload = self._payload_nfce_base()
        payload["modelo"] = "55"
        payload["tipo"] = "nfe"
        payload["destinatario"] = {
            "nome": "OFICINA CLIENTE TESTE",
            "cpfCnpj": "64514013000161",
            "ie": "281234567",
            "endereco": "Av Marcelino Pires",
            "bairro": "Centro",
            "cidade": "Dourados",
            "uf": "MS",
            "cep": "79801001",
        }

        with patch.object(emi, "_resolver_cmun_por_cep", return_value=("5003702", "MS")) as mock_cep:
            doc = emi.build_nfe_assinada(
                payload,
                config_map={},
                private_key=creds["private_key"],
                cert_der_b64=creds["cert_der_b64"],
                c_nf="87654321",
            )
        mock_cep.assert_called_once_with("79801001")
        xml = doc["nfe_xml"]
        self.assertNotIn("<infNFeSupl>", xml)
        self.assertIn("<enderDest>", xml)
        self.assertIn("<cMun>5003702</cMun>", xml)
        self.assertIn("<infRespTec>", xml)
        inf_start = xml.index("<infNFe ")
        inf_end = xml.index("</infNFe>") + len("</infNFe>")
        self.assertEqual(xml[inf_start:inf_end], ET.canonicalize(xml[inf_start:inf_end]))

    def test_extrair_citacoes_gemini_objetos_e_dicts(self):
        class _FakeObj:
            def __init__(self, **kwargs):
                self.__dict__.update(kwargs)

        inter = _FakeObj(
            steps=[
                _FakeObj(
                    type="model_output",
                    content=[
                        _FakeObj(
                            type="text",
                            text="PSL55 equivale a W712/75",
                            annotations=[
                                _FakeObj(type="url_citation", url="https://tecfil.com.br/psl55", title="Tecfil"),
                                _FakeObj(type="url_citation", url="https://tecfil.com.br/psl55", title="Duplicado"),
                                _FakeObj(type="url_citation", url="javascript:alert(1)", title="Invalido"),
                            ],
                        )
                    ],
                ),
                {
                    "type": "model_output",
                    "content": [
                        {
                            "type": "text",
                            "text": "Catálogo Mann",
                            "annotations": [
                                {"type": "url_citation", "url": "https://catalog.mann-filter.com/W712-75", "title": "Mann"},
                            ],
                        }
                    ],
                },
            ]
        )
        fontes = ag._extrair_citacoes_gemini(inter)
        self.assertEqual(len(fontes), 2)
        self.assertEqual(fontes[0]["url"], "https://tecfil.com.br/psl55")
        self.assertEqual(fontes[1]["url"], "https://catalog.mann-filter.com/W712-75")

    def test_extrair_json_pesquisa_peca_markdown_e_normalizacao(self):
        raw = """```json
        {
          "nome": "Filtro de Oleo do Motor",
          "marca": "TECFIL",
          "categoria": "filtros automotivos",
          "tipo_veiculo": "linha leve / carro",
          "aplicacao": "GM Onix / Prisma / Celta 1.0 1.4",
          "ncm": "8421.23-00",
          "codigos_equivalentes": ["TECFIL PSL55", "MANN W712/75", "FRAM PH5949", "tecfil psl55"],
          "codigos_limpos": ["psl55"],
          "dica_venda": "Conferir se o motor e 1.0 Turbo (usa outro filtro) ou aspirado.",
          "perguntas_confirmacao": ["Qual o ano e motor do veiculo?"]
        }
        ```"""
        dados = ag._extrair_json_pesquisa_peca(raw)
        self.assertEqual(dados["categoria"], "Filtros")
        self.assertEqual(dados["tipo_veiculo"], "Carro")
        self.assertEqual(dados["ncm"], "84212300")
        self.assertEqual(len(dados["codigos_equivalentes"]), 3)
        self.assertIn("PSL55", dados["codigos_limpos"])
        self.assertIn("W712/75", dados["codigos_limpos"])
        self.assertIn("PH5949", dados["codigos_limpos"])
        self.assertEqual(len(dados["perguntas_confirmacao"]), 1)

    def test_pesquisar_peca_web_gemini_google_search_e_fallback_nvidia(self):
        json_ok = json.dumps({
            "nome": "Filtro de Oleo",
            "marca": "TECFIL",
            "categoria": "Filtros",
            "tipo_veiculo": "Carro",
            "aplicacao": "GM Celta / Corsa 1.0 1.4",
            "ncm": "84212300",
            "codigos_equivalentes": ["TECFIL PSL55", "MANN W712/75"],
            "codigos_limpos": ["PSL55", "W712/75"],
            "dica_venda": "Sugerir anel de bujao do carter.",
            "perguntas_confirmacao": [],
        })
        fontes_mock = [{"titulo": "Tecfil", "url": "https://tecfil.com.br", "resumo": "Google Search"}]
        with patch.object(ag, "chamar_gemini", return_value=(json_ok, fontes_mock)) as mock_gem:
            res = ag.pesquisar_peca_web(
                {"codigo": "PSL55", "modo_busca": "cadastro"},
                config_override={"gemini_api_key": "gem-test"},
            )
        self.assertTrue(res["ok"])
        self.assertTrue(res["google_search_utilizado"])
        self.assertEqual(res["provedor"], "gemini")
        self.assertEqual(res["dados"]["ncm"], "84212300")
        self.assertEqual(len(res["fontes_web"]), 1)
        self.assertTrue(mock_gem.call_args.kwargs.get("usar_google_search"))

        with (
            patch.object(ag, "chamar_gemini", side_effect=RuntimeError("quota")),
            patch.object(ag, "buscar_internet_duckduckgo", return_value={"ok": True, "itens": fontes_mock}),
            patch.object(ag, "chamar_nvidia_nim", return_value=json_ok) as mock_nv,
        ):
            res_fb = ag.pesquisar_peca_web(
                {"codigo": "PSL55", "modo_busca": "venda"},
                config_override={"gemini_api_key": "gem-test", "nvidia_api_key": "nv-test"},
            )
        self.assertTrue(res_fb["ok"])
        self.assertEqual(res_fb["provedor"], "nvidia")
        self.assertFalse(res_fb["google_search_utilizado"])
        mock_nv.assert_called_once()

    def test_http_rota_pesquisar_peca_e_health(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), ag._criar_handler(require_auth=False, host="127.0.0.1"))
        port = server.server_address[1]
        t = threading.Thread(target=server.serve_forever, daemon=True)
        t.start()
        try:
            conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
            conn.request("GET", "/health")
            health_resp = conn.getresponse()
            health_data = json.loads(health_resp.read().decode("utf-8"))
            self.assertEqual(health_resp.status, 200)
            self.assertTrue(health_data.get("google_search_enabled"))
            conn.close()

            fake_res = {
                "ok": True,
                "provedor": "gemini",
                "modelo": "gemini-helium",
                "google_search_utilizado": True,
                "dados": {"nome": "Filtro", "codigos_equivalentes": ["TECFIL PSL55"], "codigos_limpos": ["PSL55"]},
                "fontes_web": [],
            }
            with patch.object(ag, "pesquisar_peca_web", return_value=fake_res) as mock_pesq:
                conn2 = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
                conn2.request(
                    "POST",
                    "/pesquisar-peca",
                    body=json.dumps({"codigo": "PSL55", "modo_busca": "cadastro"}).encode("utf-8"),
                    headers={"Content-Type": "application/json"},
                )
                r2 = conn2.getresponse()
                d2 = json.loads(r2.read().decode("utf-8"))
                self.assertEqual(r2.status, 200)
                self.assertTrue(d2["ok"])
                self.assertTrue(d2["google_search_utilizado"])
                mock_pesq.assert_called_once()
                conn2.close()
        finally:
            server.shutdown()
            server.server_close()

    def test_build_nfe_forma_pagamento_link_gera_tpag_99_xpag(self):
        import sefaz_emissao as emi

        creds = self._gerar_creds_teste()
        payload = self._payload_nfce_base()
        payload["formaPagamento"] = "Link de Pagamento"
        doc = emi.build_nfe_assinada(
            payload,
            config_map={},
            private_key=creds["private_key"],
            cert_der_b64=creds["cert_der_b64"],
            c_nf="22334455",
        )
        xml = doc["nfe_xml"]
        self.assertIn("<tPag>99</tPag><xPag>Link de Pagamento</xPag>", xml)
        self.assertEqual(emi._mapear_forma_pagamento("Pix", False), "17")
        self.assertEqual(emi._mapear_forma_pagamento("Cartão de Débito", False), "04")
        self.assertEqual(emi._mapear_forma_pagamento("Boleto", False), "15")
        self.assertEqual(emi._mapear_forma_pagamento("Dinheiro", False), "01")

    def test_build_nfe_mod55_transportadora_e_volumes(self):
        import sefaz_emissao as emi

        creds = self._gerar_creds_teste()
        payload = self._payload_nfce_base()
        payload["modelo"] = "55"
        payload["tipo"] = "nfe"
        payload["freteModalidade"] = 0
        payload["freteTransportadora"] = "EXPRESSO MS"
        payload["freteVolumes"] = 3
        payload["freteEspecie"] = "CAIXA"
        payload["fretePesoLiquido"] = 4.2
        payload["fretePesoBruto"] = 4.5
        payload["destinatario"] = {
            "nome": "OFICINA CLIENTE TESTE",
            "cpfCnpj": "64514013000161",
            "endereco": "Av Marcelino Pires",
            "bairro": "Centro",
            "cidade": "Dourados",
            "uf": "MS",
            "cep": "79801001",
        }
        with patch.object(emi, "_resolver_cmun_por_cep", return_value=("5003702", "MS")):
            doc = emi.build_nfe_assinada(
                payload,
                config_map={},
                private_key=creds["private_key"],
                cert_der_b64=creds["cert_der_b64"],
                c_nf="33445566",
            )
        xml = doc["nfe_xml"]
        self.assertIn(
            "<transp><modFrete>0</modFrete><transporta><xNome>EXPRESSO MS</xNome></transporta>"
            "<vol><qVol>3</qVol><esp>CAIXA</esp><pesoL>4.200</pesoL><pesoB>4.500</pesoB></vol></transp>",
            xml,
        )

        # NFC-e (mod 65) deve manter sempre modFrete=9 sem transporta/vol
        payload_nfce = self._payload_nfce_base()
        payload_nfce["freteModalidade"] = 0
        payload_nfce["freteTransportadora"] = "EXPRESSO MS"
        payload_nfce["freteVolumes"] = 2
        doc_nfce = emi.build_nfe_assinada(
            payload_nfce,
            config_map={},
            private_key=creds["private_key"],
            cert_der_b64=creds["cert_der_b64"],
            c_nf="77889900",
        )
        self.assertIn("<transp><modFrete>9</modFrete></transp>", doc_nfce["nfe_xml"])


if __name__ == "__main__":
    unittest.main()

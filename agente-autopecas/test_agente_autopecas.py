import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

import agente_autopecas as ag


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
        self.assertIn("EQUIPAMENTOS AGRÍCOLAS", kwargs["system_instruction"])
        self.assertEqual(out, "Filtro hidráulico John Deere AT308569.")


if __name__ == "__main__":
    unittest.main()

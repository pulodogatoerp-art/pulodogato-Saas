# Agente Sênior de Autopeças — PULO DO GATO

Agente técnico leve em Python especializado em **Carros (Linha Leve)**, **Motos**, **Caminhões (Linha Pesada & Diesel)** e **Equipamentos Agrícolas**, com:

- **NVIDIA NIM Free API** por padrão (`meta/llama-3.3-70b-instruct`), com suporte opcional ao **Gemini** (`google-genai`, `gemini-4-hydrogen`);
- **Busca na Internet** (DuckDuckGo) para cruzar referências OEM/aftermarket na hora;
- **Consulta ao Estoque PULO DO GATO** (Supabase) e **Extração de Catálogos PDF** (`pypdf`);
- **Modo Ponte Local HTTP (`--serve`)** para alimentar diretamente a aba **Especialista IA** dentro do SaaS;
- **Webhook opcional para n8n** caso queira acionar fluxos externos.

## Instalação Rápida

```powershell
cd pe-a-f-cil-pro-main\agente-autopecas
python -m pip install -r requirements.txt
copy .env.example .env
```

Edite o `.env` e cole sua `NVIDIA_API_KEY` gratuita (gerada em `https://build.nvidia.com/`) — ou configure diretamente pela tela **Especialista IA -> Configurar IA** dentro do SaaS.

## Formas de Uso

1. **Conectar ao SaaS PULO DO GATO (ponte local + extrator de PDF + busca web):**
   ```powershell
   python agente_autopecas.py --serve --port 8765
   ```
2. **Chat interativo no terminal:**
   ```powershell
   python agente_autopecas.py
   ```
   Comandos internos: `/estoque <termo>`, `/web <termo>`, `/baixo`, `/reset`, `/sair`.
3. **Pergunta direta:**
   ```powershell
   python agente_autopecas.py "Qual filtro de óleo e hidráulico do trator John Deere 6110J?"
   ```
4. **Consulta rápida de estoque ou web (sem gastar API de LLM):**
   ```powershell
   python agente_autopecas.py --estoque "filtro"
   python agente_autopecas.py --codigo "PSL55"
   python agente_autopecas.py --web "PSL55 equivalente Mahle Mann"
   ```

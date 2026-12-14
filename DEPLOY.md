# Guia de Deploy em Produção — PULO DO GATO ERP

Arquitetura recomendada (**100% gratuita para começar, pronta para escalar**):
- **Frontend SPA:** Vercel (build Vite com code-splitting, headers de segurança e fallback SPA configurados em `vercel.json`)
- **Banco, Auth, Storage & Edge Functions:** Supabase

---

## 1. Preparar o Supabase

1. No **SQL Editor** do projeto Supabase:
   - Se o banco ainda não foi criado, execute o arquivo completo [`supabase/schema-completo.sql`](supabase/schema-completo.sql).
   - Se o banco **já existe** e foi criado com versão anterior do schema, execute para bloquear acesso anônimo às tabelas:
     ```sql
     REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
     REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
     ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
     ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;
     ```
2. Em **Authentication → URL Configuration**:
   - **Site URL:** `https://seu-app.vercel.app`
   - **Redirect URLs:** `https://seu-app.vercel.app/**` e `http://localhost:8080/**` (para testes locais).
3. **Edge Functions** (`supabase/functions/`):
   ```bash
   supabase functions deploy
   ```
4. **Secrets das Edge Functions** (Supabase Dashboard → Project Settings → Edge Functions → Secrets, conforme os recursos que for usar):
   - `A1_STORAGE_ENCRYPTION_KEY` — chave forte (32+ chars) usada em `certificado-a1` e `sefaz-dfe`
   - `MERCADOPAGO_ACCESS_TOKEN` — token de produção do Mercado Pago (se usar checkout/Pix MP)
   - `NVIDIA_API_KEY` — chave da IA para `especialista-autopecas` (também pode ser configurada em Configurações → Especialista IA)

---

## 2. Publicar o Frontend na Vercel

1. Conecte o repositório GitHub (`pulodogatoerp-art/pulodogato-Saas`, branch `main`) na **Vercel**.
2. Confirme as configurações (já detectadas por `vercel.json`):
   - **Framework Preset:** `Vite`
   - **Install Command:** `npm ci`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Cadastre em **Environment Variables** (Production & Preview):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - *(Opcional)* `VITE_SEFAZ_BRIDGE_URL` — só preencha se publicar a ponte Python (`agente-autopecas/`) em URL `https://` (ex.: Cloudflare Tunnel). Em HTTPS sem essa variável, o ERP vai direto pela Edge Function `sefaz-dfe` sem erro de Mixed Content.

---

## 3. Smoke Test Pós-Deploy

Após o primeiro deploy na Vercel:
1. Acessar `https://seu-app.vercel.app` e confirmar carregamento sem erros no console e redirecionamento para `/login`.
2. Fazer login como `Admin` e testar navegação direta em `/importar-nfe`, `/historico-nfe` e recarregamento de página (valida `rewrites` SPA do `vercel.json`).
3. Testar cadastro de peça com nova categoria (`Produtos`), orçamento com desconto individual em uma peça + busca de CEP e finalização escolhendo **NFC-e** ou **NF-e**.
4. Testar impressão **DANFE A4**, **Etiqueta Caixa (ML 100×150mm)** e **Cupom 80mm** (verificando que apenas o documento sai na impressão).
5. Em **Histórico NF-e**, verificar notas emitidas/devolvidas/cupons e testar download/consulta SEFAZ.

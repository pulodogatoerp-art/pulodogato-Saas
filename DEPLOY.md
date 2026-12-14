# Guia de Deploy Free & Escalável — PULO DO GATO SaaS

Arquitetura recomendada para rodar **sem mensalidade (R$ 0/mês), com uso comercial liberado e pronta para escalar**:

- **Frontend SPA:** **Cloudflare Pages** (Free — uso comercial liberado, banda ilimitada, SSL e DDoS inclusos; `public/_redirects` e `public/_headers` já configurados)
- **Banco, Auth, Storage & Edge Functions:** **Supabase** (Free — Postgres 500 MB, Auth, Storage 1 GB e Edge Functions)
- *(Alternativa secundária para homologação/testes sem fins comerciais: Vercel Hobby via `vercel.json`)*

---

## 1. Subir o Frontend na Cloudflare Pages (Principal — Grátis + Comercial)

1. Acesse **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
2. Selecione o repositório **`pulodogatoerp-art/pulodogato-Saas`** e a branch **`main`**.
3. Preencha o build:
   - **Framework preset:** `Vite` (ou `None`)
   - **Build command:** `npm ci && npm run build`
   - **Build output directory:** `dist`
4. Em **Settings → Environment Variables** (Production & Preview), adicione:
   - `NODE_VERSION` = `20`
   - `VITE_SUPABASE_URL` = URL do seu projeto Supabase
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = Publishable/Anon Key pública do Supabase
   - *(Opcional)* `VITE_SEFAZ_BRIDGE_URL` = URL HTTPS do túnel da ponte Python SEFAZ (só preencha se publicar a ponte Python via túnel/servidor; sem ela em HTTPS, o ERP usa automaticamente a Edge Function `sefaz-dfe`).
5. Clique em **Save and Deploy**. Seu app ficará no ar em `https://seu-projeto.pages.dev` (e você pode apontar seu domínio `.com.br` depois sem custo extra).

---

## 2. Configurar o Supabase (Banco, Auth & Edge Functions)

1. No **SQL Editor** do Supabase:
   - **Banco novo:** execute todo o arquivo [`supabase/schema-completo.sql`](supabase/schema-completo.sql).
   - **Banco já existente:** execute para remover leitura pública de `anon` nas tabelas:
     ```sql
     REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
     REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
     ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
     ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;
     ```
2. Em **Authentication → URL Configuration**:
   - **Site URL:** `https://seu-projeto.pages.dev` (ou seu domínio customizado)
   - **Redirect URLs:**
     - `https://seu-projeto.pages.dev/**`
     - `https://*.pages.dev/**` *(permite previews de deploy)*
     - `http://localhost:8080/**`
3. Publique todas as **Edge Functions** (`supabase/functions/`):
   ```bash
   supabase functions deploy
   ```
4. Cadastre os **Secrets** das Edge Functions (Supabase Dashboard → Project Settings → Edge Functions → Secrets, conforme os módulos ativados):
   - `A1_STORAGE_ENCRYPTION_KEY` — chave forte (32+ caracteres) usada por `certificado-a1` e `sefaz-dfe`
   - `MERCADOPAGO_ACCESS_TOKEN` — token de produção do Mercado Pago (checkout/Pix MP)
   - `NVIDIA_API_KEY` — chave do Especialista IA (ou configure dentro do ERP em Configurações)

---

## 3. Ponte Python SEFAZ mTLS grátis (`agente-autopecas/`)

Se quiser usar a ponte HTTP/1.1 mTLS Python também a partir da versão na nuvem (`https://`):

- **Opção A — Grátis no computador da loja com Cloudflare Tunnel:**
  1. Rode a ponte local na porta `8765`:
     `python agente-autopecas/agente_autopecas.py --serve --port 8765`
  2. Exponha em HTTPS seguro com o Cloudflare Tunnel (`cloudflared`):
     `cloudflared tunnel --url http://127.0.0.1:8765`
  3. Cole a URL `https://....trycloudflare.com` (ou subdomínio fixo do seu Tunnel) em `VITE_SEFAZ_BRIDGE_URL` na Cloudflare Pages ou direto nas configurações locais do navegador (`pulodogato_especialista_bridge_url`).
- **Opção B — Grátis 24/7 na nuvem:** hospedar `agente-autopecas/` em VM **Oracle Cloud Always Free** (com HTTPS via Caddy/Cloudflare Tunnel) ou **Render Free**.

---

## 4. Como Escalar para Várias Lojas (Fase Multi-Tenant SaaS)

Quando o SaaS ganhar corpo e você quiser cadastrar **várias autopeças pagantes** no mesmo sistema:
1. O script pronto está em [`supabase/multitenant-saas.sql`](supabase/multitenant-saas.sql) (não é executado automaticamente nas migrações para manter a operação atual de loja única intacta).
2. Ele cria `public.empresas`, `public.current_empresa_id()`, adiciona `empresa_id` em todas as tabelas operacionais, cria constraint única `(empresa_id, chave)` em `configuracoes` e isola leitura/escrita por empresa via RLS.
3. No frontend, basta passar `onConflict: 'empresa_id,chave'` nos `upsert` de `configuracoes` e associar novos cadastros ao `empresa_id` escolhido.

---

## 5. Alternativa Secundária: Vercel Hobby (apenas testes/homologação)

Caso queira usar **Vercel** para staging (lembrando que o plano Hobby não autoriza uso comercial):
- `vercel.json` já define `installCommand: "npm ci"`, `buildCommand: "npm run build"`, `outputDirectory: "dist"`, fallback SPA e headers de segurança.
- Cadastre `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` na Vercel e faça o deploy da branch `main`.

---

## 6. Smoke Test Pós-Deploy

1. Abrir `https://seu-projeto.pages.dev` e conferir carregamento limpo e redirecionamento para `/login`.
2. Entrar como Admin, abrir `/importar-nfe`, `/historico-nfe` e pressionar `F5` (valida `_redirects` SPA do Cloudflare Pages).
3. Testar cadastro de peça + nova categoria, busca automática de CEP, orçamento com desconto por peça e finalização com **NFC-e** ou **NF-e**.
4. Testar impressão **DANFE A4**, **Etiqueta Caixa (ML 100×150mm)** e **Cupom 80mm** verificando que apenas o documento sai na impressão.

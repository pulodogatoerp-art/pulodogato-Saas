# Playbook de Segurança, Arquitetura e Deploy (Base para Próximos Projetos)

Este documento consolida todas as lições e proteções aplicadas em produção no **PULO DO GATO ERP** para que os próximos sistemas (incluindo o futuro SaaS multi-tenant) já nasçam seguros, baratos e escaláveis.

## Stack de Referência (Custo R$ 0/mês para começar)

| Camada | Serviço | Configuração-chave |
|---|---|---|
| Frontend SPA | **Cloudflare Workers Static Assets** (`cf` CLI + `cloudflare.config.ts`) | `notFoundHandling: "single-page-application"`, sem `public/_redirects`, headers em `public/_headers` |
| Banco / Auth / Storage / Functions | **Supabase** (`sa-east-1`, Postgres 17) | 100% RLS, zero grants `anon`, RPCs ACID, Edge Functions com CORS restrito |
| Serviços 24/7 / mTLS / Python | **Oracle Cloud Always Free** (Ubuntu 24.04 x86, São Paulo) | Docker não-root (`appuser`), swap 2 GB, Caddy HTTPS automático, cron de backup |

## Tudo que Foi Implementado neste Projeto

1. **Bloqueio de cadastro externo (uso comercial interno)**
   - UI `Login.tsx` sem aba de auto-cadastro (`Login.test.tsx`).
   - Gateway Supabase Auth com *Allow new users to sign up = OFF* (`POST /auth/v1/signup` → `422`).
   - Trigger `public.handle_new_user()` recusando inserções não autorizadas e evitando papel `'vendedor'` duplicado.
2. **Logout automático após 60 minutos de inatividade**
   - Hook `src/hooks/useInactivityLogout.ts` sincronizado entre abas (`localStorage`), com rechecagem ao focar/reabrir aba (`visibilitychange`/`focus`) e aviso visual no login.
3. **Hardening completo do banco e Edge Functions**
   - RLS em todas as tabelas, `REVOKE ALL` de `anon`, `private.has_role()` com `SET search_path = ''`, políticas InitPlan `(SELECT ...)` e 18 índices de FK.
   - `certificados-a1` privado com policy exclusiva para `admin`.
   - Helper `supabase/functions/_shared/cors.ts` com allowlist explícita + `Vary: Origin`.
   - Erros `500` sanitizados no gateway de pagamento e na ponte Python.
4. **Cabeçalhos de segurança e XSS**
   - `public/_headers` e Caddyfile na Oracle com `Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` e remoção de `Server`.
   - Remoção de `document.write` e `<script>` inline em impressões (`Dashboard.tsx` e `Orcamentos.tsx` usando DOM API).
   - `AdminRoute` no `App.tsx` protegendo `/usuarios` e `/integracao-api`.
5. **Proteção da ponte Oracle (HTTP/1.1 mTLS)**
   - JWT Supabase obrigatório (`401` sem token) + RBAC real (`admin` escreve no cofre; `admin`/`estoque`/`vendedor` consultam SEFAZ; `caixa` → `403`).
   - Rate limit em janela deslizante (`429` + `Retry-After`), limite de payload/PDF/PFX (`413`), validação de magic bytes (`%PDF-`, DER `0x30`) e logs estruturados JSON em `stderr`.
   - **Swap persistente de 2 GB** (`vm.swappiness=10`) garantindo estabilidade em VM de 1 GB RAM.
6. **Backup diário criptografado do Postgres**
   - Scripts em `scripts/` rodando via cron privado na VM Oracle (`06:00 UTC` / `02:00` Campo Grande / `03:00` Brasília): `postgres:17-alpine pg_dump` (via **Session Pooler IPv4**) + `gzip -9` + **AES-256-CBC (PBKDF2 200k)** + `.sha256` + retenção de 14 dias.
   - Script `restore-supabase.sh` com modo seguro `--decrypt-only`.
7. **Transações atômicas no Postgres (`RPC`)**
   - `public.finalizar_orcamento_venda` + `public.decrement_stock` (baixa **FIFO** de `lotes`, `FOR UPDATE` em ordem determinística, `pg_advisory_xact_lock` para `VDA-XXXX`), eliminando risco de venda duplicada ou divergência de estoque.
8. **Cofre server-side AES-256-GCM do Certificado A1**
   - `a1-vault.enc` (`0600`) cifrado com `A1_VAULT_KEY` na VM Oracle. Quando ativo, o navegador nunca baixa o `.pfx` nem lê a senha.
9. **Modularização limpa (`src/features/`)**
   - Início do padrão `src/features/<dominio>/` extraindo `orcamentosQueries.ts`, `CupomFiscal.tsx` e `GradeCustosModal.tsx` (com testes unitários), reduzindo `Orcamentos.tsx` em 459 linhas e `ImportarNFe.tsx` em 163 linhas.
10. **Skill global reutilizável criada**
    - Este fluxo virou a skill global **`saas-producao-segura`** em `~/.gemini/config/skills/saas-producao-segura/` (com `SKILL.md` + `CHECKLIST-APPSEC.md` de 27 itens) para já nascer aplicado nos próximos projetos.

## Checklist Rápido para o Futuro SaaS Multi-Tenant

- [ ] Definir `empresa_id` + RLS por tenant desde a **primeira migration**.
- [ ] Já criar `src/features/<dominio>/` no dia 1 (evitar arquivos > 600 linhas).
- [ ] Recalcular preços, descontos e frete 100% no servidor em qualquer checkout público.
- [ ] Isolar cofre de segredos/certificados A1 por `empresa_id`.
- [ ] Ativar backup diário criptografado + IP reservado + domínio próprio (ex.: `app.dominio.com.br` e `api.dominio.com.br`) desde o lançamento.
- [ ] Rodar o checklist AppSec completo de 27 itens antes do primeiro cliente pagante.

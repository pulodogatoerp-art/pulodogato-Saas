# Blueprint — SaaS Mobile-First de Emissão de Notas e Devolução para Oficinas

> Documento estratégico gerado a partir dos módulos fiscais e de segurança já validados em produção no **PULO DO GATO ERP** (`pulodogato-erp`), pronto para servir de base no novo SaaS do próximo ano.

---

## 1. Visão do Produto e Diferencial

- **Público-alvo:** oficinas mecânicas, auto elétricas, centros automotivos, funilarias e borracharias.
- **Dor real:** sistemas contábeis/ERPs tradicionais são lentos, cheios de telas, cheios de siglas (CFOP, CSOSN, CST, NCM, IPI) e horríveis de usar no celular.
- **Proposta:** o **emissor fiscal mais simples do Brasil para oficinas** — **mobile-first (PWA instalável no celular)**, guiado por perguntas em português claro, onde o mecânico/dono emite uma nota ou uma devolução em **menos de 60 segundos**.

---

## 2. Melhores Módulos para Reaproveitar do PULO DO GATO ERP

| Módulo / Arquivo no Repositório | O que resolve (já testado) | Adaptação para o SaaS |
|---|---|---|
| `src/services/nfeService.ts` + `src/lib/nfe-homologacao.test.ts` | Emissão **NF-e (55)**, **NFC-e (65)** e **Devolução (Finalidade 4)**, DV módulo 11, QR Code SHA-1/CSC, geração de XML 4.00, cancelamento e integração **Focus NFe**. | Mover chamada de emissão/cancelamento e token fiscal para Edge Function por `tenant_id` (nunca expor token no client). |
| `src/components/DevolucaoNFeModal.tsx` | Extração automática de fornecedor e itens do XML de entrada, seleção parcial de quantidade, CFOP automático (`5411`/`6411`/`5202`/`6202`), CSOSN, IPI devolvido e `refNFe`. | Transformar em fluxo passo a passo com cartões grandes e toque fácil para celular (sem tabela larga horizontal). |
| `src/components/DanfeModal.tsx` e `src/components/DanfeNfceModal.tsx` | Impressão isolada via portal **A4 (NF-e)** e **cupom térmico 80mm (NFC-e)** sem quebrar o layout da página + testes unitários. | Adicionar geração/envio de PDF direto para o **WhatsApp** (`navigator.share` no celular). |
| `src/lib/nfe-xml-parser.ts` | Leitura robusta de XML (`UTF-8` e `ISO-8859-1`), sanitização e extração de itens, impostos, frete e duplicatas. | Reaproveitar praticamente **1:1**. |
| `src/lib/historico-fiscal.ts` | Unificação do histórico (`entrada`, `nfe_emitida`, `devolucao`, `nfce`) e reconstrução para reimpressão/auditoria. | Adicionar filtro por `tenant_id`, período rápido ("Hoje", "Mês") e exportação ZIP mensal para o contador. |
| `src/components/CertificadoA1.tsx` + `src/lib/a1-validation.test.ts` + `src/services/sefazDownloadService.ts` + `agente-autopecas/sefaz_dfe_bridge.py` | Validação de certificado `.pfx`, download SEFAZ via **mTLS HTTP/1.1** e **cofre criptografado AES-256-GCM** na VM Oracle. | Isolar caminhos/chaves do cofre por `tenant_id` (ex.: `vault/{tenant_id}.enc`) e manter a senha do A1 fora do bundle. |
| `src/components/CepInput.tsx` + `src/services/cepService.ts` | Autopreenchimento de endereço via CEP com fallback. | Reaproveitar **1:1** no onboarding e cadastro rápido de cliente. |
| `src/components/MfaConfigCard.tsx` + `src/components/MfaChallengeScreen.tsx` + `src/hooks/useInactivityLogout.ts` + `supabase/functions/_shared/cors.ts` + `public/_headers` + `scripts/backup-supabase.sh` | Base de segurança **9,6/10**: 2FA TOTP, auto-logout por inatividade, CORS restrito, HSTS/CSP e backup diário criptografado AES-256. | Já nasce no Dia 1 do SaaS seguindo a skill global `saas-producao-segura`. |

---

## 3. Experiência Mobile-First (Simples, Interativa e Intuitiva)

### A. Emitir Nota de Venda / Serviço em 3 Toques
1. **Cliente / Veículo:** CPF/CNPJ (ou "Consumidor Final"), nome/WhatsApp opcional e placa (para histórico da oficina).
2. **Peças e/ou Mão de Obra:** botões grandes, busca rápida ou item avulso; **CFOP/CSOSN/NCM/impostos preenchidos automaticamente por trás** conforme o regime tributário da oficina (o usuário não decora sigla fiscal).
3. **Emitir e Enviar:** botão grande `Emitir Nota` → ao autorizar, abre 2 botões diretos: **`Mandar no WhatsApp`** (DANFE + XML) e **`Imprimir`**.

### B. Emitir Nota de Devolução em 2 Toques
1. **Achar a nota original:** escolher na lista de notas recebidas contra o CNPJ (busca automática SEFAZ) **ou** apontar a **câmera do celular** para o código de barras da chave de 44 dígitos do DANFE.
2. **Marcar o que vai devolver:** toques com `+ / -` na quantidade dos itens → motivo em linguagem simples (*"Peça errada"*, *"Defeito"*, *"Desistência"*) → o sistema escolhe `5411`/`6411`/`5202`/`6202` e `refNFe` sozinho → **`Emitir Devolução`**.

### C. Diferencial Estratégico para Oficinas: Peça + Serviço juntos
- Na prática, toda oficina vende **peça (NF-e / NFC-e)** e **mão de obra (NFS-e)**.
- Planejar desde o início o fluxo único **"Emitir nota da OS"**: o sistema separa automaticamente o que é peça (`NF-e/NFC-e`) e o que é serviço (`NFS-e`, via **Focus NFe / Padrão Nacional NFS-e**), emitindo os documentos em sequência com 1 clique.

### D. Onboarding Self-Service em 5 Minutos
1. Criar conta (e-mail + WhatsApp + confirmação).
2. Digitar o **CNPJ** → autopreenche razão social, endereço, IE e sugere regime tributário.
3. Subir **Certificado Digital A1 (.pfx)** + senha → teste automático de validade e status SEFAZ.
4. Emitir **1ª nota de teste (homologação)** guiada e botão **"Virar para Produção"** quando estiver pronto.

---

## 4. O que Muda do ERP Interno para o SaaS Multi-Tenant Vendável

1. **Multi-tenant real (`tenant_id`) em 100% do banco:**
   - Tabelas: `tenants`, `tenant_users` (com `role`), `clientes`, `itens_catalogo`, `documentos_fiscais`, `nfe_recebidas`, `certificados_a1`, `assinaturas`, `auditoria_fiscal`.
   - RLS obrigatório em todas as tabelas filtrando por `tenant_id` do usuário logado (zero vazamento entre oficinas).
2. **Billing e Planos (recorrência server-side):**
   - Gateway (Asaas / Mercado Pago / Stripe) com webhook assinado e validação de limite mensal de notas **exclusivamente no servidor** (nunca confiar no frontend).
   - Sugestão de modelo: plano único simples de entrada (ex.: até X notas/mês + devoluções ilimitadas + envio contador automático).
3. **Celular em primeiro lugar (PWA):**
   - `manifest.json` + service worker para instalar na tela inicial (Android/iPhone).
   - Botões de ação com área mínima de toque de `44px`, rodapé fixo de 3 abas (**Emitir**, **Devoluções**, **Notas** + menu).
   - Leitor de código de barras / QR Code via câmera para capturar chave de acesso (44 dígitos).
4. **Fechamento automático para o Contador:**
   - Botão **"Enviar pacote do mês pro contador"** (ZIP com XMLs de saída, devoluções e entradas + resumo CSV/PDF).
5. **Segurança 9,6/10 desde o Dia 1:**
   - Seguir o checklist completo de 27 itens em `saas-producao-segura` (HSTS/CSP, CORS restrito, 2FA TOTP, rate limit, cofre A1 por `tenant_id`, backup diário criptografado AES-256, `tsc -p tsconfig.app.json --noEmit` no CI).

---

## 5. Roadmap Enxuto de MVP (4 Semanas)

- **Semana 1 — Fundação Multi-Tenant & Auth:** repo novo (Vite + React + Tailwind + PWA + Supabase + Cloudflare Workers), schema com `tenant_id` + RLS + 2FA + onboarding CNPJ + upload/validação do Certificado A1 por oficina.
- **Semana 2 — Motor Fiscal (Edge Functions):** Focus NFe (NF-e 55, NFC-e 65, NFS-e Padrão Nacional e cancelamento) + bridge SEFAZ mTLS multi-tenant para download de notas contra o CNPJ.
- **Semana 3 — UX Mobile-First de Emissão & Devolução:** fluxo de 3 toques para emissão, fluxo de 2 toques para devolução (incluindo câmera para chave 44 dígitos), DANFE A4/80mm + compartilhar no WhatsApp + pacote mensal para o contador.
- **Semana 4 — Cobrança, Homologação e Piloto:** webhook de assinatura recorrente, testes em homologação (NF-e/NFC-e/Devolução), auditoria AppSec 27 itens e piloto com 3 a 5 oficinas reais antes de abrir escala.

---

## 6. Motor Fiscal Direto SEFAZ 4.00 (R$ 0/mês — Validado na SEFAZ MS)

Lições reais comprovadas em produção/homologação (`cStat 100` e `cStat 107` ao vivo na SEFAZ MS em 28/12/2026) para reaproveitar diretamente no SaaS de oficinas:

1. **Arquitetura HTTP/1.1 mTLS (R$ 0/mês):**
   - Rodar ponte Python (`sefaz_emissao.py` + `sefaz_dfe_bridge.py`) em Oracle Cloud Always Free (Docker + Caddy HTTPS + IP reservado).
   - Certificado Digital A1 (`.pfx`) e senha armazenados **apenas no cofre server-side AES-256-GCM** (por `tenant_id` no SaaS), nunca expostos no navegador.
2. **Assinatura XMLDSig C14N estrita (evita Rejeição 297):**
   - Ordenar atributos em ordem alfabética (`Id` antes de `versao` em `<infNFe>`).
   - Escapar apenas `&`, `<`, `>` em texto de elementos (`_escape_xml`).
   - Sempre aplicar `xml.etree.ElementTree.canonicalize(...)` sobre `<infNFe>`, `<infEvento>` e `<SignedInfo>` antes de calcular o `SHA-1` e assinar com RSA-SHA1 (sem tags auto-fechadas em `<SignedInfo>`).
3. **Responsável Técnico `<infRespTec>` (evita Rejeição 972):**
   - Obrigatório em MS logo após `</infAdic>` (`CNPJ`, `xContato`, `email`, `fone`); `idCSRT` e `hashCSRT` **não** são exigidos em MS.
4. **QR Code NFC-e v2.0 MS (evita Rejeição 395) + SVG local:**
   - URL oficial esperada pela SEFAZ MS: **`http://www.dfe.ms.gov.br/nfce/qrcode?p=...`** (com `http://`, igual a `urlChave = http://www.dfe.ms.gov.br/nfce/consulta`).
   - Renderizar o QR Code em **SVG vetorial local** (pacote `qrcode`) com margem branca (*quiet zone*), sem depender de `api.qrserver.com` (que é bloqueado pela CSP e frágil em impressão).
5. **Ordem XSD 4.00 obrigatória dentro de `<NFe>`:**
   - `<infNFe>` → `<infNFeSupl>` *(somente NFC-e mod 65)* → `<Signature>`.
6. **Validações obrigatórias para zero rejeição:**
   - **Homologação:** item 1 da NFC-e exige `xProd = "NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL"` (evita Rejeição 373); destinatário exige `xNome = "NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL"` (evita Rejeição 598).
   - **Fuso horário:** `dhEmi` no fuso exato da UF (`-04:00` MS — evita Rejeição 703).
   - **Rateio ao centavo:** `vProd - vDesc + vFrete + vIPIDevol == vNF` (evita Rejeição 610).
   - **`cMun` IBGE do destinatário (NF-e 55):** resolver automaticamente via CEP (ViaCEP com cache) para evitar rejeição em vendas/devoluções para outras cidades ou UFs.
7. **Política Zero Simulação em Produção:**
   - **Nunca** marcar documento fiscal como `autorizada` nem gerar protocolo aleatório sem retorno real `cStat 100/150` da SEFAZ. Em caso de rejeição ou queda de rede, exibir sempre `SEFAZ [cStat]: xMotivo`.
8. **PWA Mobile-First para oficinas:**
   - `manifest.webmanifest` (`display: "standalone"`), ícones PNG quadrados (`180`/`192`/`512`) e Service Worker *network-only* (sem cache de dados fiscais/APIs).
9. **Onde Consultar Notas na SEFAZ MS (NF-e 55 vs NFC-e 65):**
   - **NF-e (Modelo 55):** e-Fazenda MS → `https://efazenda.servicos.ms.gov.br/informacoesfiscais/Paginas/NotaFiscalEletronica.aspx` *(exibe **apenas** Modelo 55)*.
   - **NFC-e (Modelo 65):** e-Fazenda MS → **menu / módulo NFC-e**, ou consulta pública pela chave de 44 dígitos em **`http://www.dfe.ms.gov.br/nfce/consulta`** (ou pelo QR Code).
   - **Conferência rápida:** no XML autorizado, `<verAplic>` da SEFAZ MS oficial começa com `MS_3.1.xx` (ex.: `MS_3.1.39` em produção / `MS_3.1.62` em homologação).
10. **Orquestração Dual-IA Econômica (opcional para suporte técnico/fiscal):**
    - **Administrador:** Gemini (`gemini-helium`, `store: false`, `thinking_level: "low"`, chave `AQ.` via `x-goog-api-key`).
    - **Auxiliar:** NVIDIA NIM (`meta/llama-3.3-70b-instruct`, `max_tokens: 260`) no modo `Auto (Econômico)` para digerir Web/PDF sem duplicar contexto ao Administrador, com fallback automático e chaves **somente server-side**.

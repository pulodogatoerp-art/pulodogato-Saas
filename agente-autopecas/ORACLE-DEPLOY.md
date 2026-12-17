# Deploy Free 24/7 na Oracle Cloud Always Free (Ponte SEFAZ HTTP/1.1 mTLS)

Este guia coloca a ponte Python (`agente-autopecas/`) no ar **24/7 a R$ 0/mês**, com **IP fixo dedicado no Brasil** e **HTTPS automático (Let's Encrypt via Caddy)**, resolvendo o bloqueio da SEFAZ Nacional contra conexões de nuvem sem IP dedicado/HTTP 1.1.

---

## 1. Criar conta e VM Always Free na Oracle Cloud
1. Crie uma conta em [cloud.oracle.com](https://www.oracle.com/cloud/free/) escolhendo a região **Brazil East (Sao Paulo)** ou **Brazil Southeast (Vinhedo)** *(cartão exigido apenas para verificação anti-abuso; nada é cobrado no Always Free)*.
2. Acesse **Compute → Instances → Create Instance**:
   - **Name:** `pulodogato-sefaz`
   - **Image:** `Ubuntu 24.04` (ou `22.04`)
   - **Shape:** `VM.Standard.A1.Flex` (`1 OCPU` / `6 GB RAM`, Always Free) ou `VM.Standard.E2.1.Micro` (`1 OCPU` / `1 GB RAM`, Always Free)
   - **Networking:** marque **Assign a public IPv4 address**
   - **SSH Keys:** clique em **Save Private Key** (`.key`) para conectar depois.
3. Clique em **Create** e anote o **Public IP Address** da VM.

## 2. Abrir portas 80 e 443 na rede da Oracle (VCN)
1. Na página da instância criada, clique na **Subnet** (seção *Primary VNIC*).
2. Clique na **Default Security List** → **Add Ingress Rules**:
   - **Source CIDR:** `0.0.0.0/0` | **IP Protocol:** `TCP` | **Destination Port Range:** `80`
   - **Source CIDR:** `0.0.0.0/0` | **IP Protocol:** `TCP` | **Destination Port Range:** `443`

## 3. Subir a ponte SEFAZ em 1 comando (via SSH)
Conecte na VM (usuário padrão `ubuntu`):
```bash
ssh -i sua-chave.key ubuntu@SEU_IP_PUBLICO
```

Dentro da VM, clone o repositório e execute o instalador:
```bash
git clone https://github.com/pulodogatoerp-art/pulodogato-Saas.git
sudo bash pulodogato-Saas/agente-autopecas/deploy-oracle.sh
```
*(Se você já tiver um domínio próprio apontado para o IP da VM, passe como argumento: `sudo bash pulodogato-Saas/agente-autopecas/deploy-oracle.sh sefaz.sualoja.com.br`. Sem argumento, ele gera automaticamente `https://sefaz.SEU_IP.nip.io` com HTTPS válido.)*

## 4. Segurança ativa por padrão no servidor
- **Autenticação obrigatória (`BRIDGE_REQUIRE_AUTH=true`):** qualquer `POST` na ponte exige o `Authorization: Bearer <JWT>` do usuário logado no Supabase.
- **CORS restrito (`ALLOWED_ORIGINS`):** aceita apenas `https://pulodogato-erp.g-autopecaseacessorios.workers.dev` e `http://localhost:8080`.
- **Container isolado:** roda sem root dentro do Docker, ligado somente em `127.0.0.1:8765`, exposto exclusivamente via HTTPS pelo Caddy.

## 5. Conectar ao ERP na Cloudflare
Ao final do script, copie a URL impressa (`https://sefaz.<IP>.nip.io`), adicione `VITE_SEFAZ_BRIDGE_URL=https://sefaz.<IP>.nip.io` no `.env` de build e republique o frontend (`npm run deploy:cloudflare`) — ou me envie a URL que eu conecto e valido tudo para você.

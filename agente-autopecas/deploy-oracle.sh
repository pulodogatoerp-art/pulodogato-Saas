#!/usr/bin/env bash
set -euo pipefail

# Deploy idempotente da ponte SEFAZ/IA (agente-autopecas) em VM Ubuntu na Oracle Cloud Always Free
# Uso: sudo bash agente-autopecas/deploy-oracle.sh [dominio-opcional]

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_NAME="pulodogato-sefaz"
ENV_FILE="${SCRIPT_DIR}/.env"
CERT_DIR="${SCRIPT_DIR}/.local-certs"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Execute como root: sudo bash $0 [dominio-opcional]"
  exit 1
fi

if ! swapon --show | grep -q '/swapfile'; then
  echo "==> 0/5 Configurando swap persistente de 2G para estabilidade da VM..."
  if [[ ! -f /swapfile ]]; then
    fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
    chmod 600 /swapfile
    mkswap /swapfile
  fi
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo 'vm.swappiness=10' > /etc/sysctl.d/99-pulodogato-swap.conf
  sysctl -p /etc/sysctl.d/99-pulodogato-swap.conf >/dev/null 2>&1 || true
fi

echo "==> 1/5 Instalando Docker e dependencias..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl gnupg debian-keyring debian-archive-keyring apt-transport-https

if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
  systemctl enable --now docker
fi

echo "==> 2/5 Instalando Caddy (HTTPS automatico Let's Encrypt)..."
if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -y
  apt-get install -y caddy
fi

echo "==> 3/5 Determinando dominio HTTPS e abrindo firewall da VM (portas 80/443)..."
DOMAIN="${1:-}"
if [[ -z "${DOMAIN}" ]]; then
  PUBLIC_IP="$(curl -4 -fsS https://api.ipify.org || curl -4 -fsS https://ifconfig.me)"
  if [[ -z "${PUBLIC_IP}" ]]; then
    echo "Nao foi possivel detectar o IP publico. Passe o dominio: sudo bash $0 sefaz.seudominio.com.br"
    exit 1
  fi
  DOMAIN="sefaz.${PUBLIC_IP}.nip.io"
fi

if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
  ufw allow 80/tcp
  ufw allow 443/tcp
fi

if command -v iptables >/dev/null 2>&1; then
  iptables -C INPUT -p tcp --dport 80 -j ACCEPT 2>/dev/null || iptables -I INPUT -p tcp --dport 80 -j ACCEPT
  iptables -C INPUT -p tcp --dport 443 -j ACCEPT 2>/dev/null || iptables -I INPUT -p tcp --dport 443 -j ACCEPT
  if command -v netfilter-persistent >/dev/null 2>&1; then
    netfilter-persistent save || true
  elif [[ -d /etc/iptables ]]; then
    iptables-save > /etc/iptables/rules.v4 || true
  fi
fi

echo "==> 4/5 Buildando e iniciando container Docker em 127.0.0.1:8765..."
mkdir -p "${CERT_DIR}"
if [[ ! -f "${ENV_FILE}" ]]; then
  cp "${SCRIPT_DIR}/.env.example" "${ENV_FILE}"
  cat >> "${ENV_FILE}" <<'EOF'
HOST=0.0.0.0
PORT=8765
BRIDGE_REQUIRE_AUTH=true
ALLOWED_ORIGINS=https://pulodogato-erp.g-autopecaseacessorios.workers.dev,http://localhost:8080
EOF
fi
if ! grep -q '^A1_VAULT_KEY=' "${ENV_FILE}"; then
  VAULT_KEY="$(openssl rand -base64 32)"
  printf '\nA1_VAULT_KEY=%s\n' "${VAULT_KEY}" >> "${ENV_FILE}"
fi
chmod 600 "${ENV_FILE}"

docker build -t "${APP_NAME}:latest" "${SCRIPT_DIR}"
APP_UID="$(docker run --rm --entrypoint id "${APP_NAME}:latest" -u)"
chown -R "${APP_UID}:${APP_UID}" "${CERT_DIR}"
chmod 700 "${CERT_DIR}"
docker rm -f "${APP_NAME}" >/dev/null 2>&1 || true
docker run -d \
  --name "${APP_NAME}" \
  --restart unless-stopped \
  --env-file "${ENV_FILE}" \
  -v "${CERT_DIR}:/app/.local-certs" \
  -p 127.0.0.1:8765:8765 \
  "${APP_NAME}:latest"

echo "==> 5/5 Configurando Caddy HTTPS em https://${DOMAIN}..."
cat > /etc/caddy/Caddyfile <<EOF
${DOMAIN} {
    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "DENY"
        Referrer-Policy "strict-origin-when-cross-origin"
        -Server
    }
    reverse_proxy 127.0.0.1:8765
}
EOF

systemctl enable caddy
systemctl restart caddy

echo "Aguardando certificado HTTPS..."
for _ in $(seq 1 15); do
  if curl -fsS "https://${DOMAIN}/health" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

echo ""
echo "=================================================================="
echo "Ponte SEFAZ/IA no ar em: https://${DOMAIN}"
curl -fsS "https://${DOMAIN}/health" || curl -fsS "http://127.0.0.1:8765/health"
echo ""
echo "=================================================================="
echo "Proximo passo: defina VITE_SEFAZ_BRIDGE_URL=https://${DOMAIN} e republique o ERP."

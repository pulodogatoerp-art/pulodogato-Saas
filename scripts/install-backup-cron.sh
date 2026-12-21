#!/usr/bin/env bash
set -euo pipefail

# Instala infraestrutura idempotente de backup diario criptografado do Postgres na VM Oracle
# Uso: sudo bash scripts/install-backup-cron.sh

if [[ "${EUID}" -ne 0 ]]; then
  echo "Execute como root: sudo bash $0" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_DIR="/var/backups/pulodogato"
ENV_FILE="/etc/pulodogato-backup.env"
CRON_FILE="/etc/cron.d/pulodogato-db-backup"
LOG_FILE="/var/log/pulodogato-backup.log"

mkdir -p "${BACKUP_DIR}"
chown root:root "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

touch "${LOG_FILE}"
chown root:root "${LOG_FILE}"
chmod 600 "${LOG_FILE}"

if [[ ! -f "${ENV_FILE}" ]]; then
  GEN_KEY="$(openssl rand -base64 32)"
  cat > "${ENV_FILE}" <<EOF
# Configuracao privada do backup diario do Postgres (Supabase)
# Use a URI "Session pooler" (IPv4, porta 5432) do painel Connect -> Session pooler.
SUPABASE_DB_URL=""
BACKUP_ENCRYPTION_KEY="${GEN_KEY}"
BACKUP_DIR="${BACKUP_DIR}"
BACKUP_RETENTION_DAYS="14"
EOF
  chown root:root "${ENV_FILE}"
  chmod 600 "${ENV_FILE}"
fi

chmod +x "${SCRIPT_DIR}/backup-supabase.sh" "${SCRIPT_DIR}/restore-supabase.sh"

echo "==> Baixando imagem postgres:17-alpine..."
docker pull postgres:17-alpine

cat > "${CRON_FILE}" <<EOF
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
# Executa todos os dias as 06:00 UTC (02:00 Campo Grande / 03:00 Brasilia)
0 6 * * * root ${SCRIPT_DIR}/backup-supabase.sh >> ${LOG_FILE} 2>&1
EOF
chown root:root "${CRON_FILE}"
chmod 644 "${CRON_FILE}"

echo "Infraestrutura de backup instalada."
echo "Proximo passo: preencha SUPABASE_DB_URL (Session pooler IPv4) em ${ENV_FILE} e teste com:"
echo "  sudo bash ${SCRIPT_DIR}/backup-supabase.sh"

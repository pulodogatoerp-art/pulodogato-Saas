#!/usr/bin/env bash
set -euo pipefail

# Backup diario criptografado (AES-256-CBC + PBKDF2) do Postgres 17 (Supabase)
# executado localmente na VM Oracle privada. Nao loga senhas nem chaves.

BACKUP_ENV_FILE="${BACKUP_ENV_FILE:-/etc/pulodogato-backup.env}"
LOG_FILE="${BACKUP_LOG_FILE:-/var/log/pulodogato-backup.log}"

log_event() {
  local level="$1"
  local event="$2"
  local extra="${3:-}"
  local ts
  ts="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  if [[ -n "${extra}" ]]; then
    printf '{"ts":"%s","level":"%s","event":"%s",%s}\n' "${ts}" "${level}" "${event}" "${extra}" >> "${LOG_FILE}"
  else
    printf '{"ts":"%s","level":"%s","event":"%s"}\n' "${ts}" "${level}" "${event}" >> "${LOG_FILE}"
  fi
}

if [[ ! -f "${BACKUP_ENV_FILE}" ]]; then
  echo "Arquivo de configuracao nao encontrado: ${BACKUP_ENV_FILE}" >&2
  exit 1
fi

# shellcheck disable=SC1090
source "${BACKUP_ENV_FILE}"

BACKUP_DIR="${BACKUP_DIR:-/var/backups/pulodogato}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"

if [[ -z "${SUPABASE_DB_URL:-}" ]]; then
  log_event "WARN" "backup_skipped_missing_db_url"
  echo "SUPABASE_DB_URL ainda nao configurado em ${BACKUP_ENV_FILE}. Copie a URI Session Pooler do Supabase." >&2
  exit 0
fi

if [[ -z "${BACKUP_ENCRYPTION_KEY:-}" ]]; then
  log_event "ERROR" "backup_failed_missing_key"
  echo "BACKUP_ENCRYPTION_KEY nao configurada em ${BACKUP_ENV_FILE}." >&2
  exit 1
fi

export BACKUP_ENCRYPTION_KEY
mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

TS="$(date -u +%Y%m%d-%H%M%SZ)"
FINAL_FILE="${BACKUP_DIR}/pulodogato-${TS}.sql.gz.enc"
TMP_FILE="${FINAL_FILE}.tmp"
trap 'rm -f "${TMP_FILE}"' EXIT

docker run --rm --network host \
  -e PGSSLMODE=require \
  postgres:17-alpine \
  pg_dump "${SUPABASE_DB_URL}" \
    --schema=public \
    --no-owner \
    --no-privileges \
    --format=plain \
  | gzip -9 \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_ENCRYPTION_KEY -out "${TMP_FILE}"

BYTES="$(stat -c%s "${TMP_FILE}" 2>/dev/null || echo 0)"
if [[ "${BYTES}" -le 100 ]]; then
  log_event "ERROR" "backup_failed_empty_output" "\"bytes\":${BYTES}"
  echo "Backup abortado: arquivo gerado vazio ou pequeno demais (${BYTES} bytes)." >&2
  exit 1
fi

chmod 600 "${TMP_FILE}"
mv -f "${TMP_FILE}" "${FINAL_FILE}"
sha256sum "${FINAL_FILE}" > "${FINAL_FILE}.sha256"
chmod 600 "${FINAL_FILE}.sha256"

find "${BACKUP_DIR}" -maxdepth 1 -type f \( -name 'pulodogato-*.sql.gz.enc' -o -name 'pulodogato-*.sql.gz.enc.sha256' \) \
  -mtime +"${BACKUP_RETENTION_DAYS}" -delete

log_event "INFO" "backup_completed" "\"file\":\"$(basename "${FINAL_FILE}")\",\"bytes\":${BYTES},\"retention_days\":${BACKUP_RETENTION_DAYS}"
echo "Backup concluido: ${FINAL_FILE} (${BYTES} bytes)"

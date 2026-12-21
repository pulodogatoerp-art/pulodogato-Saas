#!/usr/bin/env bash
set -euo pipefail

# Restauracao ou descriptografia de backup gerado por scripts/backup-supabase.sh
# Uso:
#   sudo bash scripts/restore-supabase.sh <arquivo.sql.gz.enc> --decrypt-only <saida.sql>
#   sudo TARGET_DB_URL="postgresql://..." bash scripts/restore-supabase.sh <arquivo.sql.gz.enc>

if [[ "$#" -lt 1 ]]; then
  echo "Uso: sudo bash $0 <arquivo.sql.gz.enc> [--decrypt-only <saida.sql>]" >&2
  exit 1
fi

BACKUP_FILE="$1"
MODE="${2:-restore}"
OUT_SQL="${3:-}"
BACKUP_ENV_FILE="${BACKUP_ENV_FILE:-/etc/pulodogato-backup.env}"

if [[ ! -f "${BACKUP_FILE}" ]]; then
  echo "Arquivo nao encontrado: ${BACKUP_FILE}" >&2
  exit 1
fi

if [[ ! -f "${BACKUP_ENV_FILE}" ]]; then
  echo "Arquivo de configuracao nao encontrado: ${BACKUP_ENV_FILE}" >&2
  exit 1
fi

# shellcheck disable=SC1090
source "${BACKUP_ENV_FILE}"

if [[ -z "${BACKUP_ENCRYPTION_KEY:-}" ]]; then
  echo "BACKUP_ENCRYPTION_KEY nao configurada em ${BACKUP_ENV_FILE}." >&2
  exit 1
fi
export BACKUP_ENCRYPTION_KEY

if [[ -f "${BACKUP_FILE}.sha256" ]]; then
  sha256sum -c "${BACKUP_FILE}.sha256"
fi

if [[ "${MODE}" == "--decrypt-only" ]]; then
  if [[ -z "${OUT_SQL}" ]]; then
    echo "Informe o arquivo de saida: --decrypt-only <saida.sql>" >&2
    exit 1
  fi
  umask 077
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_ENCRYPTION_KEY -in "${BACKUP_FILE}" \
    | gunzip > "${OUT_SQL}"
  echo "Backup descriptografado com seguranca em: ${OUT_SQL}"
  exit 0
fi

if [[ -z "${TARGET_DB_URL:-}" ]]; then
  echo "Defina TARGET_DB_URL antes de restaurar (ou use --decrypt-only <saida.sql> para inspecionar)." >&2
  exit 1
fi

read -r -p "ATENCAO: isso restaurara o dump em TARGET_DB_URL. Digite 'RESTAURAR' para confirmar: " CONFIRM
if [[ "${CONFIRM}" != "RESTAURAR" ]]; then
  echo "Operacao cancelada."
  exit 1
fi

openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_ENCRYPTION_KEY -in "${BACKUP_FILE}" \
  | gunzip \
  | docker run -i --rm --network host -e PGSSLMODE=require postgres:17-alpine \
      psql "${TARGET_DB_URL}" -v ON_ERROR_STOP=1

echo "Restauracao concluida."

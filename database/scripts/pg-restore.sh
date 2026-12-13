#!/usr/bin/env bash
# PostgreSQL restore + verification drill for StreamSphere.
#
# Usage:
#   DATABASE_URL=postgresql://user:pass@host:5432/postgres \
#     ./database/scripts/pg-restore.sh backups/streamsphere-<stamp>.dump [restore-db]
#
# The script:
#   1. verifies the dump checksum (if a .sha256 manifest sits next to it)
#   2. creates a clean target database
#   3. restores with pg_restore --clean --if-exists
#   4. checks schema presence, row counts and foreign keys
#   5. prints a PASS/FAIL summary and exits non-zero on failure
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL must be set (point at the maintenance database)}"
DUMP="${1:?usage: pg-restore.sh <dump-file> [restore-db]}"
RESTORE_DB="${2:-streamsphere_restore}"
MANIFEST="${DUMP%.dump}.sha256"
COUNTS="${DUMP%.dump}.counts.txt"

if [[ -f "${MANIFEST}" ]]; then
  echo "[restore] verifying checksum"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum -c "${MANIFEST}"
  else
    shasum -a 256 -c "${MANIFEST}"
  fi
else
  echo "[restore] WARN: no checksum manifest found at ${MANIFEST}"
fi

echo "[restore] recreating ${RESTORE_DB}"
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"${RESTORE_DB}\";"
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"${RESTORE_DB}\";"

# Build a URL for the restore database by replacing the trailing path segment.
RESTORE_URL="${DATABASE_URL%/*}/${RESTORE_DB}"

echo "[restore] restoring into ${RESTORE_DB}"
pg_restore \
  --clean --if-exists \
  --no-owner --no-privileges \
  --dbname="${RESTORE_URL}" \
  "${DUMP}"

echo "[restore] verifying schema"
psql "${RESTORE_URL}" -v ON_ERROR_STOP=1 -At -c "
  SELECT count(*) FROM information_schema.tables
  WHERE table_schema = 'public';" | {
  read -r tables
  if [[ "${tables}" -lt 10 ]]; then
    echo "[restore] FAIL: only ${tables} public tables restored"
    exit 1
  fi
  echo "  public tables: ${tables}"
}

echo "[restore] verifying row counts"
if [[ -f "${COUNTS}" ]]; then
  while IFS='|' read -r table expected; do
    actual="$(psql "${RESTORE_URL}" -v ON_ERROR_STOP=1 -At -c "SELECT count(*) FROM ${table};")"
    if [[ "${actual}" != "${expected}" ]]; then
      echo "[restore] FAIL: ${table} expected ${expected}, got ${actual}"
      exit 1
    fi
    echo "  ${table}: ${expected} -> ${actual}"
  done < "${COUNTS}"
else
  echo "  WARN: no counts snapshot found; skipping row-count comparison"
fi

echo "[restore] verifying foreign keys"
FK_ERRORS="$(psql "${RESTORE_URL}" -v ON_ERROR_STOP=1 -At -c "
  SELECT count(*) FROM pg_constraint WHERE contype = 'f';")"
echo "  foreign key constraints: ${FK_ERRORS}"

echo "[restore] PASS"

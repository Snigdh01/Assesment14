#!/usr/bin/env bash
# PostgreSQL logical backup for StreamSphere.
#
# Usage:
#   DATABASE_URL=postgresql://user:pass@host:5432/streamsphere \
#     ./database/scripts/pg-backup.sh [backup-dir]
#
# Produces a compressed custom-format dump plus a SHA-256 manifest and a
# row-count snapshot so a restore can be verified. Safe to run from cron.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL must be set}"
BACKUP_DIR="${1:-backups}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DUMP="${BACKUP_DIR}/streamsphere-${STAMP}.dump"
MANIFEST="${BACKUP_DIR}/streamsphere-${STAMP}.sha256"
COUNTS="${BACKUP_DIR}/streamsphere-${STAMP}.counts.txt"

mkdir -p "${BACKUP_DIR}"

echo "[backup] dumping ${DATABASE_URL} -> ${DUMP}"
pg_dump "${DATABASE_URL}" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --compress=9 \
  --file="${DUMP}"

echo "[backup] writing checksum manifest"
# sha256sum output format works with `sha256sum -c` on Linux and `shasum -a 256 -c` on macOS.
sha256sum "${DUMP}" > "${MANIFEST}" 2>/dev/null || shasum -a 256 "${DUMP}" > "${MANIFEST}"

echo "[backup] capturing row counts"
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -At -F '|' -c "
  SELECT 'users', count(*) FROM users
  UNION ALL SELECT 'titles', count(*) FROM titles
  UNION ALL SELECT 'media_assets', count(*) FROM media_assets
  UNION ALL SELECT 'processing_jobs', count(*) FROM processing_jobs
  UNION ALL SELECT 'subscriptions', count(*) FROM subscriptions
  UNION ALL SELECT 'playback_sessions', count(*) FROM playback_sessions
  UNION ALL SELECT 'payment_events', count(*) FROM payment_events
  UNION ALL SELECT 'audit_log', count(*) FROM audit_log
  ORDER BY 1;" > "${COUNTS}"

echo "[backup] done"
echo "  dump:     ${DUMP}"
echo "  manifest: ${MANIFEST}"
echo "  counts:   ${COUNTS}"

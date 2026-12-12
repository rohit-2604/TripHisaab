#!/bin/sh
# Nightly mongodump, kept for 7 days. Works with any URI (local or Atlas).
# Runs once a day in a loop (the backup service in docker-compose.yml).
set -eu
URI="${BACKUP_URI:?BACKUP_URI is not set}"
DIR="${BACKUP_DIR:-/backups}"
mkdir -p "$DIR"
while true; do
  FILE="$DIR/triphisaab-$(date -u +%Y-%m-%d).archive.gz"
  if mongodump --uri="$URI" --gzip --archive="$FILE"; then
    echo "Backup written: $FILE"
  else
    echo "Backup FAILED at $(date -u)" >&2
  fi
  find "$DIR" -name 'triphisaab-*.archive.gz' -mtime +7 -delete
  sleep 86400
done

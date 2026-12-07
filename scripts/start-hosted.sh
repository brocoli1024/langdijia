#!/bin/sh
set -eu
if [ -n "${PAW_DATA_DIR:-}" ]; then
  [ "$PAW_DATA_DIR" = /var/data ] || { echo "Expected PAW_DATA_DIR=/var/data"; exit 1; }
  grep -q ' /var/data ' /proc/self/mountinfo || { echo "Persistent disk is not mounted"; exit 1; }
  : "${FIELD_ENCRYPTION_KEY:?Keep the original encryption key}"
  : "${AUTH_SECRET:?Keep a stable authentication secret}"
  export DATABASE_URL=file:/var/data/pawmatch.db
  if [ ! -s /var/data/pawmatch.db ]; then
    [ "${PAW_INITIALIZE_EMPTY_DEMO:-}" = yes ] && [ ! -e /var/data/pawmatch.db ] || { echo "Restore database before starting"; exit 1; }
    cp prisma/pawmatch.db /var/data/pawmatch.db.initial
    mv /var/data/pawmatch.db.initial /var/data/pawmatch.db
  fi
fi
./node_modules/.bin/prisma migrate deploy
exec npm run serve -- -H 0.0.0.0

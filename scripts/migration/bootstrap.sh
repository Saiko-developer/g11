#!/usr/bin/env bash
set -euo pipefail
: "${DESTINATION_PGSERVICE:?Set a libpq service for the empty independent destination}"
if [[ "${CONFIRM_EMPTY_DESTINATION:-}" != "$DESTINATION_PGSERVICE" ]]; then
  echo "Set CONFIRM_EMPTY_DESTINATION to the verified destination service name." >&2
  exit 1
fi
sql=$(mktemp)
trap 'rm -f "$sql"' EXIT
node "$(dirname "$0")/schema.mjs" > "$sql"
PGSERVICE="$DESTINATION_PGSERVICE" psql -X --no-password --single-transaction -v ON_ERROR_STOP=1 -f "$sql"

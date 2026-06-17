#!/bin/bash
set -e
pnpm install --frozen-lockfile
pnpm --filter db push
# Migrate legacy audio recordings from sourceType="text" to "audio".
# Idempotent — only matches docs with no source URL (voice memo ingest path).
# Text paste/URL/YouTube/Twitter docs all have a source_url or a different sourceType.
psql "$DATABASE_URL" -c "UPDATE documents SET source_type = 'audio' WHERE source_type = 'text' AND source_url IS NULL;" || true

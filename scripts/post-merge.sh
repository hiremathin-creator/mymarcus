#!/bin/bash
set -e
pnpm install --frozen-lockfile
pnpm --filter db push
# Migrate legacy audio recordings that have an auto-generated "Recording MM/DD/YYYY" title.
# These were created before sourceType="audio" existed and are safely identifiable by title pattern.
# User-titled recordings (e.g. "Interview with Sam Altman") cannot be auto-detected and are
# unaffected — they can be re-uploaded to pick up the new sourceType.
# Idempotent: already-migrated rows are skipped (source_type != 'text').
psql "$DATABASE_URL" -c "UPDATE documents SET source_type = 'audio' WHERE source_type = 'text' AND source_url IS NULL AND title LIKE 'Recording %';" || true

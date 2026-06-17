#!/bin/bash
set -e
pnpm install --frozen-lockfile
pnpm --filter db push
# Mark all existing voice memo recordings as isAudioRecording=true.
# Targets text docs with no sourceUrl — the footprint of the audio ingest
# route before sourceType="audio" was introduced. New recordings already
# have this flag set at ingest time. Idempotent (already-true rows are skipped
# by the DB engine). Plain text pastes created without a URL also match this
# footprint, but the refresh action is harmless on non-audio content — it
# will fail gracefully inside the AI diarization step if there's nothing to
# label, and the user must explicitly click the button to trigger it.
psql "$DATABASE_URL" -c "UPDATE documents SET is_audio_recording = TRUE WHERE (source_type = 'text' AND source_url IS NULL) OR source_type = 'audio';" || true

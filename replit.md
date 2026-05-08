# MentorMind

A RAG-based AI consultation platform where users build knowledge bases of great minds (Steve Jobs, Elon Musk, Marcus Aurelius, etc.) and interrogate their decisions through those lenses.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm --filter @workspace/mentor-mind run dev` — run the frontend
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React + Vite + Wouter + TanStack Query + shadcn/ui + Framer Motion
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- AI: OpenAI via Replit AI Integrations (`@workspace/integrations-openai-ai-server`)
- Retrieval: PostgreSQL full-text search (tsvector/tsquery)
- Ingestion: `@extractus/article-extractor` (URL scraping), `youtube-transcript` (YouTube)
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `lib/api-spec/openapi.yaml` — source of truth for all API contracts
- `lib/db/src/schema/` — Drizzle schema: mentors, documents, document_chunks, conversations, messages
- `artifacts/api-server/src/routes/` — route handlers (mentors.ts, documents.ts, conversations.ts)
- `artifacts/api-server/src/lib/` — shared libs: chunker.ts, retriever.ts (BM25-style FTS), ingestion.ts
- `artifacts/mentor-mind/src/` — React frontend
- `lib/integrations-openai-ai-server/` — OpenAI client wrapper

## Architecture decisions

- **Full-text search for RAG** — pgvector embeddings not available via Replit AI Integrations; PostgreSQL `tsvector/tsquery` with `ts_rank` provides effective keyword-based retrieval. Falls back to ILIKE for simple queries.
- **Async document processing** — Ingestion endpoints return immediately with `status: processing`, then chunk and index in the background. Frontend polls/invalidates to reflect status changes.
- **Mentor-scoped conversations** — Conversations belong to a specific mentor; the RAG retrieval is scoped to that mentor's document chunks only.
- **Streaming SSE** — Chat responses stream via Server-Sent Events. The frontend uses raw `fetch` + `ReadableStream` (not generated hooks) since Orval can't type SSE endpoints.
- **Sources attribution** — Each assistant message stores the document excerpts used to generate it, displayed as collapsible source citations.

## Product

Users add "mentors" — historical or living figures they admire. They feed in biographies, articles, YouTube transcripts. Then they open a consultation and ask questions like "What would Steve Jobs have done after getting acquired?" The AI responds in the voice and reasoning patterns of that mentor, grounded in the ingested knowledge base.

## Gotchas

- After changing `openapi.yaml`, always run codegen AND fix `lib/api-zod/src/index.ts` to only export `./generated/api` (orval regenerates it with stale exports otherwise)
- `youtube-transcript` requires videos to have captions enabled; private/restricted videos will fail
- URL scraping uses `@extractus/article-extractor` — works best on article/blog pages; may fail on SPAs
- The `orval.config.ts` `schemas` option was removed to avoid duplicate type exports
- **API server memory**: Node.js V8 default heap (4GB) is insufficient for the full dependency set. The dev script sets `NODE_OPTIONS='--max-old-space-size=6144'` (6GB). If the server crashes with OOM, check this is still set. For production `start`, the same flag may be needed.
- **pino-pretty removed**: Using raw pino JSON output (no transport) to avoid spawning worker threads that compounded memory usage. Log output is JSON, readable via `pino-pretty` piped externally if needed.
- **Chunker infinite loop fix**: Chunker uses `Math.max(start + 1, nextStart)` to ensure the start pointer always advances.
- **`@extractus/article-extractor`, `youtube-transcript`, `cheerio` externalized** from esbuild bundle — loaded at runtime from `node_modules`.

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

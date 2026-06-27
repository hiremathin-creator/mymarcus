# MyMarcus

A RAG-based AI assistant where users build a personal knowledge base by uploading their own content (text, articles, YouTube transcripts) and ask questions answered strictly from that material — no general knowledge, no pre-seeded content.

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
- `artifacts/mentor-mind/src/` — React frontend (renamed to MyMarcus)
  - `pages/home.tsx` — centered prompt box + knowledge base + sessions tabs
  - `pages/ingest.tsx` — standalone content upload (text / URL / YouTube)
  - `pages/conversation.tsx` — streaming chat with sources; auto-sends initial question from `?q=` param
  - `components/layout.tsx` — MyMarcus navbar with Add Content button
- `lib/integrations-openai-ai-server/` — OpenAI client wrapper

## Architecture decisions

- **Full-text search for RAG** — pgvector embeddings not available via Replit AI Integrations; PostgreSQL `tsvector/tsquery` with `ts_rank` provides effective keyword-based retrieval. Falls back to ILIKE for simple queries.
- **Async document processing** — Ingestion endpoints return immediately with `status: processing`, then chunk and index in the background. Frontend polls/invalidates to reflect status changes.
- **Mentor-scoped conversations** — Conversations belong to a specific mentor; the RAG retrieval is scoped to that mentor's document chunks only.
- **Streaming SSE** — Chat responses stream via Server-Sent Events. The frontend uses raw `fetch` + `ReadableStream` (not generated hooks) since Orval can't type SSE endpoints.
- **Sources attribution** — Each assistant message stores the document excerpts used to generate it, displayed as collapsible source citations.

## Product

Users upload their own content (text, articles, YouTube transcripts) into a personal knowledge base. A central prompt box lets them ask any question — the AI answers strictly from the uploaded material, never using general knowledge to fill gaps. If no relevant content is found, it says so explicitly.

**Single workspace model**: mentor ID = 1 is the one workspace. No multi-mentor gallery. DB is clean (no pre-seeded content).

**UX flow**: Home → type question → create conversation + redirect with `?q=` param → conversation auto-sends initial question → streaming RAG response with source citations.

## Gotchas

- After changing `openapi.yaml`, always run codegen AND fix `lib/api-zod/src/index.ts` to only export `./generated/api` (orval regenerates it with stale exports otherwise)
- `youtube-transcript` requires videos to have captions enabled; private/restricted videos will fail
- URL scraping uses `@extractus/article-extractor` — works best on article/blog pages; may fail on SPAs
- The `orval.config.ts` `schemas` option was removed to avoid duplicate type exports
- **API server memory**: Node.js V8 default heap (4GB) is insufficient for the full dependency set. The dev script sets `NODE_OPTIONS='--max-old-space-size=6144'` (6GB). If the server crashes with OOM, check this is still set. For production `start`, the same flag may be needed.
- **pino-pretty removed**: Using raw pino JSON output (no transport) to avoid spawning worker threads that compounded memory usage. Log output is JSON, readable via `pino-pretty` piped externally if needed.
- **Chunker infinite loop fix**: Chunker uses `Math.max(start + 1, nextStart)` to ensure the start pointer always advances.
- **`@extractus/article-extractor`, `youtube-transcript`, `cheerio` externalized** from esbuild bundle — loaded at runtime from `node_modules`.

## Environment variables

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `RESEND_API_KEY` | For emails | — | Resend transactional email API key. If absent, email sending is silently skipped. |
| `FROM_EMAIL` | No | `MyMarcus <noreply@mymarcus.app>` | Sender address used in all outgoing emails. |
| `ADMIN_USER_ID` | For `/admin` page | — | Your Clerk user ID (starts with `user_`). If not set, all requests to `/api/admin/*` return 403. Set via Replit Secrets. |

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

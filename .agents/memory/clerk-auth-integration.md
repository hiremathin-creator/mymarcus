---
name: Clerk auth integration
description: Quirks and decisions from adding Clerk auth to the MyMarcus RAG app
---

# Clerk Auth Integration — MyMarcus

## clerkClient is not callable
`clerkClient` from `@clerk/express` is already a `ClerkClient` instance, not a factory.
- Wrong: `const clerk = await clerkClient(); clerk.users.deleteUser(id)`
- Right: `await clerkClient.users.deleteUser(id)`

**Why:** The `@clerk/express` package exports a pre-configured singleton. Calling it as a function gives TS error "ClerkClient has no call signatures."

## AuthedRequest type
Using `typeof import("express").default.request` as a type base is broken in Express 5 (TS2694).
Use a minimal intersection instead:
```ts
type AuthedRequest = { userId: string };
// then: (req as unknown as AuthedRequest).userId
```

**Why:** `express.default.request` doesn't resolve to the `Request` type via this pattern. The `as unknown as` cast already bypasses type safety, so the minimal type works fine.

## pnpm symlinks break after workspace restarts
After a workflow restart, `lib/integrations-openai-ai-server/node_modules/openai` symlink target (`node_modules/.pnpm/openai@6.37.0_zod@4.3.6/`) may be missing from the pnpm store. Fix by running `pnpm install` at workspace root.

**Why:** pnpm store entries can be garbage-collected or lost between container restarts when the lockfile/store drift.

## integrations-openai-ai-server has pre-existing type errors
The lib exports `.ts` source files directly (package.json `exports` → `./src/*.ts`), so TypeScript type-checks the source. That source has 4 errors (missing `@types/node`, p-retry AbortError API change). These are pre-existing — not related to auth work. Removed the lib from `artifacts/api-server/tsconfig.json` references as a workaround to prevent TS6305.

## Cookie-based auth
Clerk on web uses cookies (httpOnly session cookie), not Bearer tokens. Do NOT configure Authorization header flows for the frontend.

## @layer declaration order for Clerk + Tailwind CSS
Must declare the `clerk` layer before importing tailwindcss:
```css
@layer theme, base, clerk, components, utilities;
@import "tailwindcss";
```
Also requires `tailwindcss({ optimize: false })` in vite.config.ts.

## publishableKeyFromHost
Frontend must use `publishableKeyFromHost` from `@clerk/react/internal` to get the correct publishable key for the proxied domain in Replit's environment.

---
name: TanStack Query + Clerk auth pattern
description: How to handle Clerk JWT expiry and 401 races without gating queries on isSignedIn.
---

## DON'T gate with `enabled: isLoaded && !!isSignedIn`

Adding `useAuth()` to shared hooks (like `useDocumentFolders`) to gate queries causes:
1. Hook count changes when `useAuth` is added/removed → HMR triggers React hook-order violations → component crashes
2. During the crash, Clerk can't silently refresh its 60-second JWT
3. JWT expires → all requests return 401 → TanStack Query enters error state
4. `isSignedIn` may stay `false`/`undefined` in edge cases, permanently blocking queries

**Web auth is cookie-based**: `customFetch` in `lib/api-client-react` only adds Bearer headers when `_authTokenGetter` is set — which it never is for web. Cookies go automatically; no client-side gating needed.

## Correct pattern — fire unconditionally + auto-recover

**1. Exponential retryDelay in QueryClient (App.tsx):**
```ts
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 10000),
    },
  },
});
```
Gives Clerk 1–4s to silently refresh before each retry.

**2. ClerkQueryClientCacheInvalidator in App.tsx** — subscribes to Clerk auth events; when the user is still signed in and an event fires (silent token refresh), refetches all errored queries:
```ts
} else if (userId) {
  void qc.refetchQueries({ predicate: (q) => q.state.status === "error" });
}
```

**3. Generated hooks require `queryKey` in the `query` options (TanStack v5):**
```ts
useListFolderAssignments({ query: { queryKey } })  // queryKey required even without enabled
```

## Self-Contained Components
Move data-fetching hooks inside the component rather than passing data as props.
Eliminates prop-drilling timing issues and ensures fresh loading states.

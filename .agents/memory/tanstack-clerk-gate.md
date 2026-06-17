---
name: TanStack Query Clerk gate pattern
description: How to prevent 401 race conditions when queries fire before Clerk auth is ready; generated hook query option quirk.
---

## The Problem
When a React component mounts, TanStack Query fires immediately. If Clerk hasn't
initialized yet (isLoaded=false), the request goes out without a session cookie
and gets a 401. TanStack Query marks the query as errored and retries with
exponential backoff (1s, 2s, 4s delays). During this window, data is empty and
components show blank/empty state.

## The Fix
Gate every authenticated query with Clerk's `isLoaded && !!isSignedIn`:

```ts
import { useAuth } from "@clerk/react";
import { useListFolderAssignments, getListFolderAssignmentsQueryKey } from "@workspace/api-client-react";

const { isLoaded, isSignedIn } = useAuth();
const queryKey = getListFolderAssignmentsQueryKey();
const { data, isLoading } = useListFolderAssignments({
  query: { queryKey, enabled: isLoaded && !!isSignedIn },
});
```

**Why:** This prevents the initial 401 race entirely. Clerk restores session from
localStorage in <100ms, so the query fires almost immediately but only once auth
is confirmed.

## Generated Hook Quirk
Orval-generated hooks using TanStack Query v5 require `queryKey` in the `query`
options object even when passing `enabled`. Omitting it gives:
> Property 'queryKey' is missing in type '{ enabled: boolean; }' but required in type 'UseQueryOptions<...'

Always include `queryKey: getSomeQueryKey(args)` alongside `enabled`.

## Self-Contained Components
For components that display auth-gated data, move the data-fetching hooks inside
the component rather than passing data as props from a parent. This eliminates
prop-drilling timing issues and ensures the component always has fresh data with
correct loading states. Add a skeleton/spinner while `isLoading` is true.

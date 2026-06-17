---
name: Post-merge package installs
description: Task-agent merges that add packages to package.json don't auto-install them; manual pnpm install needed.
---

When a task agent merges code that adds new npm packages to a workspace's `package.json`, those packages are NOT automatically installed into `node_modules`. Vite will throw `Failed to resolve import "package-name"` errors on next startup.

**Why:** The merge only updates the file; `pnpm install` is a separate step that must be run explicitly.

**How to apply:** After any task-agent merge, if the app crashes with an import resolution error pointing to a package:
1. Check if the package is listed in `package.json` but missing from `node_modules`
2. Run `pnpm --filter @workspace/<name> add <package>@<version>` (or just `pnpm install` at root)
3. Restart the workflow — Vite will re-optimize deps on start

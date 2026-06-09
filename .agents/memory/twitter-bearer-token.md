---
name: Twitter Bearer Token handling
description: How Twitter bearer tokens must be stored and used in this project
---

# Twitter Bearer Token Usage

The bearer token must be stored and used in its **raw URL-encoded form** (with %2B, %3D, etc.).
Do NOT call `decodeURIComponent()` on `process.env.TWITTER_BEARER_TOKEN`.

**Why:** Twitter accepts percent-encoded bearer tokens in Authorization headers. The decoded form (with literal + and =) returns 401 Unauthorized. Raw form returns 200/402 correctly.

**How to apply:** Store the exact string the user pastes (with % encoding intact). The code in `scrapeTwitterByHandle` already uses `process.env.TWITTER_BEARER_TOKEN` directly — no decoding.

**Current status (June 2026):**
- App is properly attached to a Twitter Developer Project
- Twitter moved to pay-per-use credits; user has $25 credits — timeline reads work
- Both handle-based (By Handle tab) and URL-based oEmbed (By URL tab) are implemented
- Confirmed working: handle=naval, 5 tweets → status: ready, chunks: 1

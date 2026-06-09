---
name: Twitter Bearer Token handling
description: How Twitter bearer tokens must be stored and used in this project
---

# Twitter Bearer Token Usage

When the user pastes a Twitter bearer token that contains URL-encoded chars (%2B, %3D), use the RAW form (not URL-decoded) in the Authorization header.

**Why:** During testing, `raw → 402 CreditsDepleted` (auth OK) while `decoded → 401 Unauthorized`. Twitter accepts percent-encoded bearer tokens in Authorization headers.

**How to apply:** In `scrapeTwitterByHandle`, do NOT call `decodeURIComponent()` on `process.env.TWITTER_BEARER_TOKEN`. Store and use as-is.

**Current situation (June 2026):**
- The user has an app properly attached to a Twitter Developer Project (client_id: 1978165634...)
- Free tier gives 402 CreditsDepleted for timeline reads — requires Basic plan ($100/mo)
- The bearer token stored may be invalid (401) — user needs to regenerate it from the portal
- URL-based import via oEmbed (publish.twitter.com/oembed) works perfectly, no auth needed
- Both handle-based (By Handle tab) and URL-based (By URL tab) are implemented in TwitterUpload component

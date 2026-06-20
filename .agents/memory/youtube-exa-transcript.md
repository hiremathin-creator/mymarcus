---
name: YouTube transcript via Exa
description: Why Exa is used as primary YouTube transcript source and how the fallback chain works
---

## The rule
YouTube actively blocks ALL server-side requests from Replit's cloud IP range. This affects:
- `youtube-transcript` npm package (web-page scraping)
- YouTube Innertube API (`/youtubei/v1/player`) — returns "Sign in to confirm you're not a bot"
- YouTube timedtext API (`/api/timedtext`) — silently returns empty
- Third-party scrapers like youtubetranscript.com — also blocked

**Why:** YouTube's bot-detection is IP-range-based, not fingerprint-based. Cloud hosting provider IPs are blocklisted regardless of User-Agent or headers.

## The fix
Use **Exa content API** (`POST https://api.exa.ai/contents`) as the primary YouTube transcript fetcher. Exa's own crawlers are NOT on YouTube's blocklist and return full page text including the `## Transcript` section (tested confirmed: 12,997 chars for a 15-min video).

```
POST https://api.exa.ai/contents
{ ids: [youtubeUrl], text: true, livecrawl: "always" }
→ results[0].text  — full page text including transcript
→ results[0].title — video title
→ results[0].author — channel name
```

## Fallback chain in ingestion.ts
1. **Exa** (primary) — works reliably from cloud
2. **Innertube API** — blocked from cloud but kept for cases where Exa is down/rate-limited
3. **youtube-transcript package** — also blocked but kept as last code fallback
4. **Page metadata** (description scrape via oEmbed + HTML) — always works, indexes title+description with a note saying transcript unavailable

**How to apply:** Any future work on YouTube ingestion should keep Exa as path 1. If EXA_API_KEY is missing, the error is surfaced early and falls through to subsequent paths.

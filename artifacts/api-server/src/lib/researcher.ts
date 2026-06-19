import { logger } from "./logger";

export type ResearchResult = {
  url: string;
  type: "youtube" | "url" | "twitter";
  title: string;
  text?: string;
};

type ExaResult = { url: string; title?: string; text?: string };
type ExaResponse = { results?: ExaResult[] };

async function exaPost(path: string, body: Record<string, unknown>): Promise<ExaResponse> {
  const signal = AbortSignal.timeout(20_000);

  try {
    const res = await fetch(`https://proxy.replit.com/exa${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    if (res.ok) return (await res.json()) as ExaResponse;
    const text = await res.text();
    logger.warn({ status: res.status, body: text, path }, "Replit Exa proxy failed — falling back");
  } catch (err) {
    logger.warn({ err, path }, "Replit Exa proxy unreachable — falling back");
  }

  const apiKey = process.env.EXA_API_KEY;
  if (!apiKey) {
    logger.warn({ path }, "EXA_API_KEY not set — skipping query");
    return {};
  }

  try {
    const res = await fetch(`https://api.exa.ai${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      const text = await res.text();
      logger.warn({ status: res.status, body: text, path }, "Exa direct API failed");
      return {};
    }
    return (await res.json()) as ExaResponse;
  } catch (err) {
    logger.warn({ err, path }, "Exa direct API threw");
    return {};
  }
}

function toResults(raw: ExaResult[]): ResearchResult[] {
  return raw.map((r) => {
    const isYoutube = r.url.includes("youtube.com/watch") || r.url.includes("youtu.be/");
    const isTwitter = r.url.includes("twitter.com/") || r.url.includes("x.com/");
    return {
      url: r.url,
      type: (isYoutube ? "youtube" : isTwitter ? "twitter" : "url") as ResearchResult["type"],
      title: ((r.title ?? r.url) as string).slice(0, 120),
      text: r.text,
    };
  });
}

async function exaSearch(
  query: string,
  opts: {
    includeDomains?: string[];
    excludeDomains?: string[];
    numResults?: number;
    fetchContents?: boolean;
    autoprompt?: boolean;
    searchType?: "neural" | "keyword";
  } = {}
): Promise<ResearchResult[]> {
  const body: Record<string, unknown> = {
    query,
    type: opts.searchType ?? "neural",
    numResults: opts.numResults ?? 5,
    useAutoprompt: opts.autoprompt ?? false,
  };
  if (opts.includeDomains?.length) body.includeDomains = opts.includeDomains;
  if (opts.excludeDomains?.length) body.excludeDomains = opts.excludeDomains;
  if (opts.fetchContents) body.contents = { text: { maxCharacters: 8000 } };

  try {
    const data = await exaPost("/search", body);
    return toResults(data.results ?? []);
  } catch (err) {
    logger.warn({ err, query }, "exaSearch threw — skipping");
    return [];
  }
}

/**
 * Given a seed URL (e.g. Wikipedia or LinkedIn page for the person),
 * find semantically similar pages across the web.
 */
async function exaFindSimilar(
  url: string,
  opts: {
    numResults?: number;
    fetchContents?: boolean;
    excludeDomains?: string[];
  } = {}
): Promise<ResearchResult[]> {
  const body: Record<string, unknown> = {
    url,
    numResults: opts.numResults ?? 8,
    excludeSources: opts.excludeDomains,
  };
  if (opts.fetchContents) body.contents = { text: { maxCharacters: 8000 } };

  try {
    const data = await exaPost("/findSimilar", body);
    return toResults(data.results ?? []);
  } catch (err) {
    logger.warn({ err, url }, "exaFindSimilar threw — skipping");
    return [];
  }
}

/**
 * Research a person by name.
 *
 * @param name        The person's full name.
 * @param context     Optional disambiguation text (e.g. "DoorDash executive") to
 *                    anchor queries and avoid wrong-person matches.
 * @param contextUrl  Optional canonical URL (Wikipedia, LinkedIn, personal site)
 *                    picked during disambiguation — used as seed for findSimilar
 *                    to find related content the keyword queries might miss.
 */
export async function researchPerson(
  name: string,
  context?: string,
  contextUrl?: string
): Promise<ResearchResult[]> {
  const anchor = context ? `${name} ${context}` : `"${name}"`;
  const nonSocialDomains = ["youtube.com", "twitter.com", "x.com"];

  const queries: Promise<ResearchResult[]>[] = [
    // ── YouTube: interviews, talks, podcasts ─────────────────────────────────
    exaSearch(`${anchor} interview OR talk OR lecture`, {
      includeDomains: ["youtube.com"],
      numResults: 6,
      autoprompt: true,
    }),
    exaSearch(`${anchor} podcast`, {
      includeDomains: ["youtube.com"],
      numResults: 4,
    }),

    // ── Podcast appearances (non-YouTube) ────────────────────────────────────
    exaSearch(`${anchor} podcast episode guest`, {
      excludeDomains: nonSocialDomains,
      numResults: 5,
      autoprompt: true,
    }),

    // ── Bio / profile ─────────────────────────────────────────────────────────
    exaSearch(`${anchor} biography OR profile`, {
      excludeDomains: nonSocialDomains,
      numResults: 4,
      fetchContents: true,
    }),

    // ── News / media coverage ────────────────────────────────────────────────
    exaSearch(`${anchor} interview OR profile`, {
      includeDomains: [
        "techcrunch.com", "forbes.com", "wsj.com", "nytimes.com",
        "bloomberg.com", "ft.com", "inc.com", "fortune.com",
        "wired.com", "businessinsider.com", "theguardian.com",
        "cnbc.com", "reuters.com",
      ],
      numResults: 5,
      fetchContents: true,
    }),

    // ── Personal writing: blog, Substack, Medium ─────────────────────────────
    exaSearch(`${anchor}`, {
      includeDomains: ["substack.com", "medium.com"],
      numResults: 4,
      fetchContents: true,
    }),

    // ── Their own articles / essays anywhere ─────────────────────────────────
    exaSearch(`written by ${anchor} OR author "${name}"`, {
      excludeDomains: nonSocialDomains,
      numResults: 5,
      fetchContents: true,
      searchType: "keyword",
    }),

    // ── Twitter / X ──────────────────────────────────────────────────────────
    exaSearch(`${name}`, {
      includeDomains: ["twitter.com", "x.com"],
      numResults: 3,
    }),
  ];

  // If user picked a disambiguation URL, use findSimilar as a high-quality
  // additional source — it finds semantically related pages that keyword
  // queries miss (conference talks, lesser-known profiles, curated lists, etc.)
  if (contextUrl) {
    queries.push(
      exaFindSimilar(contextUrl, {
        numResults: 10,
        fetchContents: true,
        excludeDomains: ["twitter.com", "x.com"],
      })
    );
    // Also find YouTube content similar to their profile
    queries.push(
      exaFindSimilar(contextUrl, {
        numResults: 6,
        fetchContents: false,
      }).then(results => results.filter(r => r.type === "youtube"))
    );
  }

  const groups = await Promise.allSettled(queries);

  const seen = new Set<string>();
  const all: ResearchResult[] = [];
  for (const g of groups) {
    if (g.status !== "fulfilled") continue;
    for (const r of g.value) {
      if (!seen.has(r.url)) {
        seen.add(r.url);
        all.push(r);
      }
    }
  }

  logger.info({ name, context, contextUrl, count: all.length }, "Research results found");
  return all;
}

import { logger } from "./logger";

export type ResearchResult = {
  url: string;
  type: "youtube" | "url" | "twitter";
  title: string;
};

async function exaSearch(
  query: string,
  options: {
    includeDomains?: string[];
    excludeDomains?: string[];
    numResults?: number;
  }
): Promise<ResearchResult[]> {
  const apiKey = process.env.EXA_API_KEY;
  if (!apiKey) {
    logger.warn("EXA_API_KEY not set — skipping web research for query: " + query);
    return [];
  }

  const body: Record<string, unknown> = {
    query,
    type: "neural",
    numResults: options.numResults ?? 4,
  };
  if (options.includeDomains?.length) body.includeDomains = options.includeDomains;
  if (options.excludeDomains?.length) body.excludeDomains = options.excludeDomains;

  try {
    const res = await fetch("https://api.exa.ai/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      const text = await res.text();
      logger.warn({ status: res.status, body: text }, "Exa search request failed");
      return [];
    }

    const data = (await res.json()) as { results?: { url: string; title?: string }[] };
    return (data.results ?? []).map((r) => {
      const isYoutube = r.url.includes("youtube.com/watch") || r.url.includes("youtu.be/");
      const isTwitter = r.url.includes("twitter.com/") || r.url.includes("x.com/");
      const type: ResearchResult["type"] = isYoutube ? "youtube" : isTwitter ? "twitter" : "url";
      return {
        url: r.url,
        type,
        title: ((r.title ?? r.url) as string).slice(0, 120),
      };
    });
  } catch (err) {
    logger.warn({ err }, "Exa search threw — skipping");
    return [];
  }
}

export async function researchPerson(name: string): Promise<ResearchResult[]> {
  const [youtubeResults, bioResults, articleResults, twitterResults] = await Promise.all([
    exaSearch(`"${name}" interview OR talk OR lecture OR podcast`, {
      includeDomains: ["youtube.com"],
      numResults: 4,
    }),
    exaSearch(`"${name}" biography OR profile`, {
      excludeDomains: ["youtube.com", "twitter.com", "x.com"],
      numResults: 3,
    }),
    exaSearch(`"${name}" article OR essay OR writing`, {
      excludeDomains: ["youtube.com", "twitter.com", "x.com"],
      numResults: 3,
    }),
    exaSearch(`"${name}" site:twitter.com OR site:x.com`, {
      includeDomains: ["twitter.com", "x.com"],
      numResults: 2,
    }),
  ]);

  const seen = new Set<string>();
  const all: ResearchResult[] = [];
  for (const result of [...youtubeResults, ...bioResults, ...articleResults, ...twitterResults]) {
    if (!seen.has(result.url)) {
      seen.add(result.url);
      all.push(result);
    }
  }

  logger.info({ name, count: all.length }, "Research results found");
  return all;
}

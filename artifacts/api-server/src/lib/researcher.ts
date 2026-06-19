import { logger } from "./logger";

export type ResearchResult = {
  url: string;
  type: "youtube" | "url" | "twitter";
  title: string;
  text?: string;
};

async function exaPost(
  path: string,
  body: Record<string, unknown>
): Promise<{ results?: { url: string; title?: string; text?: string }[] }> {
  const signal = AbortSignal.timeout(15_000);

  try {
    const res = await fetch(`https://proxy.replit.com/exa${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    if (res.ok) {
      return (await res.json()) as { results?: { url: string; title?: string; text?: string }[] };
    }
    const text = await res.text();
    logger.warn({ status: res.status, body: text, path }, "Replit Exa proxy failed — falling back to direct API");
  } catch (err) {
    logger.warn({ err, path }, "Replit Exa proxy unreachable — falling back to direct API");
  }

  const apiKey = process.env.EXA_API_KEY;
  if (!apiKey) {
    logger.warn({ path }, "EXA_API_KEY not set and Replit proxy unavailable — skipping research query");
    return {};
  }

  const res = await fetch(`https://api.exa.ai${path}`, {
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
    logger.warn({ status: res.status, body: text, path }, "Exa direct API request failed");
    return {};
  }

  return (await res.json()) as { results?: { url: string; title?: string; text?: string }[] };
}

async function exaSearchWithContents(
  query: string,
  options: {
    includeDomains?: string[];
    excludeDomains?: string[];
    numResults?: number;
    fetchContents?: boolean;
  }
): Promise<ResearchResult[]> {
  const body: Record<string, unknown> = {
    query,
    type: "neural",
    numResults: options.numResults ?? 4,
  };
  if (options.includeDomains?.length) body.includeDomains = options.includeDomains;
  if (options.excludeDomains?.length) body.excludeDomains = options.excludeDomains;
  if (options.fetchContents) {
    body.contents = { text: { maxCharacters: 8000 } };
  }

  try {
    const data = await exaPost("/search", body);
    return (data.results ?? []).map((r) => {
      const isYoutube = r.url.includes("youtube.com/watch") || r.url.includes("youtu.be/");
      const isTwitter = r.url.includes("twitter.com/") || r.url.includes("x.com/");
      const type: ResearchResult["type"] = isYoutube ? "youtube" : isTwitter ? "twitter" : "url";
      return {
        url: r.url,
        type,
        title: ((r.title ?? r.url) as string).slice(0, 120),
        text: r.text,
      };
    });
  } catch (err) {
    logger.warn({ err, query }, "Exa search threw — skipping query");
    return [];
  }
}

/**
 * Research a person by name, optionally anchored with a context string
 * (e.g. "DoorDash executive, formerly at Square") to reduce name ambiguity.
 */
export async function researchPerson(name: string, context?: string): Promise<ResearchResult[]> {
  const anchor = context ? `${name} ${context}` : `"${name}"`;

  const [youtubeResults, bioResults, articleResults, twitterResults] = await Promise.all([
    exaSearchWithContents(`${anchor} interview OR talk OR lecture OR podcast`, {
      includeDomains: ["youtube.com"],
      numResults: 4,
      fetchContents: false,
    }),
    exaSearchWithContents(`${anchor} biography OR profile`, {
      excludeDomains: ["youtube.com", "twitter.com", "x.com"],
      numResults: 3,
      fetchContents: true,
    }),
    exaSearchWithContents(`${anchor} article OR essay OR writing`, {
      excludeDomains: ["youtube.com", "twitter.com", "x.com"],
      numResults: 3,
      fetchContents: true,
    }),
    exaSearchWithContents(`${anchor} site:twitter.com OR site:x.com`, {
      includeDomains: ["twitter.com", "x.com"],
      numResults: 2,
      fetchContents: false,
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

  logger.info({ name, context, count: all.length }, "Research results found");
  return all;
}

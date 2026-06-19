import { Router, type IRouter } from "express";
import { requireAuth } from "../middlewares/requireAuth";
import { logger } from "../lib/logger";
import { SearchPeopleBody } from "@workspace/api-zod";

const router: IRouter = Router();

type PersonCandidate = {
  title: string;
  description: string;
  url: string;
  domain: string;
};

async function searchPeopleCandidates(query: string): Promise<PersonCandidate[]> {
  const body = {
    query: `${query} person biography profile`,
    type: "neural",
    numResults: 5,
    excludeDomains: ["youtube.com", "twitter.com", "x.com"],
    contents: { text: { maxCharacters: 300 } },
  };

  const signal = AbortSignal.timeout(10_000);

  async function doFetch(url: string, headers: Record<string, string>): Promise<PersonCandidate[]> {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal,
    });
    if (!res.ok) {
      const text = await res.text();
      logger.warn({ status: res.status, body: text }, "People search request failed");
      return [];
    }
    const data = (await res.json()) as { results?: { url: string; title?: string; text?: string }[] };
    return (data.results ?? []).map((r) => {
      let domain = "";
      try {
        domain = new URL(r.url).hostname.replace(/^www\./, "");
      } catch {
        domain = r.url;
      }
      const description = ((r.text ?? "") as string).replace(/\s+/g, " ").trim().slice(0, 200);
      return {
        title: ((r.title ?? r.url) as string).slice(0, 120),
        description: description || domain,
        url: r.url,
        domain,
      };
    });
  }

  try {
    return await doFetch("https://proxy.replit.com/exa/search", {});
  } catch (proxyErr) {
    logger.warn({ err: proxyErr }, "Replit Exa proxy failed for people search — falling back to direct API");
    const apiKey = process.env.EXA_API_KEY;
    if (!apiKey) {
      logger.warn("EXA_API_KEY not set and proxy unavailable — returning empty candidates");
      return [];
    }
    try {
      return await doFetch("https://api.exa.ai/search", { "x-api-key": apiKey });
    } catch (err) {
      logger.warn({ err }, "Exa direct API also failed for people search");
      return [];
    }
  }
}

router.post("/people/search", requireAuth, async (req, res): Promise<void> => {
  const parsed = SearchPeopleBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const candidates = await searchPeopleCandidates(parsed.data.query);
  res.json(candidates);
});

export default router;

import { Router, type IRouter } from "express";
import { eq, sql, and, gte } from "drizzle-orm";
import {
  db,
  foldersTable,
  conversationsTable,
  messagesTable,
  mentorsTable,
} from "@workspace/db";
import { requireAuth } from "../middlewares/requireAuth";

const STOPWORDS = new Set([
  "a","about","above","after","again","against","all","am","an","and","any","are","aren't","as","at",
  "be","because","been","before","being","below","between","both","but","by",
  "can't","cannot","could","couldn't","did","didn't","do","does","doesn't","doing","don't","down","during",
  "each","few","for","from","further","get","got","had","hadn't","has","hasn't","have","haven't","having",
  "he","he'd","he'll","he's","her","here","here's","hers","herself","him","himself","his","how","how's",
  "i","i'd","i'll","i'm","i've","if","in","into","is","isn't","it","it's","its","itself",
  "let's","like","ll","me","more","most","mustn't","my","myself",
  "no","nor","not","of","off","on","once","only","or","other","ought","our","ours","ourselves","out","over","own",
  "re","s","same","shan't","she","she'd","she'll","she's","should","shouldn't","so","some","such",
  "t","than","that","that's","the","their","theirs","them","themselves","then","there","there's","these","they",
  "they'd","they'll","they're","they've","this","those","through","to","too","under","until","up","us","ve",
  "very","was","wasn't","we","we'd","we'll","we're","we've","were","weren't","what","what's","when","when's",
  "where","where's","which","while","who","who's","whom","why","why's","will","with","won't","would","wouldn't",
  "you","you'd","you'll","you're","you've","your","yours","yourself","yourselves",
  "also","just","can","may","might","now","one","two","three","use","used","using","want","tell","know",
  "think","make","much","many","thing","things","said","say","way","well","even","really","see","look",
  "need","talk","ask","give","come","go","find","help","work","time","good","new","first","last","long",
  "great","little","own","right","high","old","part","large","next","early","young","important","few",
  "public","bad","same","able",

  // Generic conversation meta-words (high-frequency, zero thematic signal)
  // These appear in virtually every sentence and tell you nothing about the topic.
  "question","questions","answer","answers","point","points","example","examples",
  "interesting","different","approach","approaches","kind","sort","type","types",
  "lot","lots","bit","stuff","something","anything","nothing","everything",
  "someone","anyone","everyone","nobody","somebody","everybody",
  "maybe","perhaps","probably","definitely","certainly","obviously","basically",
  "actually","essentially","generally","typically","usually","often","sometimes",
  "always","never","still","already","yet","back","around","though","although",
  "however","therefore","since","unless","whether","either","neither",
  "mean","means","meant","quite","pretty","simply","clearly","exactly",
  "sense","matter","matters","whole","entire","specific","particular",
  "certain","various","several","across","within","without","along","toward",
  "versus","via","per",

  // Founder/investor conversation filler
  // Terms that saturate every transcript in this domain and carry no discriminative
  // thematic signal — i.e. knowing someone said "startup" tells you nothing about
  // *which* startup topic they were discussing.
  "startup","startups","company","companies","founder","founders","investor","investors",
  "idea","ideas","story","stories","conversation","conversations","discussion","discussions",
  "meeting","meetings","call","calls","feedback","advice","update","updates",
  "pitch","pitches","space","spaces",
]);

const BIGRAM_MIN_COUNT = 2;
// Suppress a unigram when a bigram that contains it covers this fraction of its occurrences.
// 0.8 = "mostly covered" — at least 80% of the word's appearances are inside that phrase.
const BIGRAM_COVERAGE_THRESHOLD = 0.8;
// Multiply the effective ranking score of a multi-word phrase by this factor so that
// meaningful phrases (e.g. "venture capital") outrank their component single words (e.g.
// "capital") even when the raw bigram frequency is somewhat lower.
const PHRASE_SCORE_MULTIPLIER = 2.2;

function isContentWord(w: string): boolean {
  return w.length >= 3 && !STOPWORDS.has(w) && !/^\d+$/.test(w);
}

function extractTopTopics(messages: string[], topN = 20): { term: string; count: number }[] {
  const unigramFreq = new Map<string, number>();
  const bigramFreq = new Map<string, number>();

  for (const text of messages) {
    // Produce one clean token per original word — preserving original adjacency.
    // Do NOT filter stopwords here; we need them to detect real adjacency.
    const rawTokens = text
      .toLowerCase()
      .replace(/[^a-z0-9'\s-]/g, " ")
      .split(/\s+/)
      .map(t => t.replace(/^['-]+|['-]+$/g, ""));

    // Unigrams: count every content word
    for (const word of rawTokens) {
      if (isContentWord(word)) {
        unigramFreq.set(word, (unigramFreq.get(word) ?? 0) + 1);
      }
    }

    // Bigrams: only when tokens[i] and tokens[i+1] are BOTH content words
    // AND they are truly adjacent in the original text (no stopword collapsing).
    for (let i = 0; i < rawTokens.length - 1; i++) {
      const w1 = rawTokens[i];
      const w2 = rawTokens[i + 1];
      if (isContentWord(w1) && isContentWord(w2)) {
        const bigram = `${w1} ${w2}`;
        bigramFreq.set(bigram, (bigramFreq.get(bigram) ?? 0) + 1);
      }
    }
  }

  // Collect bigrams that meet the minimum frequency threshold
  const promotedBigrams = Array.from(bigramFreq.entries()).filter(
    ([, c]) => c >= BIGRAM_MIN_COUNT
  );

  // For each promoted bigram, compute what fraction of each constituent word's
  // occurrences it accounts for. Track the maximum ratio per unigram.
  const unigramCoverage = new Map<string, number>();
  for (const [bigram, bigramCount] of promotedBigrams) {
    const [w1, w2] = bigram.split(" ");
    for (const word of [w1, w2]) {
      const uniCount = unigramFreq.get(word) ?? 0;
      if (uniCount > 0) {
        const ratio = bigramCount / uniCount;
        const prev = unigramCoverage.get(word) ?? 0;
        if (ratio > prev) unigramCoverage.set(word, ratio);
      }
    }
  }

  // Combine: promoted bigrams + unigrams not dominated by any bigram
  // Score = raw count × multiplier for phrases, raw count × 1 for single words.
  // This ensures "venture capital" (count=5, score=11) beats "capital" (count=8, score=8)
  // even when coverage didn't fully suppress the unigram.
  const all: { term: string; count: number; score: number }[] = [];

  for (const [term, count] of promotedBigrams) {
    all.push({ term, count, score: count * PHRASE_SCORE_MULTIPLIER });
  }

  for (const [term, count] of unigramFreq.entries()) {
    const coverage = unigramCoverage.get(term) ?? 0;
    if (coverage < BIGRAM_COVERAGE_THRESHOLD) {
      all.push({ term, count, score: count });
    }
  }

  return all
    .sort((a, b) => b.score - a.score)
    .slice(0, topN)
    .map(({ term, count }) => ({ term, count }));
}

const router: IRouter = Router();

type AuthedRequest = { userId: string };

router.get("/analytics", requireAuth, async (req, res): Promise<void> => {
  const userId = (req as unknown as AuthedRequest).userId;

  const sinceRaw = req.query.since as string | undefined;
  const sinceDate = sinceRaw ? new Date(sinceRaw) : null;

  const [mentor] = await db
    .select({ id: mentorsTable.id })
    .from(mentorsTable)
    .where(eq(mentorsTable.userId, userId))
    .limit(1);

  if (!mentor) {
    res.json({
      topPeople: [],
      recentQuestions: [],
      totalConversations: 0,
      totalDocuments: 0,
    });
    return;
  }

  const mentorId = mentor.id;

  // Build date filter fragment used in raw SQL blocks
  const sinceFilter = sinceDate
    ? sql` AND c.created_at >= ${sinceDate.toISOString()}`
    : sql``;

  const sinceMessageFilter = sinceDate
    ? sql` AND m.created_at >= ${sinceDate.toISOString()}`
    : sql``;

  // Top people: ranked by docCount desc, then convCount desc.
  // convCount = distinct conversations that cited at least one document assigned to this folder.
  const topPeopleResult = await db.execute(sql`
    SELECT
      f.id AS folder_id,
      f.name,
      COUNT(DISTINCT dfa.document_id)::int AS doc_count,
      COUNT(DISTINCT CASE WHEN d.status = 'ready' THEN dfa.document_id END)::int AS ready_count,
      COUNT(DISTINCT c.id)::int AS conv_count
    FROM ${foldersTable} f
    LEFT JOIN document_folder_assignments dfa
      ON dfa.folder_id = f.id AND dfa.user_id = ${userId}
    LEFT JOIN documents d
      ON d.id = dfa.document_id
    LEFT JOIN ${messagesTable} m
      ON m.role = 'assistant'
      AND EXISTS (
        SELECT 1
        FROM jsonb_array_elements(m.sources) AS elem
        WHERE (elem->>'documentId')::int = dfa.document_id
      )
    LEFT JOIN ${conversationsTable} c
      ON c.id = m.conversation_id AND c.mentor_id = ${mentorId}
      ${sinceFilter}
    WHERE f.user_id = ${userId}
    GROUP BY f.id, f.name
    ORDER BY doc_count DESC, conv_count DESC
  `);

  // Most popular questions: group by exact question text, rank by ask count desc.
  // Include the most recent conversation link for each unique question.
  // Also collect distinct people (folders) whose documents were cited as sources
  // in the assistant reply within that most-recent conversation.
  const popularQuestionsResult = await db.execute(sql`
    SELECT
      m.content,
      (ARRAY_AGG(c.id ORDER BY m.created_at DESC))[1] AS conversation_id,
      (ARRAY_AGG(c.title ORDER BY m.created_at DESC))[1] AS conversation_title,
      MAX(m.created_at) AS last_asked_at,
      COUNT(*)::int AS ask_count,
      (
        SELECT COALESCE(
          JSON_AGG(DISTINCT JSONB_BUILD_OBJECT('folderId', f.id, 'name', f.name))
            FILTER (WHERE f.id IS NOT NULL),
          '[]'::json
        )
        FROM ${messagesTable} am
        JOIN ${conversationsTable} ac ON ac.id = am.conversation_id AND ac.mentor_id = ${mentorId}
        CROSS JOIN LATERAL JSONB_ARRAY_ELEMENTS(am.sources) AS src
        JOIN document_folder_assignments dfa
          ON dfa.document_id = (src->>'documentId')::int
          AND dfa.user_id = ${userId}
        JOIN ${foldersTable} f ON f.id = dfa.folder_id
        WHERE am.role = 'assistant'
          AND am.conversation_id = (ARRAY_AGG(c.id ORDER BY m.created_at DESC))[1]
      ) AS people
    FROM ${messagesTable} m
    JOIN ${conversationsTable} c ON c.id = m.conversation_id AND c.mentor_id = ${mentorId}
    WHERE m.role = 'user'
    ${sinceMessageFilter}
    GROUP BY m.content
    ORDER BY ask_count DESC, last_asked_at DESC
    LIMIT 20
  `);

  // All user messages for topic extraction
  const userMessagesResult = sinceDate
    ? await db.execute(sql`
        SELECT m.content FROM ${messagesTable} m
        JOIN ${conversationsTable} c ON c.id = m.conversation_id AND c.mentor_id = ${mentorId}
        WHERE m.role = 'user' AND m.created_at >= ${sinceDate.toISOString()}
      `)
    : await db.execute(sql`
        SELECT m.content FROM ${messagesTable} m
        JOIN ${conversationsTable} c ON c.id = m.conversation_id AND c.mentor_id = ${mentorId}
        WHERE m.role = 'user'
      `);

  // Summary totals
  const convTotalResult = sinceDate
    ? await db.execute(sql`
        SELECT COUNT(*)::int AS total FROM ${conversationsTable}
        WHERE mentor_id = ${mentorId} AND created_at >= ${sinceDate.toISOString()}
      `)
    : await db.execute(sql`
        SELECT COUNT(*)::int AS total FROM ${conversationsTable} WHERE mentor_id = ${mentorId}
      `);

  const docTotalResult = sinceDate
    ? await db.execute(sql`
        SELECT COUNT(*)::int AS total FROM documents
        WHERE mentor_id = ${mentorId} AND created_at >= ${sinceDate.toISOString()}
      `)
    : await db.execute(sql`
        SELECT COUNT(*)::int AS total FROM documents WHERE mentor_id = ${mentorId}
      `);

  // Daily bucket: conversations per day within the selected range
  const activityByDayResult = sinceDate
    ? await db.execute(sql`
        SELECT
          TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date,
          COUNT(*)::int AS conversation_count
        FROM ${conversationsTable}
        WHERE mentor_id = ${mentorId} AND created_at >= ${sinceDate.toISOString()}
        GROUP BY date
        ORDER BY date ASC
      `)
    : await db.execute(sql`
        SELECT
          TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date,
          COUNT(*)::int AS conversation_count
        FROM ${conversationsTable}
        WHERE mentor_id = ${mentorId}
        GROUP BY date
        ORDER BY date ASC
      `);

  type PersonRow = { folder_id: number; name: string; doc_count: number; ready_count: number; conv_count: number };
  type PersonBadge = { folderId: number; name: string };
  type QuestionRow = { content: string; conversation_id: number; conversation_title: string; last_asked_at: string; ask_count: number; people: PersonBadge[] | null };
  type TotalRow = { total: number };
  type MessageRow = { content: string };
  type ActivityDayRow = { date: string; conversation_count: number };

  const topPeopleRows = topPeopleResult.rows as PersonRow[];
  const popularQuestionsRows = popularQuestionsResult.rows as QuestionRow[];
  const convTotal = (convTotalResult.rows as TotalRow[])[0]?.total ?? 0;
  const docTotal = (docTotalResult.rows as TotalRow[])[0]?.total ?? 0;
  const userMessages = (userMessagesResult.rows as MessageRow[]).map(r => r.content);
  const topTopics = extractTopTopics(userMessages);
  const activityByDayRows = activityByDayResult.rows as ActivityDayRow[];

  res.json({
    topPeople: topPeopleRows.map(r => ({
      folderId: r.folder_id,
      name: r.name,
      docCount: r.doc_count,
      readyCount: r.ready_count,
      convCount: r.conv_count,
    })),
    recentQuestions: popularQuestionsRows.map(r => ({
      content: r.content,
      conversationId: r.conversation_id,
      conversationTitle: r.conversation_title,
      createdAt: r.last_asked_at,
      askCount: r.ask_count,
      people: r.people ?? [],
    })),
    topTopics,
    totalConversations: convTotal,
    totalDocuments: docTotal,
    activityByDay: activityByDayRows.map(r => ({
      date: r.date,
      conversationCount: r.conversation_count,
    })),
  });
});

export default router;

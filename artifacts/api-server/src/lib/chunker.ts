const CHUNK_SIZE = 800;
const CHUNK_OVERLAP = 100;

export function chunkText(text: string): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= CHUNK_SIZE) return [cleaned];

  const chunks: string[] = [];
  let start = 0;

  while (start < cleaned.length) {
    const end = Math.min(start + CHUNK_SIZE, cleaned.length);
    let chunkEnd = end;

    if (end < cleaned.length) {
      const lastSpace = cleaned.lastIndexOf(" ", end);
      if (lastSpace > start + CHUNK_SIZE / 2) {
        chunkEnd = lastSpace;
      }
    }

    chunks.push(cleaned.slice(start, chunkEnd).trim());
    const nextStart = chunkEnd - CHUNK_OVERLAP;
    start = Math.max(start + 1, nextStart);
  }

  return chunks.filter((c) => c.length > 50);
}

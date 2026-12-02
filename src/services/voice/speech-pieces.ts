/**
 * An answer cut into pieces a server voice reads in one request: at sentence
 * ends, then clause ends, then (only for a clause still too long) at a word.
 * The pieces are fetched one ahead of the one playing, so the cuts are not
 * heard as pauses. Pure.
 */
const SENTENCE_END = /(?<=[.!?])\s+/;
const CLAUSE_END = /(?<=[,;:])\s+/;

function pack(parts: string[], max: number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const p of parts) {
    if (!cur) {
      cur = p;
    } else if (cur.length + 1 + p.length <= max) {
      cur = `${cur} ${p}`;
    } else {
      out.push(cur);
      cur = p;
    }
  }
  if (cur) {
    out.push(cur);
  }
  return out;
}

function words(text: string, max: number): string[] {
  // A single "word" longer than max (a long URL) is cut where it stands.
  const parts = text
    .split(/\s+/)
    .flatMap(w => (w.length <= max ? [w] : (w.match(new RegExp(`.{1,${max}}`, 'g')) ?? [])));
  return pack(parts, max);
}

export function splitForSpeech(text: string, max: number): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) {
    return [];
  }
  const pieces = clean
    .split(SENTENCE_END)
    .flatMap(s =>
      s.length <= max
        ? [s]
        : s.split(CLAUSE_END).flatMap(c => (c.length <= max ? [c] : words(c, max)))
    );
  return pack(pieces, max);
}

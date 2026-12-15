/**
 * Passages: the link between what a reader sees on the article page and the
 * markdown it came from.
 *
 * "Change this" on the reading page starts from rendered text (the paragraphs
 * on screen, or a selection) and has to end at an exact range of the stored
 * markdown. Rendered blocks carry no source positions, and a second markdown
 * splitter can never be trusted to number blocks the way the renderer does,
 * so nothing here depends on counting. Each rendered block is matched to a
 * passage by its words. A miss costs nothing (the block is skipped); a wrong
 * hit is visible, because the author sees the passage and the change before
 * anything is saved.
 */

export interface Passage {
  /** Offsets into the markdown, end exclusive. */
  start: number;
  end: number;
  text: string;
}

export interface PassageRange {
  start: number;
  end: number;
}

const FENCE = /^ {0,3}(```+|~~~+)/;

/**
 * The markdown split at blank lines into top-level passages. A fenced block
 * (code, chart, diagram, closed section) stays whole even when it holds
 * blank lines.
 */
export function splitPassages(markdown: string): Passage[] {
  const passages: Passage[] = [];
  const lines = markdown.split('\n');
  let offset = 0;
  let start = -1;
  let end = -1;
  let fence: string | null = null;

  const close = () => {
    if (start >= 0) {
      passages.push({ start, end, text: markdown.slice(start, end) });
    }
    start = -1;
  };

  for (const line of lines) {
    const lineEnd = offset + line.length;
    const marker = line.match(FENCE)?.[1];
    if (fence) {
      end = lineEnd;
      if (
        marker &&
        marker[0] === fence[0] &&
        marker.length >= fence.length &&
        !line.replace(FENCE, '').trim()
      ) {
        fence = null;
      }
    } else if (line.trim() === '') {
      close();
    } else {
      if (start < 0) {
        start = offset;
      }
      end = lineEnd;
      if (marker) {
        fence = marker;
      }
    }
    offset = lineEnd + 1;
  }
  close();
  return passages;
}

/** Letters and digits only, lower case: what survives rendering unchanged. */
export function wordsOf(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

/** Enough of a block's words to tell it from its neighbours. */
const PROBE = 48;
/** Below this a block (a "1.", a lone number) says too little to match on. */
const MIN_PROBE = 12;

/**
 * The markdown range covering the passages these rendered blocks came from:
 * from the first passage any of them matches to the last. `null` when none
 * match (a chart or a diagram has no words of its own in the source).
 */
export function locatePassages(markdown: string, renderedBlocks: string[]): PassageRange | null {
  const passages = splitPassages(markdown);
  const words = passages.map(p => wordsOf(p.text));
  let first = -1;
  let last = -1;

  for (const block of renderedBlocks) {
    const all = wordsOf(block);
    if (all.length < MIN_PROBE) {
      continue;
    }
    const probe = all.slice(0, PROBE);
    const hits = words.reduce<number[]>(
      (found, w, i) => (w.includes(probe) ? [...found, i] : found),
      []
    );
    // The same words twice in one article: no way to tell which was meant.
    if (hits.length !== 1) {
      continue;
    }
    first = first < 0 ? hits[0] : Math.min(first, hits[0]);
    last = Math.max(last, hits[0]);
  }

  if (first < 0) {
    return null;
  }
  return { start: passages[first].start, end: passages[last].end };
}

/**
 * The range narrowed to at most `limit` characters by dropping whole passages
 * from the end, so a tall screen cannot send more than the model reads.
 */
export function clampRange(markdown: string, range: PassageRange, limit: number): PassageRange {
  if (range.end - range.start <= limit) {
    return range;
  }
  const inside = splitPassages(markdown).filter(p => p.start >= range.start && p.end <= range.end);
  let end = inside[0]?.end ?? range.end;
  for (const p of inside) {
    if (p.end - range.start > limit) {
      break;
    }
    end = p.end;
  }
  return { start: range.start, end };
}

/** The markdown with the range replaced; `null` when the text there has changed since. */
export function replaceRange(
  markdown: string,
  range: PassageRange,
  before: string,
  after: string
): string | null {
  if (markdown.slice(range.start, range.end) !== before) {
    return null;
  }
  return markdown.slice(0, range.start) + after.trim() + markdown.slice(range.end);
}

export interface NarrowedChange {
  /** Offsets into `before`, end exclusive: the passages that differ. */
  start: number;
  end: number;
  before: string;
  after: string;
}

/**
 * A change to a screenful usually touches one paragraph. This drops the
 * passages that came back identical from both ends, so the author is shown
 * (and only ever saves) the part that differs. An insertion or a removal keeps
 * one unchanged neighbour, so there is always text on both sides to compare
 * and the blank lines around it stay as they were. `null` when nothing changed.
 */
export function narrowChange(before: string, after: string): NarrowedChange | null {
  const b = splitPassages(before);
  const a = splitPassages(after);
  let head = 0;
  while (head < b.length && head < a.length && b[head].text === a[head].text) {
    head++;
  }
  if (head === b.length && head === a.length) {
    return null;
  }
  let tail = 0;
  while (
    tail < b.length - head &&
    tail < a.length - head &&
    b[b.length - 1 - tail].text === a[a.length - 1 - tail].text
  ) {
    tail++;
  }
  if (b.length - head - tail === 0 || a.length - head - tail === 0) {
    if (head > 0) {
      head--;
    } else if (tail > 0) {
      tail--;
    }
  }
  const lastB = b.length - 1 - tail;
  const lastA = a.length - 1 - tail;
  if (head > lastB || head > lastA) {
    return { start: 0, end: before.length, before, after };
  }
  const start = b[head].start;
  const end = b[lastB].end;
  return {
    start,
    end,
    before: before.slice(start, end),
    after: after.slice(a[head].start, a[lastA].end),
  };
}

import { describe, expect, it } from 'vitest';
import {
  clampRange,
  locatePassages,
  narrowChange,
  replaceRange,
  splitPassages,
  wordsOf,
} from '@/lib/longform/passages';

const BODY = `An explanation used to be the **expensive** part of an education.

## Degrees are proof, but slow

A degree is a [proxy](https://example.org): a stand-in for ability.

\`\`\`chart
kind: line

series A: x=1, y=2
\`\`\`

- Recall beats rereading for long-term memory.
- Spacing beats cramming every single time.

The same words appear in this closing paragraph twice over.

The same words appear in this closing paragraph twice over.`;

describe('splitPassages', () => {
  it('splits at blank lines and keeps a fenced block whole across its blank lines', () => {
    const passages = splitPassages(BODY);
    expect(passages).toHaveLength(7);
    expect(passages[3].text.startsWith('```chart')).toBe(true);
    expect(passages[3].text.endsWith('```')).toBe(true);
    for (const p of passages) {
      expect(BODY.slice(p.start, p.end)).toBe(p.text);
    }
  });
});

describe('locatePassages', () => {
  it('finds the markdown a rendered block came from, through its markup', () => {
    const rendered = 'A degree is a proxy: a stand-in for ability.';
    const range = locatePassages(BODY, [rendered])!;
    expect(BODY.slice(range.start, range.end)).toBe(
      'A degree is a [proxy](https://example.org): a stand-in for ability.'
    );
  });

  it('covers from the first matched block to the last', () => {
    const range = locatePassages(BODY, [
      'Degrees are proof, but slow',
      'Recall beats rereading for long-term memory.\nSpacing beats cramming every single time.',
    ])!;
    const text = BODY.slice(range.start, range.end);
    expect(text.startsWith('## Degrees')).toBe(true);
    expect(text.endsWith('every single time.')).toBe(true);
  });

  it('refuses to guess between two passages with the same words', () => {
    expect(
      locatePassages(BODY, ['The same words appear in this closing paragraph twice over.'])
    ).toBeNull();
  });

  it('skips a block with too few words to tell apart, and one that is not in the article', () => {
    expect(locatePassages(BODY, ['1.', 'A sentence that the article never contained.'])).toBeNull();
  });
});

describe('clampRange', () => {
  it('drops whole passages from the end to fit the limit', () => {
    const passages = splitPassages(BODY);
    const all = { start: passages[0].start, end: passages[6].end };
    const clamped = clampRange(BODY, all, passages[1].end + 5);
    expect(clamped).toEqual({ start: passages[0].start, end: passages[1].end });
  });
});

describe('replaceRange', () => {
  const [, heading] = splitPassages(BODY);

  it('replaces exactly the range', () => {
    const next = replaceRange(BODY, heading, heading.text, '## Degrees are proof\n')!;
    expect(next).toContain('\n\n## Degrees are proof\n\nA degree is a');
    expect(next).not.toContain('but slow');
  });

  it('answers null when the text there is no longer what the change was made from', () => {
    expect(replaceRange(BODY, heading, '## Something else', 'x')).toBeNull();
  });
});

describe('wordsOf', () => {
  it('keeps what survives rendering: letters and digits, any script', () => {
    expect(wordsOf('**Zürich** — 2 Drittel, [см.](x)')).toBe('zürich2drittelсм');
  });
});

describe('narrowChange', () => {
  const before = 'One stays.\n\nTwo is soft.\n\nThree stays.';

  it('keeps only the passage that differs', () => {
    const change = narrowChange(before, 'One stays.\n\nTwo is firm.\n\nThree stays.')!;
    expect(change.before).toBe('Two is soft.');
    expect(change.after).toBe('Two is firm.');
    expect(before.slice(change.start, change.end)).toBe('Two is soft.');
  });

  it('shows an insertion next to the unchanged passage before it', () => {
    const change = narrowChange(before, 'One stays.\n\nTwo is soft.\n\nNew.\n\nThree stays.')!;
    expect(change.before).toBe('Two is soft.');
    expect(change.after).toBe('Two is soft.\n\nNew.');
  });

  it('shows a removal next to an unchanged neighbour', () => {
    const change = narrowChange(before, 'Two is soft.\n\nThree stays.')!;
    expect(change.before).toBe('One stays.\n\nTwo is soft.');
    expect(change.after).toBe('Two is soft.');
  });

  it('answers null when nothing changed', () => {
    expect(narrowChange(before, before)).toBeNull();
  });

  it('applies back onto the original to give exactly the new text', () => {
    const after = 'Zero.\n\nOne stays.\n\nTwo is firm.\n\nThree stays.';
    const change = narrowChange(before, after)!;
    expect(before.slice(0, change.start) + change.after + before.slice(change.end)).toBe(after);
  });
});

import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/browser', () => ({ default: {} }));

import { replacesSomething, wordCount } from '@/services/articles/versions';
import { trimTurns } from '@/services/cat/writing-discuss';

describe('keeping the version a save replaces', () => {
  const stored = { title: 'Title', body: 'One two three.' };

  it('keeps it when the text or the title is about to differ', () => {
    expect(replacesSomething(stored, { title: 'Title', body: 'One two.' })).toBe(true);
    expect(replacesSomething(stored, { title: 'New title', body: stored.body })).toBe(true);
  });

  it('keeps nothing when the save changes neither', () => {
    expect(replacesSomething(stored, { ...stored })).toBe(false);
  });

  it('keeps nothing when there was no text to lose', () => {
    expect(replacesSomething(null, stored)).toBe(false);
    expect(replacesSomething({ title: 'Title', body: '  ' }, stored)).toBe(false);
  });

  it('counts words', () => {
    expect(wordCount('')).toBe(0);
    expect(wordCount('  one\ntwo   three ')).toBe(3);
  });
});

describe('the talk sent to the model', () => {
  it('drops empty turns, trims long ones and keeps only the latest', () => {
    const turns = Array.from({ length: 20 }, (_, i) => ({
      role: i % 2 ? ('assistant' as const) : ('user' as const),
      content: i === 19 ? 'x'.repeat(5000) : `turn ${i}`,
    }));
    const trimmed = trimTurns([{ role: 'user', content: '   ' }, ...turns]);
    expect(trimmed).toHaveLength(12);
    expect(trimmed[0].content).toBe('turn 8');
    expect(trimmed[11].content).toHaveLength(2000);
  });
});

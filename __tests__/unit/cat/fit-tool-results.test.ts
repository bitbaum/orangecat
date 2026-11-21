import { describe, expect, it } from 'vitest';
import { fitToolResults } from '@/services/cat/fit-tool-results';
import type { ToolAugmentedMessage } from '@/services/cat/tool-use-types';

const size = (ms: ToolAugmentedMessage[]) =>
  ms.reduce((n, m) => n + String(m.content ?? '').length, 0);
const page = (n: number, c = 'x') => c.repeat(n);
const turn = (pages: number[]): ToolAugmentedMessage[] => [
  { role: 'system', content: page(2000, 's') },
  { role: 'user', content: 'What happened in the news today?' },
  ...pages.map(
    (n, i) => ({ role: 'tool', tool_call_id: `t${i}`, content: page(n) }) as ToolAugmentedMessage
  ),
];

describe('tool results cut to fit the free Groq link (live, 2026-11-15)', () => {
  it('leaves a prompt that already fits untouched', () => {
    const ms = turn([500]);
    expect(fitToolResults(ms, m => size(m) < 10_000)).toBe(ms);
  });

  it('cuts the longest page reads, never the system prompt or the question', () => {
    const ms = turn([9000, 9000, 800]);
    const got = fitToolResults(ms, m => size(m) < 12_000);
    expect(size(got)).toBeLessThan(12_000);
    expect(got[0].content).toBe(ms[0].content);
    expect(got[1].content).toBe(ms[1].content);
    expect(String(got[2].content)).toMatch(/cut to fit this model\]$/);
    expect(ms[2].content).toBe(page(9000));
  });

  it('stops at the floor when nothing more can be cut', () => {
    const got = fitToolResults(turn([9000]), () => false);
    expect(String(got[2].content).length).toBeGreaterThanOrEqual(600);
  });

  it('a turn with no tool results is returned as it was', () => {
    const ms = turn([]);
    expect(fitToolResults(ms, () => false)).toBe(ms);
  });
});

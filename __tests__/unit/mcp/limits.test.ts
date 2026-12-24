/** A program that asks too often is stopped before a tool runs, and told for how long. */
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/services/ai/sendMessage', () => ({ sendAiMessage: vi.fn() }));

import { rateLimitHeaders } from '@/lib/rate-limit';
import { plannerLimit, slowDown, toolsCalled } from '@/services/mcp/limits';

const calling = (...names: string[]) =>
  new Request('https://x.test/api/mcp', {
    method: 'POST',
    body: JSON.stringify(names.map(name => ({ method: 'tools/call', params: { name } }))),
  });

async function allowed(name: string, person: string): Promise<number> {
  for (let n = 0; n < 200; n++) {
    if (await plannerLimit(calling(name), person)) {
      return n;
    }
  }
  return Infinity;
}

describe('how often a program may ask', () => {
  it('reads the names of the tools and nothing it cannot read', () => {
    expect(toolsCalled({ method: 'tools/call', params: { name: 'a' } })).toEqual(['a']);
    expect(toolsCalled([null, { method: 'tools/list' }, 3])).toEqual([]);
  });

  it('stops the agenda per person, and says when to come back', async () => {
    expect(await allowed('orangecat_agenda', 'p1')).toBe(30);
    const stopped = await plannerLimit(calling('orangecat_agenda'), 'p1');
    expect(stopped?.success).toBe(false);
    if (stopped) {
      const wait = Number(new Headers(rateLimitHeaders(stopped)).get('retry-after'));
      expect(wait).toBeGreaterThan(0);
      expect(wait).toBeLessThanOrEqual(300);
      expect(slowDown(stopped)).toContain('Ask again in');
    }
    // Somebody else is not held up by it, and neither is another question.
    expect(await plannerLimit(calling('orangecat_agenda'), 'p2')).toBeNull();
    expect(await plannerLimit(calling('orangecat_job'), 'p1')).toBeNull();
  });

  it('counts writes, and leaves a body it cannot read to the server', async () => {
    expect(await allowed('orangecat_add_todo', 'p3')).toBeLessThan(200);
    const broken = new Request('https://x.test', { method: 'POST', body: '{' });
    expect(await plannerLimit(broken, 'p3')).toBeNull();
    // The server reads the same request after this.
    const asked = calling('orangecat_job');
    await plannerLimit(asked, 'p3');
    expect(asked.bodyUsed).toBe(false);
  });
});

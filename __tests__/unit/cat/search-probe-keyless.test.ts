import { describe, expect, it, vi } from 'vitest';

vi.mock('@bitbaum/ai-kit/web', async orig => ({
  ...((await orig()) as object),
  webSearch: async () => ({
    status: 'found',
    provider: 'wikipedia',
    query: 'orangecat',
    results: [{ title: 'x', url: 'https://en.wikipedia.org/wiki/X', snippet: '' }],
    attempts: [
      { provider: 'searxng', outcome: 'failed', failure: { kind: 'http', status: 502 } },
      { provider: 'gdelt', outcome: 'empty' },
      { provider: 'wikipedia', outcome: 'results', count: 1 },
    ],
  }),
}));

import { probeWeb } from '@/services/cat/health-probes';

describe('the search probe (dogfooded 2026-11-15)', () => {
  it('does not call Wikipedia answering "search working", and says what failed', async () => {
    process.env.SEARXNG_URL = 'http://searx.invalid';
    const r = await probeWeb();
    expect(r.reachable).toBe(false);
    expect(r.detail).toMatch(/Only the keyless fallback \(wikipedia\) answered/);
    expect(r.detail).toMatch(/searxng/);
  });
});

/**
 * Circuit breaker for the Cat provider chain — dead links are skipped for a
 * TTL, but pruning may NEVER empty a chain (retrying dead links beats
 * refusing to try, which is the "Cat is never unavailable" invariant).
 */
import {
  isLinkDown,
  markLinkDown,
  markLinkServed,
  pruneDownLinks,
  resetLinkHealth,
} from '@/services/ai/link-health';

const CHAIN = [
  { provider: 'groq', model: 'llama-3.3-70b-versatile' },
  { provider: 'openrouter', model: 'a:free' },
  { provider: 'openrouter', model: 'b:free' },
];

describe('link-health', () => {
  beforeEach(() => {
    resetLinkHealth();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('marks a link down and prunes it from the chain', () => {
    markLinkDown('groq', 'llama-3.3-70b-versatile');
    expect(isLinkDown('groq', 'llama-3.3-70b-versatile')).toBe(true);
    const pruned = pruneDownLinks(CHAIN, l => l);
    expect(pruned.map(l => l.provider)).toEqual(['openrouter', 'openrouter']);
  });

  it('a failure sits out 30 seconds, then the link is asked again', () => {
    markLinkDown('groq', 'llama-3.3-70b-versatile', new Error('upstream 502'));
    vi.advanceTimersByTime(29_000);
    expect(isLinkDown('groq', 'llama-3.3-70b-versatile')).toBe(true);
    vi.advanceTimersByTime(2_000);
    expect(isLinkDown('groq', 'llama-3.3-70b-versatile')).toBe(false);
    expect(pruneDownLinks(CHAIN, l => l)).toHaveLength(3);
  });

  it('failures in a row sit out longer each time, and an answer forgives them', () => {
    const fail = () => markLinkDown('groq', 'llama-3.3-70b-versatile', new Error('upstream 502'));
    fail();
    vi.advanceTimersByTime(31_000);
    fail();
    // The second in a row: a minute, not thirty seconds.
    vi.advanceTimersByTime(31_000);
    expect(isLinkDown('groq', 'llama-3.3-70b-versatile')).toBe(true);
    vi.advanceTimersByTime(30_000);
    expect(isLinkDown('groq', 'llama-3.3-70b-versatile')).toBe(false);

    markLinkServed('groq', 'llama-3.3-70b-versatile');
    fail();
    vi.advanceTimersByTime(31_000);
    expect(isLinkDown('groq', 'llama-3.3-70b-versatile')).toBe(false);
  });

  it('a spent free day keeps the link out far longer than a minute', () => {
    // Mid-morning UTC: the day's reset is hours away.
    vi.setSystemTime(new Date('2026-06-01T10:00:00Z'));
    const spent = Object.assign(
      new Error('Rate limit exceeded: free-models-per-day. Add credits to unlock more.'),
      { statusCode: 429 }
    );
    markLinkDown('openrouter', 'a:free', spent);
    vi.advanceTimersByTime(10 * 60_000);
    expect(isLinkDown('openrouter', 'a:free')).toBe(true);
  });

  it('never prunes to an empty chain — all-down returns the original', () => {
    for (const l of CHAIN) {
      markLinkDown(l.provider, l.model);
    }
    expect(pruneDownLinks(CHAIN, l => l)).toEqual(CHAIN);
  });

  it('same model id under different providers is tracked separately', () => {
    markLinkDown('openrouter', 'a:free');
    expect(isLinkDown('together', 'a:free')).toBe(false);
  });
});

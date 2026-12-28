/**
 * Whose key a live call runs on: the person's own, at a provider that can
 * hold a call, and never the shared pool's.
 */
import { describe, expect, it } from 'vitest';
import { liveCallOffer, pickLiveCallKey } from '@/services/voice/live-call-key';

const SECRET = 'xai-the-persons-own-key';

describe('the key for a live call', () => {
  it('is the first saved key of a provider that can hold a call', () => {
    const key = pickLiveCallKey([
      { provider: 'groq', key: 'gsk_1' },
      { provider: 'openrouter', key: 'sk-or-1' },
      { provider: 'openai', key: 'sk-1' },
      { provider: 'xai', key: SECRET },
    ]);
    expect(key).toEqual({ provider: 'openai', key: 'sk-1', baseUrl: 'https://api.openai.com/v1' });
    expect(pickLiveCallKey([{ provider: 'xai', key: SECRET }])?.baseUrl).toBe(
      'https://api.x.ai/v1'
    );
  });

  it('is none without such a key: the pool pays for no call', () => {
    expect(pickLiveCallKey([])).toBeNull();
    expect(
      pickLiveCallKey([
        { provider: 'groq', key: 'gsk_1' },
        { provider: 'anthropic', key: 'sk-ant-1' },
        { provider: 'openrouter', key: 'sk-or-1' },
      ])
    ).toBeNull();
  });

  it('is not a key that stays on Loki: there is no secret here to trade for a call', () => {
    expect(pickLiveCallKey([{ provider: 'xai', key: '', lokiActorId: 'actor-1' }])).toBeNull();
    expect(
      pickLiveCallKey([
        { provider: 'xai', key: '', lokiActorId: 'actor-1' },
        { provider: 'openai', key: 'sk-1' },
      ])?.provider
    ).toBe('openai');
  });
});

describe('what a page may know about the call', () => {
  it('names the provider and its price, and never holds the key', () => {
    const offer = liveCallOffer(pickLiveCallKey([{ provider: 'xai', key: SECRET }]));
    expect(offer).toEqual({
      available: true,
      provider: 'xai',
      providerName: 'xAI',
      centsPerMinute: 8,
    });
    expect(JSON.stringify(offer)).not.toContain(SECRET);
  });

  it('says by use where the provider has no price a minute', () => {
    const offer = liveCallOffer(pickLiveCallKey([{ provider: 'openai', key: 'sk-1' }]));
    expect(offer.providerName).toBe('OpenAI');
    expect(offer.centsPerMinute).toBeNull();
  });

  it('offers nothing without a key', () => {
    expect(liveCallOffer(null)).toEqual({
      available: false,
      provider: null,
      providerName: null,
      centsPerMinute: null,
    });
  });
});

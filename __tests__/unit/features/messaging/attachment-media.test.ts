/**
 * What a model is given of a message's photos and voice notes, and whose key
 * hears a voice note.
 */
import {
  mediaNote,
  ownSpeechChain,
  withMediaNote,
} from '@/features/messaging/server/attachment-media';
import { spokenTo } from '@/features/messaging/lib/named-bots';
import { carriesImages } from '@/services/ai/platform-providers';
import { catRecord, plainReply } from '@/services/mentions/cat-think';

describe('whose key hears a voice note', () => {
  it('the first saved key with a speech endpoint, Groq or OpenAI, carried as the person’s own', () => {
    const own = ownSpeechChain([
      { provider: 'anthropic', key: 'sk-ant' },
      { provider: 'openai', key: 'sk-oa' },
      { provider: 'groq', key: 'gsk' },
    ]);
    expect(own?.chain[0].provider.baseUrl).toBe('https://api.openai.com/v1');
    expect(own?.chain[0].provider.byok).toBe(true);
    expect(own?.env[own.chain[0].provider.keyEnv]).toBe('sk-oa');
  });

  it('no speech endpoint among the keys: the shared key, on the allowance', () => {
    expect(ownSpeechChain([{ provider: 'anthropic', key: 'sk-ant' }])).toBeNull();
    expect(ownSpeechChain([{ provider: 'groq', key: '' }])).toBeNull();
  });
});

describe('what a model reads of a file', () => {
  it('a voice note reads as its words and length', () => {
    expect(
      mediaNote({ kind: 'audio', name: 'v.m4a', duration_ms: 12_000, transcript: 'Hello there' })
    ).toBe('[Voice message 0:12: "Hello there"]');
    expect(mediaNote({ kind: 'audio', name: 'v.m4a', duration_ms: null, transcript: null })).toBe(
      '[Voice message, not transcribed]'
    );
    expect(mediaNote({ kind: 'image', name: 'p.jpg', duration_ms: null, transcript: null })).toBe(
      '[Photo]'
    );
  });

  it('a line keeps its words and adds the note under them', () => {
    expect(withMediaNote('look', '[Photo]')).toBe('look\n[Photo]');
    expect(withMediaNote('', '[Photo]')).toBe('[Photo]');
    expect(withMediaNote('just words', undefined)).toBe('just words');
  });
});

describe('a voice message spoken to someone', () => {
  const named = [{ name: 'Cat' }, { name: 'Legal Eagle' }, { name: 'Harrison' }];
  it('counts the name it opens with, a greeting before it allowed', () => {
    expect(spokenTo('Harrison, what do you think?', named)).toEqual([{ name: 'Harrison' }]);
    expect(spokenTo('Hey Cat. Is this right?', named)).toEqual([{ name: 'Cat' }]);
    expect(spokenTo('legal eagle is that a deadline', named)).toEqual([{ name: 'Legal Eagle' }]);
  });

  it('a name said in passing is talking about someone, not to them', () => {
    expect(spokenTo('I told Harrison yesterday', named)).toEqual([]);
    expect(spokenTo('Cats are great', named)).toEqual([]);
    expect(spokenTo('', named)).toEqual([]);
  });
});

describe('the free models and photos', () => {
  it('a turn with an image part is one only a seeing model may take', () => {
    expect(carriesImages([{ content: 'hi' }])).toBe(false);
    expect(
      carriesImages([
        {
          content: [
            { type: 'text', text: 'hi' },
            { type: 'image_url', image_url: { url: 'data:' } },
          ],
        },
      ] as never)
    ).toBe(true);
  });
});

describe('the Cat in Messages', () => {
  it('is a bot turn with a short answer and no price', () => {
    const record = catRecord('cat-id');
    expect(record.user_id).toBe('cat-id');
    expect(record.pricing_model).toBe('free');
    expect(record.max_tokens_per_response).toBeLessThanOrEqual(1000);
  });

  it('an answer in the old JSON shape is unwrapped, anything else is the answer', () => {
    expect(plainReply('{"reply":"Hi."}')).toBe('Hi.');
    expect(plainReply('  Hi. ')).toBe('Hi.');
    expect(plainReply('{not json')).toBe('{not json');
  });
});

describe('bots answering each other', () => {
  it('is off unless the deployment switches it on', async () => {
    const { botsMayTalk } = await import('@/config/messages-bots');
    expect(botsMayTalk({})).toBe(false);
    expect(botsMayTalk({ MESSAGES_BOTS_TALK: '1' })).toBe(true);
  });

  it('a bot hands the next line to the bots it names, never itself, within the turns left', async () => {
    const { nextInRound } = await import('@/features/messaging/server/bot-answer');
    const a = { userId: 'a', name: 'Ada' };
    const b = { userId: 'b', name: 'Bob' };
    expect(nextInRound('@Bob what do you think? @Ada', a, [a, b], 3)).toEqual([b]);
    expect(nextInRound('@Bob over to you', a, [a, b], 0)).toEqual([]);
  });
});

describe('a bot picked from the @ menu', () => {
  it('is called while its handle is still in the words sent, once', async () => {
    const { calledIn } = await import('@/features/messaging/lib/named-bots');
    const picked = new Map([
      ['LegalEagle', 'a1'],
      ['Ada', 'a2'],
    ]);
    expect(calledIn(picked, '@LegalEagle is this a deadline? @legaleagle')).toEqual(['a1']);
    expect(calledIn(picked, 'never mind')).toEqual([]);
    // "@Adam" is somebody else, not "@Ada".
    expect(calledIn(picked, 'ask @Adam')).toEqual([]);
    expect(calledIn(picked, 'ask @Ada, then @LegalEagle')).toEqual(['a1', 'a2']);
  });
});

describe('the @ menu in a conversation', () => {
  it('offers its members, never the viewer or the Cat, a bot by its name', async () => {
    const { memberSuggestions } = await import('@/features/messaging/lib/named-bots');
    const members = [
      { user_id: 'me', username: 'me', name: 'Me', avatar_url: null },
      { user_id: 'h', username: 'harrison', name: 'Harrison', avatar_url: null },
      { user_id: 'c', username: 'cat', name: 'Cat', avatar_url: null, is_agent: true },
      { user_id: 's', username: 'seat_abc', name: 'Legal Eagle', avatar_url: null, is_agent: true },
      { user_id: 'gone', username: 'gone', name: 'Gone', avatar_url: null, is_active: false },
    ];
    const isCat = (u: string | null) => u === 'cat';
    const all = memberSuggestions(members, 'me', '', isCat);
    expect(all.map(r => r.username)).toEqual(['harrison', 'LegalEagle']);
    expect(all[1].isAgent).toBe(true);
    expect(memberSuggestions(members, 'me', 'leg', isCat).map(r => r.id)).toEqual(['s']);
  });
});

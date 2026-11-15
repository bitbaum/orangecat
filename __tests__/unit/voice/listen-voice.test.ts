/**
 * Listen under a Cat answer did nothing (owner, 2026-11-15). It made no
 * network call at all: the only voice was the browser's own, and where that
 * has no voice installed (headless Chromium reports zero voices and fails
 * with `synthesis-failed`) the press was silent and nothing said why. These pin the fix: Listen reads in a server
 * voice (/api/voice/speak), and falls back to the browser's voice when the
 * server cannot speak, so a press is never silent.
 */
import { POST } from '@/app/api/voice/speak/route';
import { classifyListenFailure } from '@/services/voice/listen-failure';
import { splitForSpeech } from '@/services/voice/speech-pieces';
import { createListenSpeaker } from '@/services/voice/listen-speaker';
import { LISTEN_VOICE } from '@/config/listen-voice';

const { synth, limits } = vi.hoisted(() => ({
  synth: { speak: vi.fn(() => Promise.resolve()), cancel: vi.fn() },
  limits: { listen: vi.fn() },
}));

vi.mock('@bitbaum/chatkit', async importOriginal => ({
  ...(await importOriginal<typeof import('@bitbaum/chatkit')>()),
  createSynthSpeaker: () => synth,
}));

// The suite's next/server stand-in has no constructor; the route answers with bytes.
vi.mock('next/server', () => ({ NextResponse: class extends Response {} }));

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/services/ai/vendor-spend-cap', () => ({
  reservePlatformCall: vi.fn(() => Promise.resolve()),
  VendorCapReached: class extends Error {},
}));

vi.mock('@/lib/api/withAuth', () => ({
  withAuth:
    (handler: (req: unknown) => Promise<unknown>) =>
    (req: unknown): Promise<unknown> =>
      handler(Object.assign(req as object, { user: { id: 'test-user' }, supabase: {} })),
}));

vi.mock('@/lib/rate-limit', () => ({
  rateLimitListen: limits.listen,
  createRateLimitResponse: () => ({ status: 429 }),
  applyRateLimitHeaders: (response: unknown) => response,
}));

vi.mock('@/lib/api/standardResponse', () => ({
  apiBadRequest: (error: string) => ({ status: 400, error }),
  apiError: (error: string, code: string, status: number, details: unknown) => ({
    status,
    code,
    error,
    details,
  }),
}));

describe('splitForSpeech', () => {
  it('keeps a short answer whole and cuts a long one at sentence ends', () => {
    expect(splitForSpeech('17 times 23 is 391.', 200)).toEqual(['17 times 23 is 391.']);
    const long = 'One sentence here. Another sentence there. A third one.';
    expect(splitForSpeech(long, 25)).toEqual([
      'One sentence here.',
      'Another sentence there.',
      'A third one.',
    ]);
  });

  it('never hands the vendor a piece over the limit', () => {
    const text = `${'word '.repeat(120)}${'x'.repeat(450)}`;
    const pieces = splitForSpeech(text, LISTEN_VOICE.maxChars);
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces.every(p => p.length <= LISTEN_VOICE.maxChars)).toBe(true);
    expect(pieces.join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''));
  });

  it('gives nothing to read for blank text', () => {
    expect(splitForSpeech('  \n ', 200)).toEqual([]);
  });
});

describe('classifyListenFailure', () => {
  it('names the usual refusals', () => {
    expect(classifyListenFailure(400, '{"error":{"code":"model_terms_required"}}')).toBe('terms');
    expect(classifyListenFailure(401, '')).toBe('bad-key');
    expect(classifyListenFailure(429, '')).toBe('limit');
    expect(classifyListenFailure(503, '')).toBe('vendor-down');
    expect(classifyListenFailure(400, 'nope')).toBe('unknown');
  });
});

describe('POST /api/voice/speak', () => {
  const realFetch = global.fetch;
  const realKey = process.env.GROQ_API_KEY;
  const req = (body: unknown) =>
    ({ json: async () => body, signal: new AbortController().signal }) as never;

  beforeEach(() => {
    process.env.GROQ_API_KEY = 'test-groq-key';
    limits.listen.mockResolvedValue({ success: true });
  });
  afterEach(() => {
    global.fetch = realFetch;
    if (realKey === undefined) {
      delete process.env.GROQ_API_KEY;
    } else {
      process.env.GROQ_API_KEY = realKey;
    }
  });

  it('returns the audio for a piece of text', async () => {
    const fetchMock = vi.fn(
      async () => new Response(new Uint8Array([82, 73, 70, 70]), { status: 200 })
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    const res = (await POST(req({ text: '17 times 23 is 391.' }), {} as never)) as Response;
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/wav');
    expect((await res.arrayBuffer()).byteLength).toBe(4);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/audio\/speech$/);
    expect(JSON.parse(init.body as string)).toMatchObject({
      input: '17 times 23 is 391.',
      voice: LISTEN_VOICE.voice,
      response_format: 'wav',
    });
  });

  it('says there is no key with a 503 instead of failing silently', async () => {
    delete process.env.GROQ_API_KEY;
    const res = (await POST(req({ text: 'hi' }), {} as never)) as {
      status: number;
      details: unknown;
    };
    expect(res.status).toBe(503);
    expect(res.details).toEqual({ reason: 'no-key' });
  });

  it('passes on why Groq refused, with where to fix the terms', async () => {
    global.fetch = vi.fn(
      async () => new Response('{"error":{"code":"model_terms_required"}}', { status: 400 })
    ) as unknown as typeof fetch;
    const res = (await POST(req({ text: 'hi' }), {} as never)) as {
      status: number;
      details: unknown;
    };
    expect(res.status).toBe(502);
    expect(res.details).toEqual({ reason: 'terms', fix: LISTEN_VOICE.termsUrl });
  });

  it('refuses an empty or oversized piece', async () => {
    expect(((await POST(req({ text: ' ' }), {} as never)) as { status: number }).status).toBe(400);
    const big = 'a'.repeat(LISTEN_VOICE.maxRequestChars + 1);
    expect(((await POST(req({ text: big }), {} as never)) as { status: number }).status).toBe(400);
  });
});

describe('createListenSpeaker', () => {
  const g = globalThis as unknown as { window?: unknown };
  const played: number[] = [];

  class FakeAudioContext {
    destination = {};
    resume = vi.fn(() => Promise.resolve());
    decodeAudioData = vi.fn(async (b: ArrayBuffer) => ({ length: b.byteLength }));
    createBufferSource() {
      const s = {
        buffer: null as { length: number } | null,
        onended: null as null | (() => void),
        connect: vi.fn(),
        stop: vi.fn(),
        start: () => {
          played.push(s.buffer?.length ?? -1);
          setTimeout(() => s.onended?.(), 0);
        },
      };
      return s;
    }
  }

  beforeEach(() => {
    played.length = 0;
    synth.speak.mockClear();
    g.window = { AudioContext: FakeAudioContext };
  });
  afterEach(() => {
    delete g.window;
  });

  it('reads in the server voice, piece by piece', async () => {
    const fetchImpl = vi.fn(async () => new Response(new Uint8Array(7), { status: 200 }));
    const speaker = createListenSpeaker({ fetchImpl: fetchImpl as unknown as typeof fetch });
    await speaker.speak('The answer is 391. That is seventeen times twenty three.');
    expect(fetchImpl).toHaveBeenCalledWith(LISTEN_VOICE.route, expect.anything());
    expect(played).toEqual([7]);
    expect(synth.speak).not.toHaveBeenCalled();
  });

  it("falls back to the browser's voice when the server refuses, and stops asking", async () => {
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 503 }));
    const speaker = createListenSpeaker({ fetchImpl: fetchImpl as unknown as typeof fetch });
    await speaker.speak('The answer is 391.');
    expect(synth.speak).toHaveBeenCalledWith('The answer is 391.');
    await speaker.speak('Read this too.');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(synth.speak).toHaveBeenLastCalledWith('Read this too.');
  });

  it("uses the browser's voice where there is no audio context", async () => {
    g.window = {};
    const fetchImpl = vi.fn();
    const speaker = createListenSpeaker({ fetchImpl: fetchImpl as unknown as typeof fetch });
    await speaker.speak('The answer is 391.');
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(synth.speak).toHaveBeenCalledWith('The answer is 391.');
  });

  it("keeps German on the browser's voice (the server voice is English only)", async () => {
    const fetchImpl = vi.fn();
    const speaker = createListenSpeaker({ fetchImpl: fetchImpl as unknown as typeof fetch });
    const de = 'Das ist nicht die Antwort, und ich bin auch nicht sicher, ob das stimmt.';
    await speaker.speak(de);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(synth.speak).toHaveBeenCalledWith(de);
  });
});

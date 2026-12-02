/**
 * Loki → OrangeCat: a message from the person's linked Telegram chat.
 *
 * The door is the signature and its age. Nothing about the message is read,
 * stored or answered before both hold: an unsigned call, a call signed with
 * another secret, and a replay of a real call after five minutes are all
 * refused, and only a fresh, correctly signed body reaches the service.
 */
import { createHmac } from 'crypto';

const SECRET = 'x'.repeat(40);
const ACTOR = '11111111-1111-4111-8111-111111111111';

const receive = vi.hoisted(() => vi.fn());
const run = vi.hoisted(() => vi.fn(async () => ({ claimed: 1, answered: 1, failed: 0 })));
const deferred = vi.hoisted(() => [] as Array<() => unknown>);

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: ResponseInit) =>
      new Response(JSON.stringify(body), {
        ...init,
        headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
      }),
  },
  after: (fn: () => unknown) => {
    deferred.push(fn);
  },
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }));
vi.mock('@/services/mentions/worker', () => ({ runCatMentions: run }));
vi.mock('@/services/loki/telegram-inbound', async importOriginal => ({
  ...(await importOriginal<typeof import('@/services/loki/telegram-inbound')>()),
  receiveTelegramMessage: receive,
}));

import { POST } from '@/app/api/integrations/loki/telegram-inbound/route';
import {
  isFreshIssuedAt,
  readSignedLokiBody,
  verifyLokiSignature,
} from '@/services/loki/signed-inbound';
import { telegramInboundSchema } from '@/services/loki/telegram-inbound';

function sign(body: string, secret = SECRET): string {
  return 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
}

function call(body: unknown, signature?: string | null) {
  const raw = JSON.stringify(body);
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const sig = signature === undefined ? sign(raw) : signature;
  if (sig) {
    headers['x-loki-signature'] = sig;
  }
  return POST(
    new Request('https://orangecat.test/api/integrations/loki/telegram-inbound', {
      method: 'POST',
      headers,
      body: raw,
    })
  );
}

const message = (over: Record<string, unknown> = {}) => ({
  actorId: ACTOR,
  text: 'what is on tomorrow?',
  images: [],
  telegramMessageId: 4242,
  issuedAt: new Date().toISOString(),
  ...over,
});

beforeEach(() => {
  process.env.ORANGECAT_WEBHOOK_SECRET = SECRET;
  receive.mockReset();
  run.mockClear();
  deferred.length = 0;
});

describe('POST /api/integrations/loki/telegram-inbound', () => {
  it('refuses an unsigned call before reading it', async () => {
    const res = await call(message(), null);
    expect(res.status).toBe(401);
    expect(receive).not.toHaveBeenCalled();
  });

  it('refuses a call signed with another secret', async () => {
    const raw = JSON.stringify(message());
    const res = await call(message(), sign(raw, 'y'.repeat(40)));
    expect(res.status).toBe(401);
    expect(receive).not.toHaveBeenCalled();
  });

  it('refuses a correctly signed call older than five minutes (a replay)', async () => {
    const stale = new Date(Date.now() - 6 * 60 * 1000).toISOString();
    const res = await call(message({ issuedAt: stale }));
    expect(res.status).toBe(401);
    expect(receive).not.toHaveBeenCalled();
  });

  it('is unavailable, not open, when the rail has no secret', async () => {
    delete process.env.ORANGECAT_WEBHOOK_SECRET;
    const res = await call(message());
    expect(res.status).toBe(503);
    expect(receive).not.toHaveBeenCalled();
  });

  it('refuses a message with neither words nor a photo', async () => {
    const res = await call(message({ text: '  ' }));
    expect(res.status).toBe(400);
    expect(receive).not.toHaveBeenCalled();
  });

  it('stores a fresh signed message, answers 202 with the conversation, and runs the Cat after', async () => {
    receive.mockResolvedValue({
      ok: true,
      conversationId: 'conv-1',
      messageId: 'msg-1',
      duplicate: false,
    });
    const res = await call(message());
    expect(res.status).toBe(202);
    const json = await res.json();
    expect(json.data).toEqual({ conversationId: 'conv-1', messageId: 'msg-1' });
    expect(receive).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ actorId: ACTOR, text: 'what is on tomorrow?' })
    );
    expect(deferred).toHaveLength(1);
    await deferred[0]!();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('a retried message is not answered twice', async () => {
    receive.mockResolvedValue({ ok: true, conversationId: 'c', messageId: 'm', duplicate: true });
    const res = await call(message());
    expect(res.status).toBe(202);
    expect(deferred).toHaveLength(0);
  });

  it('says why, in one line, when the message cannot be stored', async () => {
    receive.mockResolvedValue({
      ok: false,
      code: 'unknown_actor',
      message: 'OrangeCat does not know the account this Loki account is connected to.',
    });
    const res = await call(message());
    expect(res.status).toBe(404);
    expect((await res.json()).error.message).toMatch(/does not know the account/);
  });
});

describe('the Loki rail check', () => {
  it('accepts sha256=<hex> and bare <hex>, and nothing else', () => {
    const raw = '{"a":1}';
    expect(verifyLokiSignature(raw, sign(raw), SECRET)).toBe(true);
    expect(verifyLokiSignature(raw, sign(raw).slice(7), SECRET)).toBe(true);
    expect(verifyLokiSignature(raw + ' ', sign(raw), SECRET)).toBe(false);
    expect(verifyLokiSignature(raw, null, SECRET)).toBe(false);
    expect(verifyLokiSignature(raw, 'sha256=zz', SECRET)).toBe(false);
  });

  it('a request is fresh for five minutes either side, and never without a date', () => {
    const now = Date.parse('2026-11-24T12:00:00Z');
    expect(isFreshIssuedAt('2026-11-24T11:56:00Z', now)).toBe(true);
    expect(isFreshIssuedAt('2026-11-24T12:04:00Z', now)).toBe(true);
    expect(isFreshIssuedAt('2026-11-24T11:54:00Z', now)).toBe(false);
    expect(isFreshIssuedAt('not a date', now)).toBe(false);
  });

  it('a photo must be one the Cat chat takes', () => {
    const raw = JSON.stringify(
      message({ text: '', images: [{ mediaType: 'image/jpeg', base64: 'not base64!' }] })
    );
    const read = readSignedLokiBody(raw, sign(raw), telegramInboundSchema, { secret: SECRET });
    expect(read.ok).toBe(false);
    const good = JSON.stringify(
      message({ text: '', images: [{ mediaType: 'image/jpeg', base64: '/9j/4AAQ' }] })
    );
    expect(readSignedLokiBody(good, sign(good), telegramInboundSchema, { secret: SECRET }).ok).toBe(
      true
    );
  });
});

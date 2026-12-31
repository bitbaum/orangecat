/**
 * Telling outside the app: when a step is due, that each step of each item is
 * sent once however often and however overlapping the timer runs, that what
 * waited before the release is never told, and that several things due
 * together are one email.
 */
import { dueStep, runNeedsYouTelling } from '@/domain/needs-you/tell';
import { forgetTellingStart } from '@/domain/needs-you/start';
import type { NeedsYouItem } from '@/domain/needs-you/types';
import { MemoryDb, clientOf } from './memory-db';

const sendNotificationEmail = vi.hoisted(() => vi.fn(async () => ({ sent: true })));
const createNotification = vi.hoisted(() => vi.fn(async () => ({ success: true })));

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/services/notifications/emailService', () => ({
  NotificationEmailService: class {
    sendNotificationEmail = sendNotificationEmail;
  },
}));
vi.mock('@/lib/services/notifications', () => ({
  NotificationService: class {
    createNotification = createNotification;
  },
}));
vi.mock('@/services/planner/waiting', () => ({ readWaiting: vi.fn(async () => []) }));
vi.mock('@/services/planner/zone', () => ({
  FALLBACK_ZONE: 'Europe/Zurich',
  plannerZone: vi.fn(async () => 'Europe/Zurich'),
}));
vi.mock('@/services/currency/format-for-user.server', () => ({
  formatBtcForUser: vi.fn(async (_db: unknown, _user: string, btc: number) => `${btc} BTC`),
}));

const SELLER = 'user-seller';
const BUYER = 'user-buyer';
const STARTED = new Date('2027-01-01T00:00:00Z');
const HOUR = 3600_000;
const at = (iso: string) => new Date(iso);

const item = (over: Partial<NeedsYouItem>): NeedsYouItem => ({
  key: 'claim:pi-1',
  kind: 'claim',
  group: 'waiting',
  text: 'Anna says they paid CHF 20',
  since: '2027-01-05T10:00:00Z',
  action: { label: 'It arrived', href: '/requests' },
  ...over,
});

describe('dueStep', () => {
  it('tells a claim at once by email alone, and reminds once a day later with the bell', () => {
    const claim = item({});
    expect(dueStep(claim, at('2027-01-05T10:01:00Z'), STARTED)).toEqual({
      step: 'first',
      bell: false,
      mail: true,
    });
    expect(dueStep(claim, at('2027-01-06T10:01:00Z'), STARTED)).toEqual({
      step: 'again',
      bell: true,
      mail: true,
    });
    // Later it is still "again": the ledger is what keeps it from being sent twice.
    expect(dueStep(claim, at('2027-01-20T10:01:00Z'), STARTED)?.step).toBe('again');
  });

  it('waits three hours before a message is mailed, and two days before the reminder', () => {
    const message = item({ key: 'message:c-1:x', kind: 'message' });
    expect(dueStep(message, at('2027-01-05T12:59:00Z'), STARTED)).toBeNull();
    expect(dueStep(message, at('2027-01-05T13:00:00Z'), STARTED)?.step).toBe('first');
    expect(dueStep(message, at('2027-01-07T10:00:00Z'), STARTED)?.step).toBe('again');
  });

  it('reminds of a booking request once and never again', () => {
    const request = item({ key: 'booking_request:b-1', kind: 'booking_request' });
    expect(dueStep(request, at('2027-01-05T20:00:00Z'), STARTED)).toBeNull();
    expect(dueStep(request, at('2027-01-06T10:00:00Z'), STARTED)?.step).toBe('first');
    expect(dueStep(request, at('2027-01-30T10:00:00Z'), STARTED)?.step).toBe('first');
  });

  it('never tells what was already waiting when telling began', () => {
    const old = item({ since: '2026-12-20T10:00:00Z' });
    expect(dueStep(old, at('2027-01-01T00:10:00Z'), STARTED)).toBeNull();
    expect(dueStep(old, at('2027-02-01T00:00:00Z'), STARTED)).toBeNull();
  });

  it('tells nothing for kinds that only live on Home', () => {
    for (const kind of ['draft', 'source', 'match', 'question', 'quiet', 'no_picture'] as const) {
      expect(
        dueStep(item({ kind, key: `${kind}:1` }), at('2027-03-01T00:00:00Z'), STARTED)
      ).toBeNull();
    }
  });

  it('reminds the day before an event by mail, and two hours before without mail', () => {
    const event = item({
      key: 'event:ev-1:2027-01-10T18:00:00Z',
      kind: 'event',
      group: 'soon',
      at: '2027-01-10T18:00:00Z',
    });
    expect(dueStep(event, at('2027-01-09T17:00:00Z'), STARTED)).toBeNull();
    expect(dueStep(event, at('2027-01-09T18:30:00Z'), STARTED)).toEqual({
      step: 'day',
      bell: true,
      mail: true,
    });
    expect(dueStep(event, at('2027-01-10T16:30:00Z'), STARTED)).toEqual({
      step: 'soon',
      bell: true,
      mail: false,
    });
    expect(dueStep(event, at('2027-01-10T18:00:01Z'), STARTED)).toBeNull();
  });

  it('does not remind of a date whose moment to be reminded had passed when telling began', () => {
    const tonight = item({
      key: 'ticket:ev-1:2027-01-01T18:00:00Z',
      kind: 'ticket',
      group: 'soon',
      at: '2027-01-01T18:00:00Z',
    });
    // Telling began at midnight; "the day before" was yesterday evening.
    expect(dueStep(tonight, at('2027-01-01T00:10:00Z'), STARTED)).toBeNull();
    // Two hours before is still ahead, so that one is said.
    expect(dueStep(tonight, at('2027-01-01T16:30:00Z'), STARTED)?.step).toBe('soon');
  });
});

describe('runNeedsYouTelling', () => {
  function seeded(): MemoryDb {
    const db = new MemoryDb();
    db.unique.needs_you_told = ['user_id', 'item_key', 'step'];
    db.tables.needs_you_start = [{ only_one: true, started_at: STARTED.toISOString() }];
    db.tables.actors = [
      { id: 'actor-seller', user_id: SELLER, actor_type: 'user', created_at: '2026-01-01' },
    ];
    db.tables.profiles = [
      { id: SELLER, name: 'Sam', username: 'sam' },
      { id: BUYER, name: 'Anna', username: 'anna' },
    ];
    return db;
  }
  const claim = (id: string, created_at: string) => ({
    id,
    seller_id: SELLER,
    buyer_id: BUYER,
    status: 'buyer_confirmed',
    amount_btc: 0.001,
    description: 'Purchase: Sourdough loaf',
    created_at,
    guest_name: null,
    direct_method: 'twint',
    stated_amount: 20,
    stated_currency: 'CHF',
    entity_type: 'product',
    entity_id: 'prod-1',
    intent_kind: 'purchase',
  });
  const run = (db: MemoryDb, now: string) => runNeedsYouTelling(clientOf(db), at(now));

  beforeEach(() => {
    forgetTellingStart();
    sendNotificationEmail.mockClear();
    createNotification.mockClear();
  });

  it('mails a fresh claim once, however often the timer runs', async () => {
    const db = seeded();
    db.tables.payment_intents = [claim('pi-1', '2027-01-05T10:00:00Z')];

    const first = await run(db, '2027-01-05T10:05:00Z');
    expect(first).toMatchObject({ people: 1, steps: 1, emails: 1, bells: 0 });
    expect(sendNotificationEmail).toHaveBeenCalledTimes(1);
    const sent = sendNotificationEmail.mock.calls[0][0] as {
      userId: string;
      type: string;
      data: { title: string; lines: Array<{ text: string; href: string; label: string }> };
    };
    expect(sent.userId).toBe(SELLER);
    expect(sent.type).toBe('needs_you');
    // The link lands on the action.
    expect(sent.data.lines).toEqual([
      expect.objectContaining({ href: '/requests', label: 'It arrived' }),
    ]);
    // The pay flow already rang the bell for the claim itself.
    expect(createNotification).not.toHaveBeenCalled();

    for (const later of ['2027-01-05T10:15:00Z', '2027-01-05T10:25:00Z', '2027-01-05T20:00:00Z']) {
      expect(await run(db, later)).toMatchObject({ steps: 0, emails: 0 });
    }
    expect(sendNotificationEmail).toHaveBeenCalledTimes(1);
  });

  it('reminds once after a day, with the bell, and is silent after that', async () => {
    const db = seeded();
    db.tables.payment_intents = [claim('pi-1', '2027-01-05T10:00:00Z')];
    await run(db, '2027-01-05T10:05:00Z');

    const again = await run(db, '2027-01-06T10:05:00Z');
    expect(again).toMatchObject({ steps: 1, emails: 1, bells: 1 });
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(createNotification.mock.calls[0][0]).toMatchObject({
      recipientUserId: SELLER,
      type: 'payment',
      actionUrl: '/requests',
      metadata: { needs_key: 'claim:pi-1', step: 'again' },
    });
    expect(
      (sendNotificationEmail.mock.calls[1][0] as { data: { title: string } }).data.title
    ).toMatch(/^Still waiting: /);

    await run(db, '2027-01-06T10:15:00Z');
    await run(db, '2027-01-07T10:05:00Z');
    await run(db, '2027-01-12T10:05:00Z');
    expect(sendNotificationEmail).toHaveBeenCalledTimes(2);
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(db.rows('needs_you_told').map(r => r.step)).toEqual(['first', 'again']);
  });

  it('sends once when two runs overlap', async () => {
    const db = seeded();
    db.tables.payment_intents = [claim('pi-1', '2027-01-05T10:00:00Z')];
    await Promise.all([run(db, '2027-01-05T10:05:00Z'), run(db, '2027-01-05T10:05:00Z')]);
    expect(sendNotificationEmail).toHaveBeenCalledTimes(1);
    expect(db.rows('needs_you_told')).toHaveLength(1);
  });

  it('writes the step down before it sends, so a failed send is not sent again', async () => {
    const db = seeded();
    db.tables.payment_intents = [claim('pi-1', '2027-01-05T10:00:00Z')];
    sendNotificationEmail.mockImplementationOnce(async () => {
      expect(db.rows('needs_you_told')).toHaveLength(1);
      return { sent: false, reason: 'provider down' } as never;
    });
    expect(await run(db, '2027-01-05T10:05:00Z')).toMatchObject({ steps: 1, emails: 0 });
    await run(db, '2027-01-05T10:15:00Z');
    expect(sendNotificationEmail).toHaveBeenCalledTimes(1);
  });

  it('puts several things due together into one email', async () => {
    const db = seeded();
    db.tables.payment_intents = [
      claim('pi-1', '2027-01-05T10:00:00Z'),
      claim('pi-2', '2027-01-05T10:01:00Z'),
      claim('pi-3', '2027-01-05T10:02:00Z'),
    ];
    await run(db, '2027-01-05T10:05:00Z');
    expect(sendNotificationEmail).toHaveBeenCalledTimes(1);
    const data = (
      sendNotificationEmail.mock.calls[0][0] as { data: { title: string; lines: unknown[] } }
    ).data;
    expect(data.lines).toHaveLength(3);
    expect(data.title).toMatch(/\(\+2 more\)$/);
  });

  it('tells nobody about what waited before the release: the first run sends nothing', async () => {
    const db = seeded();
    db.tables.payment_intents = [
      claim('old-1', '2026-12-30T10:00:00Z'),
      claim('old-2', '2026-11-02T10:00:00Z'),
    ];
    db.tables.orders = [
      {
        id: 'ord-old',
        payment_intent_id: 'pi-x',
        seller_id: SELLER,
        buyer_id: BUYER,
        entity_type: 'product',
        entity_title: 'Sourdough loaf',
        status: 'paid',
        booking_id: null,
        created_at: '2026-12-28T10:00:00Z',
      },
    ];
    for (const now of ['2027-01-01T00:01:00Z', '2027-01-02T00:01:00Z', '2027-01-08T00:01:00Z']) {
      expect(await run(db, now)).toMatchObject({ steps: 0, emails: 0, bells: 0 });
    }
    expect(sendNotificationEmail).not.toHaveBeenCalled();
    expect(createNotification).not.toHaveBeenCalled();
    expect(db.rows('needs_you_told')).toEqual([]);
  });

  it('sends nothing at all when it does not know since when it tells', async () => {
    const db = seeded();
    db.tables.needs_you_start = [];
    db.tables.payment_intents = [claim('pi-1', '2027-01-05T10:00:00Z')];
    const result = await run(db, '2027-01-05T10:05:00Z');
    expect(result).toMatchObject({ people: 0, steps: 0, emails: 0 });
    expect(result.note).toBeTruthy();
    expect(sendNotificationEmail).not.toHaveBeenCalled();
  });

  it('mails an unanswered message under the social switch, a paid order under the money one', async () => {
    const db = seeded();
    db.tables.conversations = [
      {
        id: 'c-1',
        is_group: false,
        last_message_at: '2027-01-05T10:00:00Z',
        last_message_sender_id: BUYER,
      },
    ];
    db.tables.conversation_participants = [
      {
        conversation_id: 'c-1',
        user_id: SELLER,
        last_read_at: null,
        is_active: true,
        muted: false,
      },
      {
        conversation_id: 'c-1',
        user_id: BUYER,
        last_read_at: '2027-01-05T10:00:00Z',
        is_active: true,
        muted: false,
      },
    ];
    db.tables.orders = [
      {
        id: 'ord-1',
        payment_intent_id: 'pi-9',
        seller_id: SELLER,
        buyer_id: BUYER,
        entity_type: 'product',
        entity_title: 'Sourdough loaf',
        status: 'paid',
        booking_id: null,
        created_at: '2027-01-03T13:00:00Z',
      },
    ];
    // Two hours in: neither the message (three hours) nor the order (two days) is due.
    expect(await run(db, '2027-01-05T12:00:00Z')).toMatchObject({ steps: 0 });
    // Four hours in: the message, and the order paid two days ago.
    await run(db, '2027-01-05T14:00:00Z');
    const types = sendNotificationEmail.mock.calls.map(c => (c[0] as { type: string }).type).sort();
    expect(types).toEqual(['needs_reply', 'needs_you']);
    // The order's reminder also rings the bell; the message already had its own.
    expect(createNotification).toHaveBeenCalledTimes(1);
    expect(createNotification.mock.calls[0][0]).toMatchObject({
      metadata: { needs_key: 'order:ord-1' },
    });
    // The one who wrote is not told about their own message.
    expect(
      sendNotificationEmail.mock.calls.every(c => (c[0] as { userId: string }).userId === SELLER)
    ).toBe(true);
  });

  it('reminds host and ticket holder the day before, and never a guest without an account', async () => {
    const db = seeded();
    db.tables.events = [
      {
        id: 'ev-1',
        user_id: SELLER,
        title: 'Open studio',
        status: 'published',
        start_date: '2027-01-10T18:00:00Z',
        timezone: 'Europe/Zurich',
        current_attendees: 2,
      },
    ];
    db.tables.event_attendees = [
      {
        id: 'at-1',
        event_id: 'ev-1',
        user_id: BUYER,
        status: 'registered',
        registered_at: '2027-01-02',
      },
      {
        id: 'at-2',
        event_id: 'ev-1',
        user_id: null,
        guest_name: 'Walk-in',
        status: 'registered',
        registered_at: '2027-01-02',
      },
    ];
    const result = await run(db, '2027-01-09T19:00:00Z');
    expect(result).toMatchObject({ people: 2, steps: 2, emails: 2, bells: 2 });
    expect(
      sendNotificationEmail.mock.calls.map(c => (c[0] as { userId: string }).userId).sort()
    ).toEqual([BUYER, SELLER]);
    expect(
      sendNotificationEmail.mock.calls.every(c => (c[0] as { type: string }).type === 'coming_up')
    ).toBe(true);
    // Two hours before: the bell again, no second email.
    await run(db, '2027-01-10T16:30:00Z');
    expect(sendNotificationEmail).toHaveBeenCalledTimes(2);
    expect(createNotification).toHaveBeenCalledTimes(4);
  });
});

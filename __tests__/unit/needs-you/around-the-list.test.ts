/**
 * What stands around the needs-you list: "Mark as sent", the daily re-read of
 * a project's source (no model), the Cat's today lines and morning message,
 * and the words for a time.
 */
import { markOrderSent } from '@/domain/commerce/order-sent';
import { rereadSourceIfDue, rereadSourcesOf } from '@/domain/projects/source-reread';
import { whenWords } from '@/domain/needs-you/when';
import type { NeedsYouItem } from '@/domain/needs-you/types';
import { fingerprint } from '@/lib/source-sync/fingerprint';
import type { SourceReaders } from '@/lib/source-sync';
import { composeDayDigest, dayDigestMessage, dayDigestNotice } from '@/services/cat/day-digest';
import { isEligibleNudge } from '@/services/cat/nudge-eligibility';
import { composeToday } from '@/services/cat/today-lines';
import { NotificationDispatcher } from '@/services/notifications/dispatcher';
import { MemoryDb, clientOf } from './memory-db';

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/services/notifications/dispatcher', () => ({
  NotificationDispatcher: { dispatch: vi.fn(async () => undefined) },
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }));
// Reading a real source needs the network; every test hands in its own readers.
vi.mock('@/domain/projects/source-readers', () => ({ projectSourceReaders: {} }));
vi.mock('@/domain/projects/source', () => ({
  readOwnRow: vi.fn(),
  viewSource: vi.fn(),
  text: (value: unknown) => (typeof value === 'string' ? value : ''),
}));

const SELLER = 'user-seller';
const BUYER = 'user-buyer';

describe('"Mark as sent"', () => {
  const order = (over: Record<string, unknown> = {}) => ({
    id: 'ord-1',
    seller_id: SELLER,
    buyer_id: BUYER,
    entity_title: 'Sourdough loaf',
    status: 'paid',
    ...over,
  });
  beforeEach(() => vi.mocked(NotificationDispatcher.dispatch).mockClear());

  it('moves a paid order to sent and tells the buyer in the bell', async () => {
    const db = new MemoryDb();
    db.tables.orders = [order()];
    expect(await markOrderSent(clientOf(db), SELLER, 'ord-1')).toEqual({
      ok: true,
      data: { status: 'shipped' },
    });
    expect(db.rows('orders')[0].status).toBe('shipped');
    expect(NotificationDispatcher.dispatch).toHaveBeenCalledTimes(1);
    expect(vi.mocked(NotificationDispatcher.dispatch).mock.calls[0][0]).toMatchObject({
      userId: BUYER,
      type: 'payment',
      title: 'Sourdough loaf is on its way',
      actionUrl: '/dashboard/orders',
    });
  });

  it('is the seller’s alone: the buyer or a stranger changes nothing', async () => {
    const db = new MemoryDb();
    db.tables.orders = [order()];
    for (const who of [BUYER, 'user-stranger']) {
      expect(await markOrderSent(clientOf(db), who, 'ord-1')).toMatchObject({
        ok: false,
        status: 409,
      });
    }
    expect(db.rows('orders')[0].status).toBe('paid');
    expect(NotificationDispatcher.dispatch).not.toHaveBeenCalled();
  });

  it('happens once, and never to an order that is not paid', async () => {
    const db = new MemoryDb();
    db.tables.orders = [order(), order({ id: 'unpaid', status: 'pending_payment' })];
    await markOrderSent(clientOf(db), SELLER, 'ord-1');
    expect(await markOrderSent(clientOf(db), SELLER, 'ord-1')).toMatchObject({ ok: false });
    expect(await markOrderSent(clientOf(db), SELLER, 'unpaid')).toMatchObject({ ok: false });
    expect(db.rows('orders').map(r => r.status)).toEqual(['shipped', 'pending_payment']);
    expect(NotificationDispatcher.dispatch).toHaveBeenCalledTimes(1);
  });

  it('tells nobody when the buyer had no account', async () => {
    const db = new MemoryDb();
    db.tables.orders = [order({ buyer_id: null })];
    expect((await markOrderSent(clientOf(db), SELLER, 'ord-1')).ok).toBe(true);
    expect(NotificationDispatcher.dispatch).not.toHaveBeenCalled();
  });
});

describe('reading a project’s source again', () => {
  const URL = 'https://example.org/about';
  const NOW = new Date('2027-01-10T09:00:00Z');
  const readersSaying = (text: string) => {
    const page = vi.fn(async () => ({ ok: true as const, text }));
    return { readers: { page } as unknown as SourceReaders, page };
  };
  const check = (over: Record<string, unknown> = {}) => ({
    project_id: 'p-1',
    source_url: URL,
    read_fingerprint: fingerprint('what it said'),
    read_at: '2027-01-08T09:00:00Z',
    confirmed_fingerprint: fingerprint('what it said'),
    confirmed_at: '2027-01-08T09:00:00Z',
    ...over,
  });

  it('notes a change by fingerprint alone, and reads at most once a day', async () => {
    const db = new MemoryDb();
    db.tables.project_source_checks = [check()];
    const { readers, page } = readersSaying('what it says now');
    expect(await rereadSourceIfDue(clientOf(db), 'p-1', URL, NOW, readers)).toBe('changed');
    expect(db.rows('project_source_checks')[0]).toMatchObject({
      read_fingerprint: fingerprint('what it says now'),
      read_at: NOW.toISOString(),
      // The owner's confirmation is theirs: reading never touches it.
      confirmed_fingerprint: fingerprint('what it said'),
    });
    const later = new Date(NOW.getTime() + 5 * 3600_000);
    expect(await rereadSourceIfDue(clientOf(db), 'p-1', URL, later, readers)).toBe('skipped');
    expect(page).toHaveBeenCalledTimes(1);
  });

  it('says "same" when the source did not change', async () => {
    const db = new MemoryDb();
    db.tables.project_source_checks = [check()];
    const { readers } = readersSaying('what it said');
    expect(await rereadSourceIfDue(clientOf(db), 'p-1', URL, NOW, readers)).toBe('same');
  });

  it('reads nothing for a page nobody confirmed, or for another address', async () => {
    const db = new MemoryDb();
    db.tables.project_source_checks = [check({ confirmed_fingerprint: null, confirmed_at: null })];
    const { readers, page } = readersSaying('anything');
    expect(await rereadSourceIfDue(clientOf(db), 'p-1', URL, NOW, readers)).toBe('skipped');
    db.tables.project_source_checks = [check()];
    expect(
      await rereadSourceIfDue(clientOf(db), 'p-1', 'https://example.org/other', NOW, readers)
    ).toBe('skipped');
    expect(await rereadSourceIfDue(clientOf(db), 'p-none', URL, NOW, readers)).toBe('skipped');
    expect(page).not.toHaveBeenCalled();
  });

  it('reads once when two tabs open at the same moment', async () => {
    const db = new MemoryDb();
    db.tables.project_source_checks = [check()];
    const { readers, page } = readersSaying('what it says now');
    const both = await Promise.all([
      rereadSourceIfDue(clientOf(db), 'p-1', URL, NOW, readers),
      rereadSourceIfDue(clientOf(db), 'p-1', URL, NOW, readers),
    ]);
    expect(both.sort()).toEqual(['changed', 'skipped']);
    expect(page).toHaveBeenCalledTimes(1);
  });

  it('tries a source that does not answer again tomorrow, not on every visit', async () => {
    const db = new MemoryDb();
    db.tables.project_source_checks = [check()];
    const page = vi.fn(async () => ({ ok: false as const, error: 'no answer' }));
    const readers = { page } as unknown as SourceReaders;
    expect(await rereadSourceIfDue(clientOf(db), 'p-1', URL, NOW, readers)).toBe('skipped');
    expect(await rereadSourceIfDue(clientOf(db), 'p-1', URL, NOW, readers)).toBe('skipped');
    expect(page).toHaveBeenCalledTimes(1);
    // What it last said stays as it was: an unread source is not a changed one.
    expect(db.rows('project_source_checks')[0].read_fingerprint).toBe(fingerprint('what it said'));
  });

  describe('with a website beside the source', () => {
    const SITE = 'https://example.com';
    const BOTH = 'what it said\n\nALSO, AT https://example.com/:\nwhat the website said';
    /** The source says `source`; the website says `site`, or does not answer. */
    const readersOf = (source: string, site: string | null) =>
      ({
        page: vi.fn(async (url: string) =>
          url.includes('example.com')
            ? site === null
              ? { ok: false as const, error: 'no answer' }
              : { ok: true as const, text: site }
            : { ok: true as const, text: source }
        ),
      }) as unknown as SourceReaders;
    const reread = (db: MemoryDb, readers: SourceReaders) =>
      rereadSourceIfDue(clientOf(db), 'p-1', URL, NOW, readers, SITE);

    it('reads both: what the owner confirmed is the two together', async () => {
      const db = new MemoryDb();
      db.tables.project_source_checks = [check({ confirmed_fingerprint: fingerprint(BOTH) })];
      expect(await reread(db, readersOf('what it said', 'what the website said'))).toBe('same');
    });

    it('notes a change on the website alone', async () => {
      const db = new MemoryDb();
      db.tables.project_source_checks = [check({ confirmed_fingerprint: fingerprint(BOTH) })];
      expect(await reread(db, readersOf('what it said', 'version 2 is out'))).toBe('changed');
    });

    it('does not take a website that did not answer for a changed source', async () => {
      const db = new MemoryDb();
      db.tables.project_source_checks = [check({ confirmed_fingerprint: fingerprint(BOTH) })];
      expect(await reread(db, readersOf('what it said', null))).toBe('skipped');
      expect(db.rows('project_source_checks')[0].read_fingerprint).toBe(
        fingerprint('what it said')
      );
    });

    it('still knows "same" when the page was confirmed without the website', async () => {
      const db = new MemoryDb();
      db.tables.project_source_checks = [check()];
      expect(await reread(db, readersOf('what it said', null))).toBe('same');
    });
  });

  it('opening Home reads the person’s own projects only, and counts what changed', async () => {
    const db = new MemoryDb();
    db.tables.projects = [
      { id: 'p-1', actor_id: 'actor-me', source_url: URL },
      { id: 'p-2', actor_id: 'actor-other', source_url: URL },
      { id: 'p-3', actor_id: 'actor-me', source_url: null },
    ];
    db.tables.project_source_checks = [check(), check({ project_id: 'p-2' })];
    const { readers, page } = readersSaying('what it says now');
    expect(await rereadSourcesOf(clientOf(db), ['actor-me'], NOW, readers)).toBe(1);
    expect(page).toHaveBeenCalledTimes(1);
    expect(db.rows('project_source_checks')[1].read_at).toBe('2027-01-08T09:00:00Z');
    expect(await rereadSourcesOf(clientOf(db), [], NOW, readers)).toBe(0);
  });
});

describe('the Cat says it too', () => {
  const NOW = new Date('2027-01-10T07:00:00Z');
  const ZURICH = 'Europe/Zurich';
  const context = {
    profile: { name: 'Sam', timezone: ZURICH },
    entities: [],
    documents: [],
    tasks: [],
    wallets: [],
    conversations: [],
  } as never;
  const item = (over: Partial<NeedsYouItem>): NeedsYouItem => ({
    key: 'claim:pi-1',
    kind: 'claim',
    group: 'waiting',
    text: 'Anna says they paid CHF 20 for Sourdough loaf with Twint',
    since: '2027-01-09T10:00:00Z',
    action: { label: 'It arrived', href: '/requests' },
    ...over,
  });

  it('opens the today lines with who is waiting, each with the page it is settled on', () => {
    const today = composeToday(context, NOW, ZURICH, [
      item({}),
      item({
        key: 'event:ev-1:2027-01-10T18:00:00Z',
        kind: 'event',
        group: 'soon',
        text: 'Open studio starts today at 19:00',
        at: '2027-01-10T18:00:00Z',
        action: { label: 'Open the event', href: '/events/ev-1' },
      }),
      // Not today: it stays on Home.
      item({
        key: 'ticket:ev-2:2027-01-11T18:00:00Z',
        kind: 'ticket',
        group: 'soon',
        text: 'Jazz night starts tomorrow at 19:00',
        at: '2027-01-11T18:00:00Z',
      }),
      // Never a line: the list on Home is the place for it.
      item({ key: 'draft:d-1', kind: 'draft', group: 'yours', text: 'Rye bread is still a draft' }),
    ]);
    expect(today.lines).toEqual([
      {
        key: 'needs:claim:pi-1',
        text: 'Anna says they paid CHF 20 for Sourdough loaf with Twint',
        href: '/requests',
      },
      { key: 'event:ev-1', text: 'Open studio starts today at 19:00', href: '/events/ev-1' },
    ]);
  });

  it('leaves the today lines as they were when nothing waits', () => {
    expect(composeToday(context, NOW, ZURICH).lines).toEqual([]);
  });

  it('opens the morning message with who is waiting, and the one button settles it', () => {
    const waiting = [
      { text: 'Anna says they paid CHF 20', label: 'It arrived', path: '/requests' },
    ];
    const day = composeDayDigest([], [], ZURICH, '2027-01-10', [], waiting);
    expect(day?.title).toBe('Today: 1 waiting for you');
    const notice = dayDigestNotice(day!);
    expect(notice.body).toBe('Waiting for you: Anna says they paid CHF 20');
    expect(notice.action).toEqual({ label: 'It arrived', path: '/requests' });
    const message = dayDigestMessage(day!, 'https://example.org');
    expect(message).toContain(
      'Waiting for you: Anna says they paid CHF 20\nhttps://example.org/requests'
    );
  });

  it('still sends nothing on a day with nothing in it', () => {
    expect(composeDayDigest([], [], ZURICH, '2027-01-10', [], [])).toBeNull();
  });

  it('shows the unpublished draft once: on the list, not also as a card below', () => {
    expect(isEligibleNudge({ dedupe_key: 'completion:publish:abc' })).toBe(false);
    expect(isEligibleNudge({ dedupe_key: 'completion:bio' })).toBe(true);
  });
});

describe('whenWords', () => {
  const NOW = new Date('2027-01-10T09:00:00Z');
  it('says a time the way a person does, in the given clock', () => {
    expect(whenWords('2027-01-10T18:00:00Z', 'Europe/Zurich', NOW)).toBe('today at 19:00');
    expect(whenWords('2027-01-11T07:30:00Z', 'Europe/Zurich', NOW)).toBe('tomorrow at 08:30');
    expect(whenWords('2027-01-16T18:00:00Z', 'Europe/Zurich', NOW)).toBe('on Sat, Jan 16 at 19:00');
    // Late evening in Zurich is already tomorrow there.
    expect(whenWords('2027-01-10T23:30:00Z', 'Europe/Zurich', NOW)).toBe('tomorrow at 00:30');
  });
  it('falls back to UTC for a clock it does not know', () => {
    expect(whenWords('2027-01-10T18:00:00Z', 'Not/AZone', NOW)).toBe('today at 18:00');
    expect(whenWords('not a date', 'Europe/Zurich', NOW)).toBe('soon');
  });
});

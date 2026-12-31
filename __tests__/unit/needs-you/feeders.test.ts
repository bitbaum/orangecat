/**
 * The needs-you list, source by source: what each one puts on the list, for
 * whom, and what it leaves out. Read through `needsYou`, the one function
 * every screen and every message uses.
 */
import { needsYou, countForBell, sortNeedsYou } from '@/domain/needs-you/read';
import { forgetTellingStart } from '@/domain/needs-you/start';
import type { NeedsYouKind } from '@/config/needs-you';
import { readWaiting } from '@/services/planner/waiting';
import { MemoryDb, clientOf } from './memory-db';

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/services/planner/waiting', () => ({ readWaiting: vi.fn(async () => []) }));
vi.mock('@/services/planner/zone', () => ({
  FALLBACK_ZONE: 'Europe/Zurich',
  plannerZone: vi.fn(async () => 'Europe/Zurich'),
}));
vi.mock('@/services/currency/format-for-user.server', () => ({
  formatBtcForUser: vi.fn(async (_db: unknown, _user: string, btc: number) => `${btc} BTC`),
}));

const ME = 'user-me';
const OTHER = 'user-other';
const MY_ACTOR = 'actor-me';
const NOW = new Date('2027-01-10T09:00:00Z');
const STARTED = '2027-01-01T00:00:00Z';
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3600_000).toISOString();
const ahead = (hours: number) => new Date(NOW.getTime() + hours * 3600_000).toISOString();

function seeded(): MemoryDb {
  const db = new MemoryDb();
  db.tables.needs_you_start = [{ only_one: true, started_at: STARTED }];
  db.tables.actors = [
    { id: MY_ACTOR, user_id: ME, actor_type: 'user', created_at: '2026-01-01' },
    { id: 'actor-other', user_id: OTHER, actor_type: 'user', created_at: '2026-01-01' },
  ];
  db.tables.profiles = [
    { id: ME, name: 'Me', username: 'me' },
    { id: OTHER, name: 'Anna', username: 'anna' },
    { id: 'user-cat', name: 'Cat', username: 'cat' },
    { id: 'user-bot', name: 'Helper', username: 'helper' },
  ];
  return db;
}

const list = (db: MemoryDb, kinds: NeedsYouKind[], user = ME) =>
  needsYou(clientOf(db), user, { now: NOW, kinds });

beforeEach(() => {
  forgetTellingStart();
  vi.mocked(readWaiting).mockResolvedValue([]);
});

describe('a payer says they paid', () => {
  const claim = (over: Record<string, unknown>) => ({
    id: 'pi-1',
    seller_id: ME,
    buyer_id: OTHER,
    status: 'buyer_confirmed',
    amount_btc: 0.001,
    description: 'Purchase: Sourdough loaf',
    created_at: ago(2),
    guest_name: null,
    direct_method: 'twint',
    stated_amount: 20,
    stated_currency: 'CHF',
    entity_type: 'product',
    entity_id: 'prod-1',
    intent_kind: 'purchase',
    ...over,
  });

  it('lists it for the seller with who, how much, for what and in which app', async () => {
    const db = seeded();
    db.tables.payment_intents = [claim({})];
    const [item] = await list(db, ['claim']);
    expect(item).toMatchObject({
      key: 'claim:pi-1',
      kind: 'claim',
      group: 'waiting',
      since: ago(2),
      act: { type: 'claim', id: 'pi-1', canDeny: true },
    });
    expect(item.text).toMatch(/^Anna says they paid .*20.* for Sourdough loaf with Twint$/);
    // Paid in another app: the answer is given on Requests.
    expect(item.action).toEqual({ label: 'It arrived', href: '/requests' });
  });

  it('is nobody else’s to see, and is gone once it is answered', async () => {
    const db = seeded();
    db.tables.payment_intents = [
      claim({ id: 'theirs', seller_id: OTHER }),
      claim({ id: 'answered', status: 'paid' }),
    ];
    expect(await list(db, ['claim'])).toEqual([]);
  });

  it('for Bitcoin to a listing: no "not yet", the listing is where it is answered', async () => {
    const db = seeded();
    db.tables.payment_intents = [
      claim({ direct_method: null, stated_amount: null, stated_currency: null, buyer_id: null }),
    ];
    const [item] = await list(db, ['claim']);
    expect(item.act).toEqual({ type: 'claim', id: 'pi-1', canDeny: false });
    expect(item.action.href).toBe('/products/prod-1');
    expect(item.text).toBe('A buyer says they paid 0.001 BTC for Sourdough loaf');
  });
});

describe('a paid order not sent', () => {
  const order = (over: Record<string, unknown>) => ({
    id: 'ord-1',
    payment_intent_id: 'pi-9',
    seller_id: ME,
    buyer_id: OTHER,
    entity_type: 'product',
    entity_title: 'Sourdough loaf',
    status: 'paid',
    booking_id: null,
    created_at: '2027-01-08T10:00:00Z',
    ...over,
  });

  it('lists it for the seller, with "Mark as sent"', async () => {
    const db = seeded();
    db.tables.orders = [order({})];
    const [item] = await list(db, ['order']);
    expect(item).toMatchObject({
      key: 'order:ord-1',
      text: 'Anna paid for Sourdough loaf',
      act: { type: 'order', id: 'ord-1' },
      action: { label: 'Mark as sent', href: '/dashboard/orders' },
    });
  });

  it('leaves out what was sent, a booking’s order, a ticket, and another seller’s', async () => {
    const db = seeded();
    db.tables.orders = [
      order({ id: 'sent', status: 'shipped' }),
      order({ id: 'booking', booking_id: 'b-1' }),
      order({ id: 'ticket', entity_type: 'event' }),
      order({ id: 'theirs', seller_id: OTHER }),
    ];
    expect(await list(db, ['order'])).toEqual([]);
  });

  it('does not hold orders from before "Mark as sent" existed against the seller', async () => {
    const db = seeded();
    db.tables.orders = [order({ created_at: '2026-12-20T10:00:00Z' })];
    expect(await list(db, ['order'])).toEqual([]);
  });

  it('lists none when the start cannot be read', async () => {
    const db = seeded();
    db.tables.needs_you_start = [];
    db.tables.orders = [order({})];
    expect(await list(db, ['order'])).toEqual([]);
  });
});

describe('somebody waits for an answer', () => {
  it('lists an open booking request for the one who is booked', async () => {
    const db = seeded();
    db.tables.bookings = [
      {
        id: 'b-1',
        provider_actor_id: MY_ACTOR,
        customer_user_id: OTHER,
        status: 'pending',
        starts_at: ahead(30),
        created_at: ago(5),
      },
      {
        id: 'b-theirs',
        provider_actor_id: 'actor-other',
        customer_user_id: ME,
        status: 'pending',
        starts_at: ahead(30),
        created_at: ago(5),
      },
      {
        id: 'b-past',
        provider_actor_id: MY_ACTOR,
        customer_user_id: OTHER,
        status: 'pending',
        starts_at: ago(3),
        created_at: ago(50),
      },
    ];
    const items = await list(db, ['booking_request']);
    expect(items.map(i => i.key)).toEqual(['booking_request:b-1']);
    expect(items[0].text).toBe('Anna asked to book you for tomorrow at 16:00');
    expect(items[0].action.href).toBe('/dashboard/bookings/b-1');
  });

  it('lists an unread message from a person, once per unread stretch', async () => {
    const db = seeded();
    db.tables.conversation_participants = [
      { conversation_id: 'c-1', user_id: ME, last_read_at: ago(48), is_active: true, muted: false },
      {
        conversation_id: 'c-mine',
        user_id: ME,
        last_read_at: ago(48),
        is_active: true,
        muted: false,
      },
      {
        conversation_id: 'c-read',
        user_id: ME,
        last_read_at: ago(1),
        is_active: true,
        muted: false,
      },
      { conversation_id: 'c-muted', user_id: ME, last_read_at: null, is_active: true, muted: true },
      {
        conversation_id: 'c-group',
        user_id: ME,
        last_read_at: null,
        is_active: true,
        muted: false,
      },
      { conversation_id: 'c-cat', user_id: ME, last_read_at: null, is_active: true, muted: false },
      { conversation_id: 'c-bot', user_id: ME, last_read_at: null, is_active: true, muted: false },
    ];
    const conversation = (id: string, sender: string, over: Record<string, unknown> = {}) => ({
      id,
      is_group: false,
      last_message_at: ago(4),
      last_message_sender_id: sender,
      ...over,
    });
    db.tables.conversations = [
      conversation('c-1', OTHER),
      conversation('c-mine', ME),
      conversation('c-read', OTHER),
      conversation('c-muted', OTHER),
      conversation('c-group', OTHER, { is_group: true }),
      conversation('c-cat', 'user-cat'),
      conversation('c-bot', 'user-bot'),
    ];
    db.tables.companion_seats = [{ user_id: 'user-bot', assistant_id: 'a-1' }];
    const items = await list(db, ['message']);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      key: `message:c-1:${ago(48)}`,
      text: 'Reply to Anna',
      since: ago(4),
      action: { label: 'Reply', href: '/messages?id=c-1' },
    });
  });

  it('lists the questions of the Cat and the bots as they already were', async () => {
    vi.mocked(readWaiting).mockResolvedValue([
      {
        id: 'q-1',
        sentence: 'Publish the bakery page?',
        until: null,
        bot: null,
        todo: null,
        alsoAllows: null,
        askedAt: ago(1),
        yesDoes: 'Publishes it',
        reachesOthers: true,
      },
    ] as never);
    const [item] = await list(seeded(), ['question']);
    expect(item).toMatchObject({
      key: 'question:q-1',
      text: 'Publish the bakery page?',
      detail: 'Your Cat asks',
      action: { label: 'Answer', href: '/dashboard/cat' },
    });
  });
});

describe('what has a time', () => {
  const event = (over: Record<string, unknown>) => ({
    id: 'ev-1',
    user_id: ME,
    title: 'Open studio',
    status: 'published',
    start_date: ahead(26),
    timezone: 'Europe/Zurich',
    current_attendees: 4,
    ...over,
  });

  it('lists an event the person hosts within two days', async () => {
    const db = seeded();
    db.tables.events = [
      event({}),
      event({ id: 'far', start_date: ahead(100) }),
      event({ id: 'off', status: 'cancelled' }),
    ];
    const items = await list(db, ['event']);
    expect(items.map(i => i.key)).toEqual([`event:ev-1:${ahead(26)}`]);
    expect(items[0]).toMatchObject({
      text: 'Open studio starts tomorrow at 12:00',
      detail: '4 on the door list',
      at: ahead(26),
    });
  });

  it('lists a ticket held for somebody else’s event, never one’s own event twice', async () => {
    const db = seeded();
    db.tables.events = [event({ id: 'ev-theirs', user_id: OTHER, title: 'Jazz night' }), event({})];
    db.tables.event_attendees = [
      {
        id: 'at-1',
        event_id: 'ev-theirs',
        user_id: ME,
        status: 'registered',
        registered_at: ago(50),
      },
      { id: 'at-2', event_id: 'ev-1', user_id: ME, status: 'registered', registered_at: ago(40) },
      {
        id: 'at-3',
        event_id: 'ev-theirs',
        user_id: OTHER,
        status: 'registered',
        registered_at: ago(40),
      },
    ];
    const items = await list(db, ['ticket']);
    expect(items.map(i => i.text)).toEqual(['Jazz night starts tomorrow at 12:00']);
    expect(items[0].action.href).toBe('/events/ev-theirs');
  });

  it('lists a confirmed booking for the one booked and for the one who booked', async () => {
    const db = seeded();
    db.tables.bookings = [
      {
        id: 'b-1',
        provider_actor_id: MY_ACTOR,
        customer_user_id: OTHER,
        status: 'confirmed',
        starts_at: ahead(5),
      },
      {
        id: 'b-2',
        provider_actor_id: 'actor-other',
        customer_user_id: ME,
        status: 'confirmed',
        starts_at: ahead(20),
      },
      {
        id: 'b-3',
        provider_actor_id: 'actor-other',
        customer_user_id: 'user-x',
        status: 'confirmed',
        starts_at: ahead(6),
      },
    ];
    const items = await list(db, ['booking']);
    expect(items.map(i => i.text)).toEqual([
      'Booking with Anna today at 15:00',
      'Booking with Anna tomorrow at 06:00',
    ]);
  });
});

describe('what is the person’s own', () => {
  it('lists a project whose source says something else than when it was confirmed', async () => {
    const db = seeded();
    db.tables.projects = [
      {
        id: 'p-1',
        actor_id: MY_ACTOR,
        title: 'Bakery',
        source_url: 'https://example.org/a',
        status: 'active',
      },
      {
        id: 'p-2',
        actor_id: MY_ACTOR,
        title: 'Same',
        source_url: 'https://example.org/b',
        status: 'active',
      },
      {
        id: 'p-3',
        actor_id: MY_ACTOR,
        title: 'Never confirmed',
        source_url: 'https://example.org/c',
        status: 'active',
      },
      {
        id: 'p-4',
        actor_id: 'actor-other',
        title: 'Theirs',
        source_url: 'https://example.org/d',
        status: 'active',
      },
    ];
    const check = (project_id: string, url: string, read: string, confirmed: string | null) => ({
      project_id,
      source_url: url,
      read_fingerprint: read,
      read_at: ago(3),
      confirmed_fingerprint: confirmed,
      confirmed_at: confirmed ? ago(200) : null,
    });
    db.tables.project_source_checks = [
      check('p-1', 'https://example.org/a', 'new-fingerprint-1', 'old'),
      check('p-2', 'https://example.org/b', 'same', 'same'),
      check('p-3', 'https://example.org/c', 'x', null),
      check('p-4', 'https://example.org/d', 'new', 'old'),
    ];
    const items = await list(db, ['source']);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      key: 'source:p-1:new-fingerpr',
      text: 'Bakery: its source has changed since you confirmed the page',
      action: { label: 'Update from source', href: '/projects/p-1#source-heading' },
    });
  });

  it('lists a match that sits unread in the bell, and reads it when opened', async () => {
    const db = seeded();
    const note = (id: string, over: Record<string, unknown> = {}) => ({
      id,
      user_id: ME,
      type: 'match',
      is_read: false,
      message: 'Ben is looking for a bread course',
      action_url: '/wishlists/w-1',
      created_at: ago(20),
      ...over,
    });
    db.tables.notifications = [
      note('n-1'),
      note('n-read', { is_read: true }),
      note('n-old', { created_at: ago(24 * 40) }),
      note('n-theirs', { user_id: OTHER }),
      note('n-other-type', { type: 'payment' }),
    ];
    const items = await list(db, ['match']);
    expect(items).toEqual([
      expect.objectContaining({
        key: 'match:n-1',
        text: 'Ben is looking for a bread course',
        action: { label: 'Look', href: '/wishlists/w-1' },
        act: { type: 'seen', id: 'n-1' },
      }),
    ]);
  });

  it('lists the oldest untouched draft once, and counts the others', async () => {
    const db = seeded();
    const draft = (id: string, title: string, hoursAgo: number, actor = MY_ACTOR) => ({
      id,
      actor_id: actor,
      title,
      status: 'draft',
      updated_at: ago(hoursAgo),
      created_at: ago(hoursAgo),
    });
    db.tables.user_products = [
      draft('d-old', 'Rye bread', 24 * 10),
      draft('d-new', 'Saved a minute ago', 1),
      draft('d-test', 'Test product', 24 * 9),
      draft('d-away', 'Put away last year', 24 * 90),
      draft('d-theirs', 'Theirs', 24 * 10, 'actor-other'),
    ];
    db.tables.user_services = [draft('d-2', 'Baking course', 24 * 5)];
    const items = await list(db, ['draft']);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      key: 'draft:d-old',
      text: 'Rye bread and 1 more draft are not published',
      action: { label: 'Open the draft', href: '/dashboard/store/d-old' },
    });
  });
});

describe('the Cat’s offers that bring money', () => {
  const OFFERS: NeedsYouKind[] = ['no_way_to_pay', 'no_picture', 'quiet', 'backers', 'event_over'];
  const product = (over: Record<string, unknown> = {}) => ({
    id: 'prod-1',
    actor_id: MY_ACTOR,
    title: 'Sourdough loaf',
    status: 'active',
    is_test: false,
    thumbnail_url: null,
    images: [],
    created_at: ago(24 * 6),
    updated_at: ago(24 * 6),
    ...over,
  });

  it('offers a way to be paid first, then a picture, and shows two at most', async () => {
    const db = seeded();
    db.tables.user_products = [product()];
    const items = await list(db, OFFERS);
    expect(items.map(i => i.kind)).toEqual(['no_way_to_pay', 'no_picture']);
    expect(items[0]).toMatchObject({
      text: 'Sourdough loaf is live, and nobody can pay you yet',
      action: { label: 'Add a way to be paid', href: '/receive' },
      group: 'offer',
    });
    expect(items[1].action).toEqual({ label: 'Add a picture', href: '/dashboard/store/prod-1' });
  });

  it('says nothing about pay or pictures once both are there, and then that nothing has come in', async () => {
    const db = seeded();
    db.tables.user_products = [product({ thumbnail_url: 'https://example.org/p.jpg' })];
    db.tables.payment_methods = [{ id: 'pm-1', profile_id: ME, is_active: true }];
    const items = await list(db, OFFERS);
    expect(items.map(i => i.kind)).toEqual(['quiet']);
    expect(items[0]).toMatchObject({
      text: 'Sourdough loaf has been live for 6 days and nothing has come in',
      action: { label: 'Open its page', href: '/products/prod-1' },
    });
  });

  it('does not call a listing quiet once somebody paid for it', async () => {
    const db = seeded();
    db.tables.user_products = [product({ thumbnail_url: 'https://example.org/p.jpg' })];
    db.tables.wallets = [{ id: 'w-1', profile_id: ME, is_active: true }];
    db.tables.payment_intents = [
      { id: 'pi-1', seller_id: ME, entity_id: 'prod-1', status: 'paid' },
    ];
    expect(await list(db, OFFERS)).toEqual([]);
  });

  it('offers to draft news for backers who heard nothing for a week: the Cat asks first', async () => {
    const db = seeded();
    db.tables.wallets = [{ id: 'w-1', profile_id: ME, is_active: true }];
    db.tables.projects = [
      {
        id: 'p-1',
        actor_id: MY_ACTOR,
        title: 'Community oven',
        status: 'active',
        is_test: false,
        cover_image_url: 'https://example.org/c.jpg',
        contributor_count: 3,
        raised_amount: 0.01,
        created_at: ago(24 * 30),
        updated_at: ago(24 * 20),
      },
    ];
    const [item] = await list(db, OFFERS);
    expect(item.kind).toBe('backers');
    expect(item.action.label).toBe('Draft an update');
    // It opens the Cat with a sentence; nothing is posted by this list.
    expect(decodeURIComponent(item.action.href)).toContain(
      'Draft a short update for the backers of "Community oven". Show it to me before you post anything.'
    );

    db.tables.timeline_events = [
      {
        subject_type: 'project',
        subject_id: 'p-1',
        is_deleted: false,
        event_timestamp: ago(24 * 2),
      },
    ];
    expect((await list(db, OFFERS)).map(i => i.kind)).not.toContain('backers');
  });

  it('offers to wrap up an event that is over and still open', async () => {
    const db = seeded();
    db.tables.wallets = [{ id: 'w-1', profile_id: ME, is_active: true }];
    db.tables.events = [
      {
        id: 'ev-1',
        actor_id: MY_ACTOR,
        user_id: ME,
        title: 'Open studio',
        status: 'published',
        is_test: false,
        banner_url: 'https://example.org/b.jpg',
        start_date: ago(24 * 3),
        end_date: ago(24 * 3 - 2),
        is_all_day: false,
        timezone: 'Europe/Zurich',
        is_free: true,
        current_attendees: 5,
        created_at: ago(24 * 30),
        updated_at: ago(24 * 10),
      },
    ];
    const items = await list(db, OFFERS);
    expect(items.map(i => i.kind)).toEqual(['event_over']);
    expect(decodeURIComponent(items[0].action.href)).toContain(
      'Ask me before anything is sent or posted.'
    );
  });
});

describe('the list as a whole', () => {
  it('puts somebody waiting before a date, a date before what is one’s own, offers last', () => {
    const item = (kind: NeedsYouKind, since: string, at?: string) =>
      ({ key: `${kind}:${since}`, kind, since, at }) as never;
    const sorted = sortNeedsYou([
      item('quiet', '2027-01-01'),
      item('draft', '2027-01-01'),
      item('event', '2027-01-01', '2027-01-12'),
      item('claim', '2027-01-09'),
      item('claim', '2027-01-02'),
      item('order', '2027-01-01'),
    ]);
    expect(sorted.map(i => i.key)).toEqual([
      'claim:2027-01-02',
      'claim:2027-01-09',
      'order:2027-01-01',
      'event:2027-01-01',
      'draft:2027-01-01',
      'quiet:2027-01-01',
    ]);
  });

  it('keeps the rest of the list when one source cannot be read', async () => {
    const db = seeded();
    db.tables.orders = [
      {
        id: 'ord-1',
        payment_intent_id: 'pi-9',
        seller_id: ME,
        buyer_id: OTHER,
        entity_type: 'product',
        entity_title: 'Sourdough loaf',
        status: 'paid',
        booking_id: null,
        created_at: '2027-01-08T10:00:00Z',
      },
    ];
    db.broken.add('payment_intents');
    const items = await list(db, ['claim', 'order']);
    expect(items.map(i => i.kind)).toEqual(['order']);
  });

  it('reads nothing for kinds nobody asked for', async () => {
    const db = seeded();
    await list(db, ['claim']);
    expect(db.reads).not.toContain('orders');
    expect(db.reads).not.toContain('conversations');
  });

  it('counts for the bell what no unread row already stands for', async () => {
    const db = seeded();
    const items = [
      { key: 'claim:pi-1', kind: 'claim' },
      { key: 'claim:pi-2', kind: 'claim' },
      { key: 'order:ord-1', kind: 'order', countedBy: ['intent:pi-9'] },
      { key: 'order:ord-2', kind: 'order', countedBy: ['intent:pi-8'] },
      { key: 'booking_request:b-1', kind: 'booking_request' },
      { key: 'draft:d-1', kind: 'draft' },
    ] as never[];
    db.tables.notifications = [
      // The claim rang the bell and was not read yet: the unread row counts it.
      {
        user_id: ME,
        is_read: false,
        type: 'payment',
        metadata: { kind: 'buyer_claim', paymentIntentId: 'pi-1' },
        created_at: ago(1),
      },
      // "Payment received" for the sale behind ord-1.
      {
        user_id: ME,
        is_read: false,
        type: 'payment',
        metadata: { paymentIntentId: 'pi-9' },
        created_at: ago(1),
      },
      {
        user_id: ME,
        is_read: false,
        type: 'booking_request',
        metadata: { bookingId: 'b-1' },
        created_at: ago(1),
      },
      // Read rows and other people's rows stand for nothing.
      {
        user_id: ME,
        is_read: true,
        type: 'payment',
        metadata: { kind: 'buyer_claim', paymentIntentId: 'pi-2' },
        created_at: ago(1),
      },
      {
        user_id: OTHER,
        is_read: false,
        type: 'payment',
        metadata: { paymentIntentId: 'pi-8' },
        created_at: ago(1),
      },
    ];
    // claim pi-2 and order ord-2 remain; a draft is never on the bell.
    expect(await countForBell(clientOf(db), ME, items)).toBe(2);
  });
});

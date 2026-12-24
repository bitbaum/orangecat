import { composeDailyBrief, runDailyBrief } from '@/services/cat/daily-brief';
import { runWatchEvaluation } from '@/services/cat/proactive';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Daily brief + watch evaluation — the proactive layer. The contract under
 * test: a brief only exists when there is something to say, it is idempotent
 * per day, and a watch fires exactly once (marked fired BEFORE notifying).
 */

const createNotificationMock = vi.fn().mockResolvedValue({ success: true, notificationId: 'n1' });
vi.mock('@/lib/services/notifications', () => ({
  // function (not arrow): vitest constructs mock implementations with `new`.
  NotificationService: vi.fn().mockImplementation(function () {
    return {
      createNotification: (...args: unknown[]) => createNotificationMock(...args),
    };
  }),
}));
const exploreByVectorMock = vi.fn();
vi.mock('@/services/cat/discovery-match', () => ({
  exploreTopicByVector: (...args: unknown[]) => exploreByVectorMock(...args),
}));
// The timer path must never reach the embedding provider. If it does, this
// throws and the watch errors instead of firing — the assertions below catch it.
const embedMock = vi.fn(async () => {
  throw new Error('the cat-watches timer called the embedding provider');
});
vi.mock('@/services/ai/embeddings', () => ({
  embeddingsEnabled: () => true,
  embedText: (...args: unknown[]) => embedMock(...(args as [])),
  embedTexts: (...args: unknown[]) => embedMock(...(args as [])),
}));
vi.mock('@/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

type QueryResponse = { data?: unknown; error?: unknown; count?: number | null };

function mockAdmin(queues: Record<string, QueryResponse[]>) {
  const updates: Array<{ table: string; values: Record<string, unknown> }> = [];
  const client = {
    from: (table: string) => {
      const builder: Record<string, unknown> = {};
      const chain = () => builder;
      for (const m of [
        'select',
        'eq',
        'in',
        'gt',
        'gte',
        'lt',
        'lte',
        'order',
        'limit',
        'or',
        'single',
      ]) {
        builder[m] = chain;
      }
      builder.update = (values: Record<string, unknown>) => {
        updates.push({ table, values });
        return builder;
      };
      builder.then = (resolve: (v: QueryResponse) => void) => {
        const queue = queues[table] ?? [];
        const next = queue.length > 0 ? queue.shift()! : { data: [], error: null, count: 0 };
        resolve({ data: next.data ?? [], error: next.error ?? null, count: next.count ?? null });
      };
      return builder;
    },
  } as unknown as SupabaseClient;
  return { client, updates };
}

beforeEach(() => {
  createNotificationMock.mockClear();
  exploreByVectorMock.mockReset();
  embedMock.mockClear();
});

describe('composeDailyBrief', () => {
  it('says the one thing to act on, never a count of unread notifications', async () => {
    const { client } = mockAdmin({
      actors: [{ data: [{ id: 'a1' }] }],
      orders: [{ data: [{ amount_btc: 0.001 }, { amount_btc: 0.002 }] }],
      tasks: [{ data: [{ title: 'Ship the mug' }] }],
      notifications: [{ data: [], count: 4 }],
      bookings: [{ data: [{ starts_at: '2099-01-01' }] }],
    });
    const brief = await composeDailyBrief(client, 'u1');
    // An overdue task is the most actionable thing here: it leads, by name.
    expect(brief).toBe('Overdue: Ship the mug');
    expect(brief).not.toMatch(/unread/);
  });

  it('asks only for due dates someone could have meant, not the ones stored in 2001', async () => {
    const { client } = mockAdmin({ actors: [{ data: [] }] });
    const tasks = client.from('tasks') as unknown as Record<string, unknown>;
    const from = vi.fn();
    tasks.gte = (column: string, value: string) => {
      from(column, value);
      return tasks;
    };
    const asked = {
      from: (table: string) => (table === 'tasks' ? tasks : client.from(table)),
    } as unknown as SupabaseClient;
    await composeDailyBrief(asked, 'u1');
    expect(from).toHaveBeenCalledWith('due_date', '2015-01-01T00:00:00.000Z');
  });

  it('stays silent when only unread notifications would fill it', async () => {
    const { client } = mockAdmin({
      actors: [{ data: [] }],
      notifications: [{ data: [], count: 33 }],
    });
    expect(await composeDailyBrief(client, 'u1')).toBeNull();
  });

  it('returns null when there is nothing to say (no spam)', async () => {
    const { client } = mockAdmin({ actors: [{ data: [] }] });
    expect(await composeDailyBrief(client, 'u1')).toBeNull();
  });
});

describe('runDailyBrief', () => {
  it('sends at most one brief per user per day', async () => {
    const { client } = mockAdmin({
      cat_messages: [{ data: [{ user_id: 'u1' }, { user_id: 'u1' }] }],
      // briefAlreadySentToday: an existing cat_brief notification today
      notifications: [{ data: [{ id: 'existing' }] }],
    });
    const result = await runDailyBrief(client, 50);
    expect(result.usersConsidered).toBe(1);
    expect(result.briefsSent).toBe(0);
    expect(createNotificationMock).not.toHaveBeenCalled();
  });

  it('sends the brief when signals exist and none was sent today', async () => {
    const { client, updates } = mockAdmin({
      cat_messages: [{ data: [{ user_id: 'u1' }] }],
      notifications: [
        { data: [] }, // dedupe check: nothing today
        { data: [] }, // supersede earlier days' briefs
        { data: [], count: 2 }, // unread count in compose
      ],
      actors: [{ data: [] }],
      orders: [{ data: [{ amount_btc: 0.001 }] }],
      tasks: [{ data: [] }],
    });
    const result = await runDailyBrief(client, 50);
    expect(result.briefsSent).toBe(1);
    expect(createNotificationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientUserId: 'u1',
        // The notification opens what it names: a sale opens the store.
        actionUrl: '/dashboard/store',
        metadata: { kind: 'cat_brief' },
      })
    );
    // Yesterday's brief stops counting as unread — they piled up one a day.
    expect(updates).toEqual([
      { table: 'notifications', values: expect.objectContaining({ is_read: true }) },
    ]);
  });

  it('answers within its budget when a query never returns, counting who it did not reach', async () => {
    // The incident: the timer's curl gave up at 120s with 0 bytes, so nothing
    // said how far the run got. A query that hangs forever must not hold the
    // run past its budget.
    const { client } = mockAdmin({
      cat_messages: [{ data: [{ user_id: 'u1' }, { user_id: 'u2' }, { user_id: 'u3' }] }],
    });
    const realFrom = client.from.bind(client);
    (client as unknown as { from: (t: string) => unknown }).from = (table: string) => {
      if (table !== 'notifications') {
        return realFrom(table);
      }
      const hung: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'gte', 'limit']) {
        hung[m] = () => hung;
      }
      hung.then = () => undefined; // never settles
      return hung;
    };

    const started = Date.now();
    const result = await runDailyBrief(client, 50, 50);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(result).toEqual({
      usersConsidered: 3,
      briefsSent: 0,
      errors: 0,
      deferred: 3,
      outOfTime: true,
    });
    expect(createNotificationMock).not.toHaveBeenCalled();
  });
});

describe('runWatchEvaluation', () => {
  const fundingWatch = {
    id: 'w1',
    user_id: 'u1',
    kind: 'funding_reached',
    label: 'Project hit 0.05 BTC!',
    entity_type: 'project',
    entity_id: 'e1',
    target_btc: 0.05,
    created_at: '2026-01-01T00:00:00Z',
  };

  it('fires a funding watch when settled payments reach the target', async () => {
    const { client, updates } = mockAdmin({
      cat_watches: [{ data: [fundingWatch] }],
      payment_intents: [{ data: [{ amount_btc: 0.03 }, { amount_btc: 0.025 }] }],
    });
    const result = await runWatchEvaluation(client);
    expect(result.fired).toBe(1);
    // fired BEFORE notifying — the status update must exist
    expect(updates).toEqual([
      expect.objectContaining({
        table: 'cat_watches',
        values: expect.objectContaining({ status: 'fired' }),
      }),
    ]);
    expect(createNotificationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientUserId: 'u1',
        message: '👁️ Project hit 0.05 BTC!',
        metadata: expect.objectContaining({ kind: 'cat_watch', watchId: 'w1' }),
      })
    );
  });

  it('does not fire below the target', async () => {
    const { client } = mockAdmin({
      cat_watches: [{ data: [fundingWatch] }],
      payment_intents: [{ data: [{ amount_btc: 0.01 }] }],
    });
    const result = await runWatchEvaluation(client);
    expect(result.fired).toBe(0);
    expect(createNotificationMock).not.toHaveBeenCalled();
  });

  it('fires a sale watch only when a paid order arrived after the watch was created', async () => {
    const saleWatch = {
      ...fundingWatch,
      id: 'w2',
      kind: 'sale_received',
      label: 'You made a sale!',
      entity_id: null,
      target_btc: null,
    };
    const { client } = mockAdmin({
      cat_watches: [{ data: [saleWatch] }],
      orders: [{ data: [{ id: 'o1' }] }],
    });
    const result = await runWatchEvaluation(client);
    expect(result.fired).toBe(1);
  });
});

describe('topic watches on the timer spend no key', () => {
  const topicWatch = {
    id: 'w9',
    user_id: 'u1',
    kind: 'topic_match',
    label: 'Someone new is working on longevity',
    entity_type: null,
    entity_id: null,
    target_btc: null,
    topic: 'longevity',
    created_at: '2026-01-01T00:00:00Z',
  };

  it('matches with the vector stored at creation, never embedding', async () => {
    exploreByVectorMock.mockResolvedValue({
      topic: 'longevity',
      hits: [],
      people: [{ userId: 'u2' }],
      degraded: false,
    });
    const { client } = mockAdmin({
      cat_watches: [{ data: [{ ...topicWatch, topic_embedding: '[0.1,0.2]' }] }],
    });
    const result = await runWatchEvaluation(client);
    expect(result.fired).toBe(1);
    expect(exploreByVectorMock).toHaveBeenCalledWith(client, 'u1', 'longevity', [0.1, 0.2]);
    expect(embedMock).not.toHaveBeenCalled();
  });

  it('cannot fire without a stored vector — it does not embed one on the timer', async () => {
    const { client } = mockAdmin({
      cat_watches: [{ data: [{ ...topicWatch, topic_embedding: null }] }],
    });
    const result = await runWatchEvaluation(client);
    expect(result).toEqual({ watchesChecked: 1, fired: 0, errors: 0 });
    expect(exploreByVectorMock).not.toHaveBeenCalled();
    expect(embedMock).not.toHaveBeenCalled();
  });
});

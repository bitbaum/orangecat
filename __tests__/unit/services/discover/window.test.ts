/**
 * The shop window: what stands in front on the home page and on Discover.
 *
 * Seen signed out on 2026-12-31: the home page's row of listings opened with
 * seven passes of one seller, Discover showed an event that had ended in
 * September and led its services with a 13-minute set at CHF 99,999, and every
 * card had a stand-in for a picture. These are the rules that replaced it.
 * Each is a rule for every seller; none hides or changes a listing.
 */
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: () => ({}) }));
vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DISCOVER_ORDER,
  DISCOVER_RAIL_SIZE,
  DISCOVER_SHELF_DEPTH,
  SEARCH_PUBLIC_MAX_ROWS,
  SHOP_WINDOW,
} from '@/config/discover-tabs';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { sellersOf } from '@/services/discover/sellers';
import { buildShelf } from '@/services/discover/view';
import { farOutPrices, fewPerSeller, hitKey, type Sellers } from '@/services/discover/window';
import type { PublicHit } from '@/services/search/public-search';

let day = 0;
/** A listing; each one made is a day newer than the one before. */
function hit(type: PublicHit['type'], id: string, more: Partial<PublicHit> = {}): PublicHit {
  day += 1;
  return {
    type,
    id,
    title: id,
    snippet: '',
    imageUrl: null,
    href: `/${type}/${id}`,
    amount: null,
    currency: null,
    startsAt: null,
    place: null,
    createdAt: new Date(Date.UTC(2026, 0, day)).toISOString(),
    handle: null,
    rank: 0,
    ...more,
  };
}

const owned = (pairs: Array<[PublicHit, string]>): Sellers =>
  Object.fromEntries(pairs.map(([h, seller]) => [hitKey(h), seller]));

const ids = (hits: PublicHit[]) => hits.map(h => h.id);

beforeEach(() => {
  day = 0;
});

describe('one seller cannot fill the row', () => {
  it(`shows at most ${SHOP_WINDOW.perSeller} listings of one seller in "Just listed"`, () => {
    const other = hit('project', 'somebody-elses');
    const passes = Array.from({ length: 7 }, (_, i) => hit('product', `pass-${i}`));
    const sellers = owned([[other, 'b'], ...passes.map((p): [PublicHit, string] => [p, 'studio'])]);

    const { fresh } = buildShelf([other, ...passes], { project: 1, product: 7 }, sellers);

    expect(fresh.filter(h => sellers[hitKey(h)] === 'studio')).toHaveLength(SHOP_WINDOW.perSeller);
    // The seller's two newest, and the other seller's one is not pushed out.
    expect(ids(fresh)).toEqual(['pass-6', 'pass-5', 'somebody-elses']);
  });

  it('counts across kinds: a project and a product of one seller are two', () => {
    const mine = [hit('project', 'a'), hit('product', 'b'), hit('service', 'c')];
    const { fresh } = buildShelf(mine, {}, owned(mine.map((h): [PublicHit, string] => [h, 'me'])));
    expect(ids(fresh)).toEqual(['c', 'b']);
  });

  it('does not cut the kind rails: there every listing of the kind is shown', () => {
    const passes = Array.from({ length: 5 }, (_, i) => hit('product', `pass-${i}`));
    const sellers = owned(passes.map((p): [PublicHit, string] => [p, 'studio']));
    expect(buildShelf(passes, { product: 5 }, sellers).rails[0].hits).toHaveLength(5);
  });

  it('shows the row uncut when nobody knows whose the listings are', () => {
    const passes = Array.from({ length: 5 }, (_, i) => hit('product', `pass-${i}`));
    expect(buildShelf(passes, { product: 5 }).fresh).toHaveLength(5);
  });
});

describe('a listing with a picture stands before one without', () => {
  it('in "Just listed", newest first within each', () => {
    const hits = [
      hit('product', 'old-with', { imageUrl: '/a.png' }),
      hit('product', 'mid-without'),
      hit('service', 'new-with', { imageUrl: '/b.png' }),
      hit('project', 'newest-without'),
    ];
    expect(ids(buildShelf(hits, {}).fresh)).toEqual([
      'new-with',
      'old-with',
      'newest-without',
      'mid-without',
    ]);
  });

  it('in a rail, and a pictured listing beyond the rail moves up into it', () => {
    // As the search answers: newest first.
    const plain = Array.from({ length: DISCOVER_RAIL_SIZE }, (_, i) =>
      hit('service', `plain-${i}`)
    );
    const pictured = hit('service', 'pictured', { imageUrl: '/c.png', createdAt: '2025-01-01' });
    const rail = buildShelf([...plain.reverse(), pictured], { service: 9 }).rails[0].hits;
    expect(rail).toHaveLength(DISCOVER_RAIL_SIZE);
    expect(rail[0].id).toBe('pictured');
  });
});

describe('a price far outside its kind is not put in front', () => {
  const services = () => [
    hit('service', 'sublet', { amount: 200, currency: 'CHF' }),
    hit('service', 'daycare', { amount: 100, currency: 'CHF' }),
    hit('service', 'portrait', { amount: 1000, currency: 'CHF' }),
    hit('service', 'dj-set', { amount: 99_999, currency: 'CHF' }),
  ];

  it('is far out at more than 20 times the median of the others of its kind', () => {
    expect([...farOutPrices(services())]).toEqual(['service:dj-set']);
    // 20 times the median (200) is the edge: at it, not over it.
    const atEdge = [
      ...services().slice(0, 3),
      hit('service', 'edge', { amount: 4000, currency: 'CHF' }),
    ];
    expect(farOutPrices(atEdge).size).toBe(0);
  });

  it('is left out of "Just listed" and stands last in its rail, where it still is', () => {
    const shelf = buildShelf(services().reverse(), { service: 4 });
    expect(ids(shelf.fresh)).not.toContain('dj-set');
    expect(ids(shelf.fresh)).toHaveLength(3);
    expect(ids(shelf.rails[0].hits)).toEqual(['portrait', 'daycare', 'sublet', 'dj-set']);
  });

  it('judges nothing with fewer than three other prices to compare with', () => {
    expect(farOutPrices(services().slice(1)).size).toBe(0);
  });

  it('compares within one kind and one currency only', () => {
    const hits = [
      ...services().slice(0, 3),
      hit('service', 'in-sats', { amount: 99_999, currency: 'SATS' }),
      hit('product', 'a-product', { amount: 99_999, currency: 'CHF' }),
    ];
    expect(farOutPrices(hits).size).toBe(0);
  });

  it('never judges a goal, a free listing or a cheap one', () => {
    const hits = [
      ...services().slice(0, 3),
      hit('service', 'free', { amount: 0, currency: 'CHF' }),
      hit('service', 'one-franc', { amount: 1, currency: 'CHF' }),
      hit('project', 'a-goal', { amount: 5_000_000, currency: 'CHF' }),
      hit('project', 'small-goal-1', { amount: 100, currency: 'CHF' }),
      hit('project', 'small-goal-2', { amount: 100, currency: 'CHF' }),
      hit('project', 'small-goal-3', { amount: 100, currency: 'CHF' }),
    ];
    expect(farOutPrices(hits).size).toBe(0);
  });
});

describe('what the shelf reads', () => {
  // search_public cuts an answer at `lim` rows, newest first across kinds. A
  // shelf that asks for more loses the oldest rows, and with them a kind's rail.
  it('fits in one answer of the search, with more than a rail of each kind', () => {
    expect(DISCOVER_SHELF_DEPTH * DISCOVER_ORDER.length).toBeLessThanOrEqual(
      SEARCH_PUBLIC_MAX_ROWS
    );
    expect(DISCOVER_SHELF_DEPTH).toBeGreaterThan(DISCOVER_RAIL_SIZE);
    const dir = join(process.cwd(), 'supabase', 'migrations');
    const newest = readdirSync(dir)
      .sort()
      .filter(f => readFileSync(join(dir, f), 'utf8').includes('FUNCTION public.search_public('))
      .pop() as string;
    expect(readFileSync(join(dir, newest), 'utf8')).toContain(
      `least(greatest(coalesce(p_limit, 24), 0), ${SEARCH_PUBLIC_MAX_ROWS})`
    );
  });
});

describe('whose a listing is', () => {
  const client = (rows: Record<string, Array<Record<string, unknown>> | Error>) => {
    const asked: Array<{ table: string; columns: string; ids: string[] }> = [];
    return {
      asked,
      from: (table: string) => ({
        select: (columns: string) => ({
          in: async (_column: string, wanted: string[]) => {
            asked.push({ table, columns, ids: wanted });
            const answer = rows[table];
            return answer instanceof Error
              ? { data: null, error: answer }
              : { data: answer ?? [], error: null };
          },
        }),
      }),
    };
  };

  it('is read from the owner column the registry names for each kind', async () => {
    const product = ENTITY_REGISTRY.product;
    const group = ENTITY_REGISTRY.group;
    const db = client({
      [product.tableName]: [{ id: 'p1', [product.userIdField]: 'actor-1' }],
      [group.tableName]: [{ id: 'g1', [group.userIdField]: 'user-9' }],
    });
    const sellers = await sellersOf(db as never, [
      hit('product', 'p1'),
      hit('group', 'g1'),
      hit('profile', 'somebody'),
    ]);
    expect(sellers).toEqual({ 'product:p1': 'actor-1', 'group:g1': 'user-9' });
    expect(db.asked.map(a => a.table).sort()).toEqual(
      ['actors', group.tableName, product.tableName].sort()
    );
  });

  // Seen live after the first release: two projects and the organization of
  // the same person stood in one row, because a project names the actor and an
  // organization the account.
  it('counts a person’s listings and the organization they made as one seller’s', async () => {
    const project = ENTITY_REGISTRY.project;
    const group = ENTITY_REGISTRY.group;
    const db = client({
      [project.tableName]: [
        { id: 'a', [project.userIdField]: 'actor-of-ann' },
        { id: 'b', [project.userIdField]: 'actor-of-ann' },
        { id: 'c', [project.userIdField]: 'actor-of-a-group' },
      ],
      [group.tableName]: [{ id: 'g1', [group.userIdField]: 'ann' }],
      actors: [
        { id: 'actor-of-ann', user_id: 'ann' },
        { id: 'actor-of-a-group', user_id: null },
      ],
    });
    const hits = [
      hit('project', 'a'),
      hit('project', 'b'),
      hit('group', 'g1'),
      hit('project', 'c'),
    ];
    const sellers = await sellersOf(db as never, hits);
    expect(sellers).toEqual({
      'project:a': 'ann',
      'project:b': 'ann',
      'project:c': 'actor-of-a-group',
      'group:g1': 'ann',
    });
    expect(ids(fewPerSeller(hits, sellers))).toEqual(['a', 'b', 'c']);
  });

  it('lets each actor count for itself when the accounts cannot be read', async () => {
    const product = ENTITY_REGISTRY.product;
    const db = client({
      [product.tableName]: [{ id: 'p1', [product.userIdField]: 'actor-1' }],
      actors: new Error('no'),
    });
    await expect(sellersOf(db as never, [hit('product', 'p1')])).resolves.toEqual({
      'product:p1': 'actor-1',
    });
  });

  it('leaves a kind without sellers when its read fails, and keeps the others', async () => {
    const product = ENTITY_REGISTRY.product;
    const service = ENTITY_REGISTRY.service;
    const db = client({
      [product.tableName]: new Error('no'),
      [service.tableName]: [{ id: 's1', [service.userIdField]: 'actor-2' }],
    });
    await expect(
      sellersOf(db as never, [hit('product', 'p1'), hit('service', 's1')])
    ).resolves.toEqual({ 'service:s1': 'actor-2' });
  });
});

describe('an event that is over leaves Discover', () => {
  // The public list is the database's (public_documents): the newest migration
  // that defines it must hold the rule, or the list and its count part again.
  it('by the rule the event page and the ticket functions share', () => {
    const dir = join(process.cwd(), 'supabase', 'migrations');
    const newest = readdirSync(dir)
      .filter(f => f.endsWith('.sql'))
      .sort()
      .filter(f =>
        readFileSync(join(dir, f), 'utf8').includes('FUNCTION public.public_documents()')
      )
      .pop() as string;
    const sql = readFileSync(join(dir, newest), 'utf8');
    const events = sql.slice(sql.indexOf('FROM public.events x'));
    const branch = events.slice(0, events.indexOf('UNION ALL'));
    expect(branch).toContain('AND NOT public.event_has_ended(x)');
  });
});

/**
 * The Cat makes things through the form's create services: the person's own
 * currency, a draft unless asked, and a sentence that says what is stored.
 */
import { entityCreateHandlers } from '@/services/cat/handlers/entities-create';
import { getTableName, type EntityType } from '@/config/entity-registry';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { tableStore } from './helpers/table-store';

let store: ReturnType<typeof tableStore>;
vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/services/actors', () => ({ checkOwnership: async () => true }));
vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: () => store,
  createAdminClient: () => store,
}));

beforeEach(() => {
  store = tableStore({ profiles: [{ id: 'me', currency: 'EUR', username: 'ada', name: 'Ada' }] });
});

async function create(type: EntityType, params: Record<string, unknown>) {
  const result = await entityCreateHandlers[`create_${type}`](
    store as unknown as AnySupabaseClient,
    'me',
    'group-actor',
    params
  );
  return {
    result,
    row: store.tables[getTableName(type)]?.[0],
    said: (result.data as { displayMessage?: string } | undefined)?.displayMessage,
  };
}

describe('money', () => {
  it('takes a bare number in the person’s own currency, never bitcoin', async () => {
    const { row, said } = await create('product', { title: 'Ebook', price: 20 });
    expect(row).toMatchObject({ price: 20, currency: 'EUR', status: 'draft' });
    expect(said).toBe('Product “Ebook”, 20.00 EUR, is a draft. Only you can see it.');
  });

  it('keeps the currency that was named', async () => {
    const { row } = await create('product', { title: 'Ebook', price: 20, currency: 'chf' });
    expect(row).toMatchObject({ price: 20, currency: 'CHF' });
  });

  it('still reads an older card’s price_btc as bitcoin', async () => {
    const { row } = await create('product', { title: 'Ebook', price_btc: 0.001 });
    expect(row).toMatchObject({ price: 0.001, currency: 'BTC' });
  });

  it('asks again for a currency it cannot price in, and saves nothing', async () => {
    const { result, row } = await create('product', { title: 'Ebook', price: 20, currency: 'JPY' });
    expect(result.error).toMatch(/^Nothing was saved\..*not in JPY/);
    expect(row).toBeUndefined();
  });

  it('asks for a price instead of inventing one', async () => {
    const { result } = await create('product', { title: 'Ebook' });
    expect(result.error).toBe('Nothing was saved. The price is missing. Say what it should be.');
  });

  it('asks for the smallest investment instead of inventing one', async () => {
    const { result } = await create('investment', {
      title: 'Bakery',
      description: 'A second oven for the bakery.',
      target_amount: 50000,
    });
    expect(result.error).toContain('The minimum investment is missing.');
  });
});

describe('each type', () => {
  it.each([
    ['service', { hourly_rate: 80 }, { hourly_rate: 80, currency: 'EUR' }, '80.00 EUR an hour'],
    ['project', { goal_amount: 5000 }, { goal_amount: 5000, currency: 'EUR' }, '5,000.00 EUR goal'],
    ['cause', { goal_amount: 100 }, { goal_amount: 100, cause_category: 'Other' }, '100.00 EUR'],
    ['loan', { amount: 500 }, { original_amount: 500, remaining_balance: 500 }, '500.00 EUR'],
    ['asset', { asset_type: 'vehicle' }, { type: 'vehicle', owner_id: 'me' }, 'Asset'],
    ['circle', {}, { status: 'draft', visibility: 'public' }, 'Circle'],
    ['wishlist', {}, { is_active: false, visibility: 'unlisted' }, 'Wishlist'],
    ['research', {}, { status: 'draft', lead_researcher: 'Ada' }, 'Research'],
  ] as const)('a %s is a draft of the acting owner', async (type, params, want, words) => {
    const { result, row, said } = await create(type, { title: 'Oven', ...params });
    expect(result.error).toBeUndefined();
    expect(row).toMatchObject({ ...want, actor_id: 'group-actor' });
    expect(said).toContain(words);
    expect(said).toContain('is a draft. Only you can see it.');
  });

  it('a bot can be used by its owner at once, and by nobody else', async () => {
    const { row, said } = await create('ai_assistant', {
      title: 'Helper',
      system_prompt: 'You help people bake bread.',
    });
    expect(row).toMatchObject({ status: 'active', is_public: false, actor_id: 'group-actor' });
    expect(said).toBe('Bot “Helper” is saved. Only you can see it.');
  });
});

describe('publishing at once', () => {
  it.each([
    ['product', { price: 20 }, { status: 'active' }],
    ['loan', { amount: 500 }, { status: 'active', is_public: true }],
    ['circle', {}, { status: 'active' }],
    ['ai_assistant', { system_prompt: 'You help people bake.' }, { is_public: true }],
    [
      'investment',
      { description: 'A second oven.', target_amount: 900, minimum_investment: 10 },
      { status: 'open', is_public: true },
    ],
  ] as const)('a %s is open to everyone when it says it is live', async (type, params, want) => {
    const { row, said } = await create(type, { title: 'Oven', ...params, publish: true });
    expect(row).toMatchObject(want);
    expect(said).toContain('is live. Anyone can see it.');
  });

  it('a private list stays private, and nobody is told otherwise', async () => {
    const { row, said } = await create('wishlist', {
      title: 'Birthday',
      visibility: 'private',
      publish: true,
    });
    expect(row).toMatchObject({ is_active: true, visibility: 'private' });
    expect(said).toBe('Wishlist “Birthday” is saved. Only you can see it.');
  });
});

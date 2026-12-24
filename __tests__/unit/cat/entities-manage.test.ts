/** The Cat edits, publishes and takes down by the form's rules, and says what is stored. */
import { entityManageHandlers } from '@/services/cat/handlers/entities-manage';
import { getTableName, type EntityType } from '@/config/entity-registry';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { tableStore } from './helpers/table-store';

let owns = true;
vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/services/actors', () => ({ checkOwnership: async () => owns }));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: () => ({}) }));

beforeEach(() => {
  owns = true;
});

async function act(
  action: 'update_entity' | 'publish_entity' | 'archive_entity',
  type: EntityType,
  row: Record<string, unknown>,
  updates?: unknown
) {
  const store = tableStore({
    [getTableName(type)]: [{ id: 'x', actor_id: 'a', user_id: 'me', title: 'Ebook', ...row }],
  });
  const result = await entityManageHandlers[action](
    store as unknown as AnySupabaseClient,
    'me',
    'a',
    { entity_type: type, entity_id: 'x', ...(updates === undefined ? {} : { updates }) }
  );
  const columns = store.writes.map(({ values: { updated_at: _at, ...rest } }) => rest);
  const said = (result.data as { displayMessage?: string } | undefined)?.displayMessage;
  return { result, columns, said };
}

const draftProduct = {
  status: 'draft',
  price: 20,
  currency: 'CHF',
  product_type: 'digital',
  tags: ['a'],
};

describe('update_entity', () => {
  it('changes what the form can change and leaves the rest alone', async () => {
    const { columns, said } = await act('update_entity', 'product', draftProduct, {
      price: 25,
      product_type: 'physical',
    });
    expect(columns).toEqual([{ price: 25, product_type: 'physical' }]);
    expect(said).toBe(
      'Product “Ebook”, 25.00 CHF, is a draft. Only you can see it. Changed: price, product type.'
    );
  });

  it('writes no default for a field nobody named', async () => {
    const { columns } = await act('update_entity', 'product', draftProduct, { title: 'Book' });
    expect(columns).toEqual([{ title: 'Book' }]);
  });

  it('takes the updates as text, and a number written as text', async () => {
    const { columns } = await act('update_entity', 'product', draftProduct, '{"price":"30"}');
    expect(columns).toEqual([{ price: 30 }]);
  });

  it('names the fields it cannot take', async () => {
    const { result, columns, said } = await act('update_entity', 'product', draftProduct, {
      price: 25,
      colour: 'red',
    });
    expect(result.success).toBe(true);
    expect(columns).toEqual([{ price: 25 }]);
    expect(said).toContain('Not changed, because it cannot be set here: colour.');
  });

  it('says what can be changed when nothing it was given can', async () => {
    const { result, columns } = await act('update_entity', 'product', draftProduct, {
      colour: 'red',
    });
    expect(columns).toEqual([]);
    expect(result.error).toMatch(/^Nothing was changed\. You named colour\..*price/);
  });

  it('changes nothing when one value is refused', async () => {
    const { result, columns } = await act('update_entity', 'product', draftProduct, {
      title: 'Book',
      currency: 'DOUBLOONS',
    });
    expect(columns).toEqual([]);
    expect(result.error).toMatch(/^Nothing was changed\. The currency is not accepted:/);
  });

  it('switches a service from hourly to a fixed price', async () => {
    const service = {
      status: 'draft',
      category: 'other',
      hourly_rate: 50,
      fixed_price: null,
      currency: 'CHF',
    };
    const { columns, said } = await act('update_entity', 'service', service, { fixed_price: 200 });
    expect(columns).toEqual([{ fixed_price: 200, hourly_rate: null }]);
    expect(said).toContain('200.00 CHF fixed price');
  });

  it('refuses to leave a service without any price', async () => {
    const service = { status: 'draft', category: 'other', hourly_rate: 50, currency: 'CHF' };
    const { result, columns } = await act('update_entity', 'service', service, {
      hourly_rate: null,
    });
    expect(columns).toEqual([]);
    expect(result.error).toContain('At least one pricing method');
  });

  it('empties a text with null', async () => {
    const { columns } = await act('update_entity', 'product', draftProduct, { description: null });
    expect(columns).toEqual([{ description: null }]);
  });

  it('sends a status through the publishing rules, with the other fields', async () => {
    const loan = { status: 'draft', original_amount: 500, currency: 'CHF', is_public: false };
    const { columns, said } = await act('update_entity', 'loan', loan, {
      title: 'Oven',
      status: 'published',
    });
    expect(columns).toEqual([{ title: 'Oven' }, { status: 'active', is_public: true }]);
    expect(said).toContain('Loan “Oven”, 500.00 CHF, is live. Anyone can see it.');
  });

  it('says the rest is saved when only the status is refused', async () => {
    const { result, columns, said } = await act('update_entity', 'product', draftProduct, {
      price: 25,
      status: 'archived',
    });
    expect(result.success).toBe(true);
    expect(columns).toEqual([{ price: 25 }]);
    expect(said).toContain('The status was not changed.');
  });

  it('does not touch what belongs to somebody else', async () => {
    owns = false;
    const { result, columns } = await act('update_entity', 'product', draftProduct, { price: 1 });
    expect(result.success).toBe(false);
    expect(columns).toEqual([]);
  });

  it('sends a wallet to its own page', async () => {
    const { result } = await act('update_entity', 'wallet', {}, { title: 'Till' });
    expect(result.error).toContain('Wallets are changed on their own page');
  });
});

describe('publish_entity', () => {
  it.each([
    ['event', 'published'],
    ['investment', 'open'],
    ['product', 'active'],
  ] as const)('writes the live status of a %s', async (type, status) => {
    const { columns, said } = await act('publish_entity', type, { status: 'draft' });
    expect(columns[0]).toMatchObject({ status });
    expect(said).toContain('is live. Anyone can see it.');
  });

  it('opens a bot to other people as well', async () => {
    const { columns } = await act('publish_entity', 'ai_assistant', {
      status: 'draft',
      is_public: false,
    });
    expect(columns).toEqual([{ status: 'active', is_public: true }]);
  });

  it('keeps a list its owner made private, and says who sees it', async () => {
    const { columns, said } = await act('publish_entity', 'wishlist', {
      is_active: false,
      visibility: 'private',
    });
    expect(columns).toEqual([{ is_active: true }]);
    expect(said).toContain('Only you can see it.');
    expect(said).not.toContain('live');
  });

  it('brings an archived asset back', async () => {
    const { columns } = await act('publish_entity', 'asset', { status: 'archived' });
    expect(columns).toEqual([{ status: 'draft' }, { status: 'active' }]);
  });

  it('writes nothing when it is live already', async () => {
    const { columns, said } = await act('publish_entity', 'product', { status: 'active' });
    expect(columns).toEqual([]);
    expect(said).toContain('Nothing had to change.');
  });

  it('says a document has nothing to publish', async () => {
    const { result } = await act('publish_entity', 'document', {});
    expect(result.error).toMatch(/^Nothing was published\./);
  });
});

describe('archive_entity', () => {
  it.each([
    ['product', { status: 'active' }, { status: 'draft' }, 'is a draft'],
    ['project', { status: 'active' }, { status: 'draft' }, 'is a draft'],
    ['wishlist', { is_active: true, visibility: 'unlisted' }, { is_active: false }, 'is a draft'],
    ['asset', { status: 'active' }, { status: 'archived' }, 'is archived'],
    ['ai_assistant', { status: 'active', is_public: true }, { status: 'archived' }, 'is archived'],
  ] as const)('takes a %s down to a status its table allows', async (type, row, want, words) => {
    const { columns, said } = await act('archive_entity', type, row);
    expect(columns).toEqual([want]);
    expect(said).toContain(`${words}. Only you can see it. You can publish it again at any time.`);
  });

  it('says a full event stays up', async () => {
    const { result, columns } = await act('archive_entity', 'event', { status: 'full' });
    expect(columns).toEqual([]);
    expect(result.error).toContain('was not taken down. It is still full.');
  });

  it('writes nothing for a draft', async () => {
    const { result, columns } = await act('archive_entity', 'product', { status: 'draft' });
    expect(result.success).toBe(true);
    expect(columns).toEqual([]);
  });
});

/**
 * What saving an edit writes: null empties a number or a date, a field that is
 * not sent stays, and an edit never publishes or unpublishes an asset.
 */
import { NextRequest } from 'next/server';
import { ENTITY_REGISTRY, type EntityType } from '@/config/entity-registry';
import { buildEventUpdatePayload } from '@/domain/events/update-payload';

vi.mock('next/server', async () => ({
  NextRequest: (await import('next/dist/server/web/spec-extension/request')).NextRequest,
  NextResponse: (await import('next/dist/server/web/spec-extension/response')).NextResponse,
}));
vi.mock('@/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/rate-limit', async () => ({
  ...((await vi.importActual('@/lib/rate-limit')) as object),
  rateLimitWriteAsync: async () => ({ success: true, limit: 1, remaining: 1, resetTime: 0 }),
}));
vi.mock('@/services/actors', () => ({ checkOwnership: async () => true }));

const ID = '66666666-6666-4666-8666-666666666666';
let stored: Record<string, unknown> = {};
let written: Record<string, unknown> | null = null;
const client = {
  auth: { getUser: async () => ({ data: { user: { id: 'me' } }, error: null }) },
  from: () => {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'order', 'limit']) {
      q[m] = () => q;
    }
    q.update = (p: Record<string, unknown>) => {
      written = p;
      return q;
    };
    q.single = async () => ({ data: { ...stored, ...written }, error: null });
    q.maybeSingle = q.single;
    return q;
  },
};
vi.mock('@/lib/supabase/server', () => ({ createServerClient: async () => client }));
vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: () => client,
  createAdminClient: () => client,
}));

import { PUT as putService } from '@/app/api/services/[id]/route';
import { PUT as putAsset } from '@/app/api/assets/[id]/route';
import { PUT as putCause } from '@/app/api/causes/[id]/route';
import { PUT as putLoan } from '@/app/api/loans/[id]/route';
import { PUT as putInvestment } from '@/app/api/investments/[id]/route';
import { PUT as putWishlist } from '@/app/api/wishlists/[id]/route';

type Put = (r: NextRequest, c: { params: { id: string } }) => Promise<Response>;

async function save(
  type: EntityType,
  put: unknown,
  body: Record<string, unknown>,
  before: Record<string, unknown> = {}
) {
  written = null;
  stored = { id: ID, user_id: 'me', actor_id: 'a', status: 'active', ...before };
  const response = await (put as Put)(
    new NextRequest(`http://x${ENTITY_REGISTRY[type].apiEndpoint}/${ID}`, {
      method: 'PUT',
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
    }),
    { params: { id: ID } }
  );
  expect({ status: response.status, body: await response.clone().json() }).toMatchObject({
    status: 200,
  });
  return written as unknown as Record<string, unknown>;
}

it('a service switched from hourly to a fixed price stops being hourly', async () => {
  const row = await save('service', putService, {
    title: 'Haircut',
    category: 'beauty',
    hourly_rate: null,
    fixed_price: 60,
    status: 'active',
  });
  expect(row).toMatchObject({ hourly_rate: null, fixed_price: 60 });
  // Not sent: left as it is.
  expect(row).not.toHaveProperty('duration_minutes');
});

describe('an asset keeps its publish state', () => {
  const asset = { title: 'Flat', type: 'real_estate' };

  it.each([
    ['neither for sale nor for rent', {}],
    ['for sale', { is_for_sale: true, sale_price_btc: 0.5 }],
  ])('%s', async (_name, extra) => {
    const row = await save('asset', putAsset, { ...asset, ...extra });
    expect(row).not.toHaveProperty('status');
    expect(row).not.toHaveProperty('public_visibility');
  });

  it('and can have its price taken away', async () => {
    const row = await save('asset', putAsset, { ...asset, sale_price_btc: null });
    expect(row.sale_price_btc).toBeNull();
    expect(row).not.toHaveProperty('estimated_value');
  });
});

it('a cause, a loan and an investment can lose a number or a date', async () => {
  expect(
    await save('cause', putCause, {
      title: 'Trees',
      cause_category: 'Environment',
      goal_amount: null,
    })
  ).toMatchObject({ goal_amount: null });

  const loan = await save('loan', putLoan, {
    title: 'Van',
    description: 'A van for the shop',
    loan_type: 'new_request',
    original_amount: 1000,
    remaining_balance: null,
    interest_rate: null,
    maturity_date: null,
  });
  expect(loan).toMatchObject({ interest_rate: null, maturity_date: null });
  // This column cannot be empty.
  expect(loan).not.toHaveProperty('remaining_balance');

  expect(
    await save('investment', putInvestment, {
      title: 'Solar farm',
      description: 'A share of what the roof earns, paid every year.',
      investment_type: 'revenue_share',
      target_amount: 100,
      minimum_investment: 10,
      term_months: null,
      end_date: null,
    })
  ).toMatchObject({ term_months: null, end_date: null });
});

it('an event can lose its end, its limit and its price', () => {
  expect(
    buildEventUpdatePayload({
      title: 'Gig',
      end_date: null,
      max_attendees: null,
      ticket_price: null,
    })
  ).toMatchObject({ end_date: null, max_attendees: null, ticket_price: null });
});

it('an edit that does not mention who can see a wishlist does not open it', async () => {
  const row = await save('wishlist', putWishlist, { title: 'Birthday', event_date: null });
  expect(row).toMatchObject({ title: 'Birthday', event_date: null });
  expect(row).not.toHaveProperty('visibility');
  expect(row).not.toHaveProperty('is_active');
});

it('changing the amount of a loan nobody has repaid changes what is owed', async () => {
  const loan = { title: 'Van', description: 'A van for the bakery', original_amount: 800 };
  const untouched = { original_amount: 1000, remaining_balance: 1000 };
  expect(await save('loan', putLoan, loan, untouched)).toMatchObject({
    original_amount: 800,
    remaining_balance: 800,
  });
  // Part of it is repaid already: the balance is the owner's to state.
  const partPaid = { original_amount: 1000, remaining_balance: 400 };
  expect((await save('loan', putLoan, loan, partPaid)).remaining_balance).not.toBe(800);
});

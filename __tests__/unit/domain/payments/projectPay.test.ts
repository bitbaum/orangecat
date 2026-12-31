/**
 * Who a project's page offers to pay.
 *
 * A project can be set up for somebody else. Its row keeps the id of whoever
 * created it, also after the owner has taken over, so the ways to be paid
 * must never be read from that column: the page then showed the helper's own
 * ways to be paid on another person's project. And while the owner has not
 * taken the page over it says it cannot receive funds, so it offers no way to
 * pay at all. (That no wallet can be tied to such a page is the database's
 * own rule: __tests__/unit/migrations/an-unclaimed-actor-cannot-be-paid.test.ts.)
 */

import { createFakeSupabase } from '../../../../test-utils/fakeSupabase';

const held = vi.hoisted(() => ({ db: null as unknown as { client: never } }));
const methods = vi.hoisted(() => ({ listPublicPaymentMethods: vi.fn() }));

vi.mock('@/lib/supabase/admin', () => ({
  getAdminClient: () => held.db.client,
  createAdminClient: () => held.db.client,
}));
vi.mock('@/domain/payments/paymentMethodsService', () => methods);
vi.mock('@/domain/payments/encryptionService', () => ({ decrypt: (v: string) => v }));
vi.mock('@/domain/money-routes/service', () => ({ routedWalletId: async () => null }));
vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { resolveProjectPay } from '@/domain/payments/listingPay';

const HELPER = 'user-helper';
const OWNER = 'user-owner';
const TWINT = (of: string) => [{ id: `twint-${of}`, kind: 'twint', label: 'Twint' }];

function world(actor: Record<string, unknown>) {
  held.db = createFakeSupabase(
    {
      // Set up by the helper: the row keeps their id whoever owns the page.
      projects: [{ id: 'p1', user_id: HELPER, actor_id: 'actor-1' }],
      actors: [{ id: 'actor-1', ...actor }],
      wallets: [
        {
          id: 'w-helper',
          profile_id: HELPER,
          lightning_address: 'helper@example.org',
          is_active: true,
          is_primary: true,
        },
        {
          id: 'w-owner',
          profile_id: OWNER,
          lightning_address: 'owner@example.org',
          is_active: true,
          is_primary: true,
        },
      ],
      entity_wallets: [],
    },
    { rpc: { wallet_may_be_paid_for: { data: true } } }
  );
  return held.db.client;
}

beforeEach(() => {
  methods.listPublicPaymentMethods.mockReset();
  methods.listPublicPaymentMethods.mockImplementation(async (id: string) => TWINT(id));
});

describe('a project set up for someone who has not taken it over', () => {
  const unclaimed = { actor_type: 'unclaimed', user_id: null, group_id: null };

  it('offers no way to pay, and reads nobody’s ways to be paid', async () => {
    const pay = await resolveProjectPay(world(unclaimed), 'p1', true);

    expect(pay).toEqual({ payeeUserId: null, sellerReceive: null, otherMethods: [] });
    expect(methods.listPublicPaymentMethods).not.toHaveBeenCalled();
  });

  it('has nobody to pay by the server’s own account of it either', async () => {
    // Not told it is unclaimed: the owner the server records payments for decides.
    const pay = await resolveProjectPay(world(unclaimed), 'p1', false);

    expect(pay.payeeUserId).toBeNull();
    expect(pay.otherMethods).toEqual([]);
    expect(methods.listPublicPaymentMethods).not.toHaveBeenCalled();
  });
});

describe('a project its owner has taken over', () => {
  const taken = { actor_type: 'user', user_id: OWNER, group_id: null };

  it('is paid to the owner, with the owner’s ways, never the helper’s', async () => {
    const pay = await resolveProjectPay(world(taken), 'p1', false);

    expect(pay.payeeUserId).toBe(OWNER);
    expect(pay.otherMethods).toEqual(TWINT(OWNER));
    expect(methods.listPublicPaymentMethods).toHaveBeenCalledTimes(1);
    expect(methods.listPublicPaymentMethods).toHaveBeenCalledWith(OWNER);
    expect(pay.sellerReceive).toEqual({
      method: 'lightning_address',
      address: 'owner@example.org',
    });
  });
});

describe('the project page', () => {
  it('asks for the pay block once, by the resolved payee, and no longer by the row’s creator', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');

    const page = read('src/app/projects/[id]/page.tsx');
    expect(page).toContain('resolveProjectPay(supabase, id, !!unclaimedOwner)');
    expect(page).not.toMatch(/resolveListingPay\(/);

    const client = read('src/components/project/ProjectPageClient.tsx');
    expect(client).toContain('payeeUserId={payeeUserId}');
    // "Add a wallet" is for an owner who can be paid, not for whoever set up a page not taken over.
    expect(client).toContain('{!payable && payeeUserId && (');
    expect(client).not.toMatch(
      /(sellerUserId|sellerProfileId|payeeId|userId)=?:? ?\{?project\.user_id/
    );
  });
});

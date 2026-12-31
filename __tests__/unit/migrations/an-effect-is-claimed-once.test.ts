/**
 * The migration under "an effect happens once".
 *
 * The server claims a payment in the database before the wallet is asked to
 * pay. That only holds when the database refuses a second claim, so these
 * pin the statements that make it refuse. Source-level because DDL is not
 * unit-testable here (the replay workflow builds the schema from zero), and
 * comment-blind because the migration's prose names every identifier.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crewEffect, HOLDING_STATUSES, refundEffect } from '@/domain/events/payoutEffects';

const raw = readFileSync(
  join(process.cwd(), 'supabase/migrations/20261231120000_an_effect_is_claimed_once.sql'),
  'utf8'
);
const sql = raw.replace(/^[ \t]*--.*$/gm, '').replace(/\s+/g, ' ');

describe('one payment per effect', () => {
  it('adds the key and lets one row hold it while pending, unconfirmed or sent', () => {
    expect(sql).toContain(
      'ALTER TABLE public.event_payouts ADD COLUMN IF NOT EXISTS effect_key text;'
    );
    expect(sql).toContain(
      "CREATE UNIQUE INDEX IF NOT EXISTS event_payouts_one_effect ON public.event_payouts (effect_key) WHERE effect_key IS NOT NULL AND status IN ('pending', 'unconfirmed', 'sent');"
    );
  });

  it('holds the key in exactly the statuses the code calls holding', () => {
    const inIndex = sql.match(/event_payouts_one_effect[^;]*status IN \(([^)]*)\)/)?.[1] ?? '';
    const statuses = inIndex.split(',').map(s => s.trim().replace(/'/g, ''));
    expect(statuses.sort()).toEqual([...HOLDING_STATUSES].sort());
  });

  it('names a crew fee by role and person, and a refund by ticket and purchase', () => {
    expect(crewEffect('role-1', 'user-1')).toBe('crew:role-1:user-1');
    expect(refundEffect('ticket-1', 'purchase-1')).toBe('refund:ticket-1:purchase-1');
    // Bought again: another purchase, another effect.
    expect(refundEffect('ticket-1', 'purchase-2')).not.toBe(refundEffect('ticket-1', 'purchase-1'));
  });

  it('drops the index that allowed one sent refund per ticket for ever', () => {
    expect(sql).toContain('DROP INDEX IF EXISTS public.event_payouts_one_refund;');
  });
});

describe('one order per Bitcoin transaction', () => {
  it('writes the transaction on the order and refuses it a second time on that address', () => {
    expect(sql).toContain(
      'ALTER TABLE public.payment_intents ADD COLUMN IF NOT EXISTS onchain_txid text;'
    );
    expect(sql).toContain(
      'CREATE UNIQUE INDEX IF NOT EXISTS payment_intents_one_order_per_transaction ON public.payment_intents (onchain_address, onchain_txid) WHERE onchain_txid IS NOT NULL;'
    );
  });
});

describe('support is written in one’s own name or in nobody’s', () => {
  it('replaces the rule that let any signed-in person write any name', () => {
    expect(sql).toContain(
      'DROP POLICY IF EXISTS "Authenticated users can create support" ON public.project_support;'
    );
    expect(sql).toMatch(
      /CREATE POLICY "Authenticated users can create support" ON public\.project_support FOR INSERT WITH CHECK \( auth\.role\(\) = 'authenticated' AND \(user_id IS NULL OR user_id = \(SELECT auth\.uid\(\)\)\) \);/
    );
  });

  it('can be applied twice', () => {
    expect(sql).not.toMatch(/ADD COLUMN (?!IF NOT EXISTS)/);
    expect(sql).not.toMatch(/CREATE UNIQUE INDEX (?!IF NOT EXISTS)/);
    expect(sql.match(/CREATE POLICY/g)).toHaveLength(
      sql.match(/DROP POLICY IF EXISTS/g)?.length ?? 0
    );
  });
});

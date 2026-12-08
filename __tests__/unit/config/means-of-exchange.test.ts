/**
 * The catalogue of ways to pay is derived, not kept: every rail a person can
 * list, every wallet the guide knows and every currency OrangeCat prices in
 * appears in it, once, with a one-liner, an operator and a start step.
 */
import { describe, expect, it } from 'vitest';
import { EXCHANGE_ENTRIES, EXCHANGE_FAMILIES } from '@/config/means-of-exchange';
import { PAYMENT_METHOD_IDS, PAYMENT_METHODS } from '@/config/payment-methods';
import { WALLET_PROVIDERS } from '@/config/wallet-providers';
import { CURRENCY_CODES } from '@/config/currencies';

const BANNED = /\b(crypto|cryptocurrenc\w*|sats|satoshis?)\b/i;

describe('means of exchange', () => {
  it('has unique ids', () => {
    const ids = EXCHANGE_ENTRIES.map(e => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('carries every listable rail, every wallet and every fiat currency', () => {
    const ids = new Set(EXCHANGE_ENTRIES.map(e => e.id));
    for (const id of PAYMENT_METHOD_IDS.filter(m => m !== 'other')) {
      expect(ids, id).toContain(`rail:${id}`);
    }
    for (const id of Object.keys(WALLET_PROVIDERS)) {
      expect(ids, id).toContain(`wallet:${id}`);
    }
    for (const code of CURRENCY_CODES.filter(c => c !== 'BTC')) {
      expect(ids, code).toContain(`currency:${code}`);
    }
    expect(ids).toContain('bitcoin');
    expect(ids).toContain('lightning');
    expect(ids).toContain('barter');
  });

  it('says what each is, who runs it, and where to start', () => {
    for (const e of EXCHANGE_ENTRIES) {
      expect(e.oneLiner.length, e.id).toBeGreaterThan(10);
      expect(e.runBy.length, e.id).toBeGreaterThan(1);
      expect(e.start.href, e.id).toMatch(e.start.external ? /^https:\/\// : /^\//);
    }
    for (const f of EXCHANGE_FAMILIES) {
      expect(f.entries.length, f.id).toBeGreaterThan(0);
      expect(
        f.entries.some(e => e.lead),
        f.id
      ).toBe(true);
    }
  });

  it('gives every rail an operator and a plain line in the rails registry itself', () => {
    for (const id of PAYMENT_METHOD_IDS) {
      expect(PAYMENT_METHODS[id].about.length, id).toBeGreaterThan(10);
      expect(PAYMENT_METHODS[id].runBy.length, id).toBeGreaterThan(1);
    }
  });

  it('describes coins plainly, never in the house-banned words', () => {
    const text = EXCHANGE_FAMILIES.flatMap(f => [
      f.title,
      f.oneLiner,
      ...f.entries.flatMap(e => [e.name, e.oneLiner, ...e.depth.map(d => d.value)]),
    ]);
    expect(text.filter(t => BANNED.test(t))).toEqual([]);
  });
});

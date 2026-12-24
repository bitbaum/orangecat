/**
 * The amount and the currency in what somebody asked the Cat to make. "25" is
 * 25 in the person's own currency. It used to be stored as 25 bitcoin, because
 * the parameter was called price_btc and the currency was fixed.
 */

import { CURRENCY_CODES, type CurrencyCode } from '@/config/currencies';
import type { CreatableType } from '@/domain/entities/create';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { getProfileCurrency, isCurrencyCode } from '@/services/currency/profileCurrency';

type Row = Record<string, unknown>;

/**
 * Column → the parameter names it is read from, the first one declared. The
 * `_btc` names are no longer offered to the model, but a card confirmed later,
 * or an older conversation, may still carry one, and there the number is bitcoin.
 */
const AMOUNT_NAMES: Partial<Record<CreatableType, Record<string, readonly string[]>>> = {
  product: { price: ['price', 'price_btc'] },
  service: {
    hourly_rate: ['hourly_rate', 'hourly_rate_btc'],
    fixed_price: ['fixed_price', 'price', 'fixed_price_btc', 'price_btc'],
  },
  project: { goal_amount: ['goal_amount', 'goal_btc'] },
  cause: { goal_amount: ['goal_amount', 'target_amount', 'goal_btc'] },
  investment: {
    target_amount: ['target_amount', 'target_amount_btc'],
    minimum_investment: ['minimum_investment', 'minimum_investment_btc'],
  },
  loan: { original_amount: ['amount', 'original_amount', 'amount_btc'] },
};

/** Kept in bitcoin by their tables, so there is no currency to choose. */
const BITCOIN_ONLY: Partial<Record<CreatableType, readonly string[]>> = {
  research: ['funding_goal_btc', 'funding_goal'],
};
/** The goal a study starts with when nobody named one; its table wants an amount. */
const DEFAULT_RESEARCH_GOAL_BTC = 0.001;

interface Named {
  amount: number;
  inBitcoin: boolean;
}

function firstAmount(params: Row, names: readonly string[]): Named | null {
  for (const name of names) {
    const amount = Number(params[name] ?? NaN);
    if (Number.isFinite(amount) && amount > 0) {
      return { amount, inBitcoin: name.endsWith('_btc') };
    }
  }
  return null;
}

/** The currency somebody named, else bitcoin for a `_btc` amount, else their own. */
export async function readCurrency(
  supabase: AnySupabaseClient,
  userId: string,
  named: unknown,
  inBitcoin = false
): Promise<{ currency: CurrencyCode } | { problem: string }> {
  if (typeof named === 'string' && named.trim()) {
    const code = named.trim().toUpperCase();
    return isCurrencyCode(code)
      ? { currency: code }
      : { problem: `Prices here are in ${CURRENCY_CODES.join(', ')}, not in ${named}. Pick one.` };
  }
  return { currency: inBitcoin ? 'BTC' : await getProfileCurrency(supabase, userId) };
}

export async function readMoney(
  supabase: AnySupabaseClient,
  userId: string,
  type: CreatableType,
  params: Row
): Promise<{ columns: Row } | { problem: string }> {
  const bitcoinNames = BITCOIN_ONLY[type];
  if (bitcoinNames) {
    const goal = firstAmount(params, bitcoinNames)?.amount ?? DEFAULT_RESEARCH_GOAL_BTC;
    return { columns: { funding_goal_btc: goal } };
  }
  // An asset has no price of its own yet, but keeps the currency one will be in.
  const names = AMOUNT_NAMES[type] ?? {};
  if (type !== 'asset' && Object.keys(names).length === 0) {
    return { columns: {} };
  }

  const columns: Row = {};
  let inBitcoin = false;
  for (const [column, from] of Object.entries(names)) {
    const found = firstAmount(params, from);
    if (found) {
      columns[column] = found.amount;
      inBitcoin ||= found.inBitcoin;
    }
  }
  // The form offers an hourly rate or a fixed price, never both.
  if (type === 'service' && columns.hourly_rate) {
    delete columns.fixed_price;
  }
  const currency = await readCurrency(supabase, userId, params.currency, inBitcoin);
  return 'problem' in currency ? currency : { columns: { ...columns, ...currency } };
}

/** The amount for a card that asks "do it?", before anything is stored. */
export function askedAmount(type: CreatableType, params: Row): string {
  const names = Object.values(AMOUNT_NAMES[type] ?? { goal: BITCOIN_ONLY[type] ?? [] });
  const found = names.map(from => firstAmount(params, from)).find(amount => amount !== null);
  if (!found) {
    return '';
  }
  const named = typeof params.currency === 'string' ? params.currency.trim().toUpperCase() : '';
  const currency =
    named || (found.inBitcoin || BITCOIN_ONLY[type] ? 'BTC' : 'in your own currency');
  return `${found.amount} ${currency}`;
}

/**
 * Fund together or not at all.
 *
 * An owner names an amount and a day. People say "I'm in" for a sum, and nobody
 * pays before the sums reach the amount. If they do not by that day, nobody
 * pays. OrangeCat never holds the money: once the amount is reached, each
 * person pays the owner directly, with their sum already filled in.
 *
 * The rules that must hold when two people act at once live in the database
 * (20261226170000_fund_together_or_not_at_all.sql).
 */

import { z } from 'zod';

const DAY_MS = 24 * 60 * 60 * 1000;

export const TOGETHER = {
  /** How long after the amount is reached the round stays on the page. Also in together_start(). */
  PAY_DAYS: 30,
  /** One reminder, this long after the amount was reached. */
  REMIND_AFTER_MS: 3 * DAY_MS,
  MIN_OPEN_MS: 60 * 60 * 1000,
  MAX_OPEN_MS: 180 * DAY_MS,
  /** What the form opens at. */
  DEFAULT_OPEN_DAYS: 30,
  /** Not everybody who promises pays, so the form asks for a tenth more than the goal. */
  HEADROOM: 1.1,
  /** Rates move between the promise and the payment: this share of the sum counts as paid. */
  PAID_SHARE: 0.95,
} as const;

const amount = z.number().positive().max(1_000_000_000);

export const togetherStartSchema = z.object({
  target: amount,
  closes_at: z.string().datetime({ offset: true }),
});

export const togetherPromiseSchema = z.object({ amount });

export type TogetherState = 'open' | 'reached' | 'missed' | 'stopped';

/** Whether a promise has been kept. `reported`: they say they paid, the owner has not confirmed. */
export type PromiseState = 'in' | 'unpaid' | 'reported' | 'paid' | 'out';

export interface TogetherPromise {
  id: string;
  name: string;
  username: string | null;
  amount: number;
  state: PromiseState;
}

/** What one viewer may see of a round. Names and sums of others: the owner alone. */
export interface TogetherView {
  id: string;
  state: TogetherState;
  target: number;
  currency: string;
  closesAt: string;
  promised: number;
  people: number;
  mine: { amount: number; state: PromiseState } | null;
  promises: TogetherPromise[] | null;
}

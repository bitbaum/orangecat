/**
 * Savings circles. The members of a group each pay the same sum every week or
 * month, and each time a different one of them receives it all. Everybody ends
 * up with what they put in; those whose turn comes early have it early.
 *
 * They pay each other directly. OrangeCat never holds the money, and cannot get
 * it back from somebody who had their turn and stops paying: it only shows
 * everybody who has paid and who has not.
 */

import { z } from 'zod';
import type { ShownPerson } from '@/domain/profile/shownPeople';
import { CURRENCY_CODES } from './currencies';

export const SAVINGS = {
  /** Also in savings_start() and savings_join(). */
  MIN_PEOPLE: 3,
  MAX_PEOPLE: 20,
  /** Circles in one group that are not finished. */
  MAX_ACTIVE: 5,
  /** A payment is late this many days after its turn, and people are told once. */
  LATE_DAYS: 3,
  /** The first turn is at most this far away. */
  MAX_DAYS_AHEAD: 90,
} as const;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2027-01-31.');

export const savingsCreateSchema = z.object({
  amount: z.number().positive().max(1_000_000_000),
  currency: z.enum(CURRENCY_CODES),
  every: z.enum(['week', 'month']),
});
export type SavingsCreate = z.infer<typeof savingsCreateSchema>;

const turn = z.number().int().positive();

export const savingsStepSchema = z.discriminatedUnion('do', [
  z.object({ do: z.literal('join') }),
  z.object({ do: z.literal('leave') }),
  z.object({ do: z.literal('start'), first_on: day }),
  z.object({ do: z.literal('stop') }),
  z.object({ do: z.literal('paid'), turn }),
  z.object({ do: z.literal('received'), turn, user_id: z.string().uuid() }),
]);
export type SavingsStep = z.infer<typeof savingsStepSchema>;

export type SavingsState = 'gathering' | 'running' | 'done' | 'stopped';
/** `said`: they say they paid, and the one who received it has not confirmed. */
export type SavingsPaymentState = 'waiting' | 'late' | 'said' | 'received';

export type SavingsPerson = ShownPerson;

export interface SavingsTurn {
  turn: number;
  on: string;
  to: SavingsPerson;
  payments: Array<{ person: SavingsPerson; state: SavingsPaymentState }>;
}

export interface SavingsView {
  id: string;
  amount: number;
  currency: string;
  every: 'week' | 'month';
  state: SavingsState;
  /** The reader made it: they start and stop it. */
  mine: boolean;
  joined: boolean;
  people: SavingsPerson[];
  /** Empty until the turns are drawn. */
  turns: SavingsTurn[];
  /** The turn people are paying for now, or the first one while it is still ahead. */
  now: number | null;
}

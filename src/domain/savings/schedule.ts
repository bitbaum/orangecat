/** Whose turn is when, and where each payment stands. Pure: the dates people agreed to. */

import {
  SAVINGS,
  type SavingsPaymentState,
  type SavingsPerson,
  type SavingsState,
  type SavingsTurn,
} from '@/config/savings';
import { stepDate } from '@/domain/barter/schedule';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface CircleDates {
  every: 'week' | 'month';
  first_on: string | null;
  started_at: string | null;
  stopped_at: string | null;
}

export interface PaymentDates {
  turn: number;
  user_id: string;
  received_at: string | null;
}

export const turnDate = (circle: CircleDates, turn: number): string =>
  stepDate(new Date(`${circle.first_on}T00:00:00Z`), circle.every, turn - 1)
    .toISOString()
    .slice(0, 10);

const daysSince = (day: string, now: Date) =>
  Math.floor((now.getTime() - Date.parse(`${day}T00:00:00Z`)) / DAY_MS);

export const isDue = (day: string, now: Date) => daysSince(day, now) >= 0;
export const isLate = (day: string, now: Date) => daysSince(day, now) >= SAVINGS.LATE_DAYS;

/** `seats` in the order of their turns. */
export function turnsOf(
  circle: CircleDates,
  seats: SavingsPerson[],
  payments: PaymentDates[],
  now: Date
): SavingsTurn[] {
  if (!circle.started_at) {
    return [];
  }
  const paid = new Map(payments.map(p => [`${p.turn}:${p.user_id}`, p]));
  return seats.map((to, i) => {
    const turn = i + 1;
    const on = turnDate(circle, turn);
    const stateOf = (person: SavingsPerson): SavingsPaymentState => {
      const payment = paid.get(`${turn}:${person.userId}`);
      return payment
        ? payment.received_at
          ? 'received'
          : 'said'
        : isLate(on, now)
          ? 'late'
          : 'waiting';
    };
    return {
      turn,
      on,
      to,
      payments: seats
        .filter(person => person.userId !== to.userId)
        .map(person => ({ person, state: stateOf(person) })),
    };
  });
}

const settled = (t: SavingsTurn) => t.payments.every(p => p.state === 'received');

/** Done only once everybody has been paid, not when the last day has passed. */
export function savingsState(circle: CircleDates, turns: SavingsTurn[]): SavingsState {
  if (circle.stopped_at) {
    return 'stopped';
  }
  return !circle.started_at ? 'gathering' : turns.every(settled) ? 'done' : 'running';
}

export function currentTurn(turns: SavingsTurn[], now: Date): number | null {
  const due = turns.filter(t => isDue(t.on, now));
  return due.at(-1)?.turn ?? turns[0]?.turn ?? null;
}

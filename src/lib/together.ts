/** The arithmetic of funding together. Pure, shared by the server and the page. */

import { TOGETHER, type PromiseState, type TogetherState } from '@/config/together';

export interface RoundDates {
  closes_at: string;
  reached_at: string | null;
  cancelled_at: string | null;
}

export function roundState(round: RoundDates, now: Date): TogetherState {
  if (round.cancelled_at) {
    return 'stopped';
  }
  if (round.reached_at) {
    return 'reached';
  }
  return new Date(round.closes_at) > now ? 'open' : 'missed';
}

/** A figure people say: 1, 2 or 5 followed by zeros, the nearest one below. */
function roundFigure(value: number): number {
  const unit = 10 ** Math.floor(Math.log10(value));
  const lead = value / unit;
  const figure = (lead >= 5 ? 5 : lead >= 2 ? 2 : 1) * unit;
  return Number(figure.toFixed(8));
}

/** The most one person may promise: half, so that it always takes more than one. */
export const mostOnePerson = (target: number) => target / 2;

/** Three sums to tap: what twenty, ten or five people would each give. */
export function suggestedSums(target: number): number[] {
  return [...new Set([20, 10, 5].map(people => roundFigure(target / people)))];
}

/** The goal with some room, to two figures: 1,000 becomes 1,100. */
export function suggestedTarget(goal: number): number {
  const wanted = goal * TOGETHER.HEADROOM;
  const step = 10 ** (Math.floor(Math.log10(wanted)) - 1);
  return Number((Math.ceil(wanted / step - 1e-9) * step).toFixed(8));
}

/** Where a promise stands once the amount is reached. */
export function promiseState(input: {
  round: TogetherState;
  withdrawn: boolean;
  amount: number;
  paid: number;
  reported: number;
}): PromiseState {
  const enough = input.amount * TOGETHER.PAID_SHARE;
  // A payment outlasts a "no": somebody who stepped back and then paid has paid.
  if (input.round === 'reached' && input.paid >= enough) {
    return 'paid';
  }
  if (input.withdrawn) {
    return 'out';
  }
  if (input.round !== 'reached') {
    return 'in';
  }
  return input.paid + input.reported >= enough ? 'reported' : 'unpaid';
}

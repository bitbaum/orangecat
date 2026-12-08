/**
 * Small readings of a barter shared by the list and the detail page, so a row
 * and its page say the same thing in the same words.
 */

import { BARTER_COPY, type BarterSide } from '@/config/barter';
import type { BarterView } from '@/domain/barter/barterService';

export function otherName(barter: BarterView): string {
  return barter.other.name || (barter.other.username ? `@${barter.other.username}` : 'Someone');
}

/** "One bottle of wine, every month, 36 times" — a side in one line. */
export function sideLine(side: BarterSide): string {
  if (side.every === 'once') {
    return side.gives;
  }
  return `${side.gives}, ${BARTER_COPY.cadence[side.every].toLowerCase()}, ${side.times} times`;
}

/** The caller's side and the other side of the terms. */
export function sidesOf(barter: BarterView): { mine: BarterSide; theirs: BarterSide } {
  return barter.me === 'a'
    ? { mine: barter.terms.a, theirs: barter.terms.b }
    : { mine: barter.terms.b, theirs: barter.terms.a };
}

export function statusLabel(barter: BarterView): string {
  return BARTER_COPY.status[barter.status] ?? barter.status;
}

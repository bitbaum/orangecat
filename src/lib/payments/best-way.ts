/**
 * The way to pay that is opened first.
 *
 * Paying should take a tap, not a decision among a dozen names. So one way is
 * opened, the one this payer most likely has, and every other way is one tap
 * behind "Other ways". In order:
 *
 *   1. what they paid with last time on this device;
 *   2. the way that is at home where they are (Twint in Zurich, Pix in Rio);
 *   3. whatever needs the fewest steps: a link with the amount in it, then a
 *      code to scan, then a number to copy.
 *
 * A way whose details have to be asked for first comes after every way that can
 * be paid now. Nobody's rail is favoured: the order is about steps, and the
 * payer's own choice beats it from then on.
 */

import { PAYMENT_METHODS, type PaymentMethodId } from '@/config/payment-methods';
import type { PublicPaymentMethod } from '@/domain/payments/paymentMethodsService';

/** The native way, beside the ids of the recipient's own rows. */
export const BITCOIN_WAY = 'bitcoin';
/** What a device remembers: the kind of way, so it carries over to the next person paid. */
export type WayKind = PaymentMethodId | typeof BITCOIN_WAY;

export interface PayerPlace {
  /** What this device paid with last. */
  last?: string | null;
  /** The device's time zone, "Europe/Zurich". */
  zone?: string | null;
}

const LAST = 1000;
const ASK_FIRST = -500;
const AT_HOME = 100;

function steps(row: PublicPaymentMethod): number {
  const kind = PAYMENT_METHODS[row.method];
  if (kind.region === 'in_person') {
    return 0;
  }
  if (kind.handleKind === 'address') {
    return 1;
  }
  return kind.payUrl ? 4 : row.holder ? 3 : 2;
}

/** The chosen way's id, or null when there is none. */
export function bestWay(
  bitcoin: boolean,
  methods: readonly PublicPaymentMethod[],
  place: PayerPlace = {}
): string | null {
  const scored = methods.map(row => ({
    id: row.id,
    score:
      steps(row) +
      (row.method === place.last ? LAST : 0) +
      (place.zone && PAYMENT_METHODS[row.method].homeZones?.includes(place.zone) ? AT_HOME : 0) +
      (row.handle ? 0 : ASK_FIRST),
  }));
  if (bitcoin) {
    // One code from any Bitcoin wallet: as few steps as a code to scan.
    scored.unshift({ id: BITCOIN_WAY, score: 3 + (place.last === BITCOIN_WAY ? LAST : 0) });
  }
  // The recipient's own order settles a tie.
  return (
    scored.reduce<{ id: string; score: number } | null>(
      (best, way) => (best && best.score >= way.score ? best : way),
      null
    )?.id ?? null
  );
}

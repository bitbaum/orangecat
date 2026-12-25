'use client';

/**
 * How do you want to pay? Every way the recipient takes, as equals.
 *
 * The payer picks; nothing is picked for them. Bitcoin used to be the page and
 * everything else a list under it, so someone with Twint and no Bitcoin met a
 * Bitcoin button first. One row per way, each saying what happens next.
 */

import { RailGlyph } from '@/components/payment/RailGlyph';
import { PAYMENT_METHODS, PAYMENT_METHODS_COPY, type HandleKind } from '@/config/payment-methods';
import type { PublicPaymentMethod } from '@/domain/payments/paymentMethodsService';
import { cn } from '@/lib/utils';

/** The native way, beside the ids of the recipient's own rows. */
export const BITCOIN_WAY = 'bitcoin';

export function WayChooser({
  bitcoin,
  methods,
  chosen,
  onChoose,
}: {
  bitcoin: boolean;
  methods: PublicPaymentMethod[];
  chosen: string | null;
  onChoose: (way: string) => void;
}) {
  const ways: { id: string; name: string; hint: string; glyph: HandleKind | 'bitcoin' }[] = [
    ...(bitcoin
      ? [
          {
            id: BITCOIN_WAY,
            name: PAYMENT_METHODS_COPY.bitcoinWay,
            hint: PAYMENT_METHODS_COPY.bitcoinWayHint,
            glyph: 'bitcoin' as const,
          },
        ]
      : []),
    ...methods.map(row => ({
      id: row.id,
      name: PAYMENT_METHODS[row.method].name + (row.label ? ` · ${row.label}` : ''),
      hint: row.handle ? PAYMENT_METHODS_COPY.inThatApp : PAYMENT_METHODS_COPY.askFirst,
      glyph: PAYMENT_METHODS[row.method].handleKind,
    })),
  ];

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold uppercase tracking-caps text-fg-tertiary">
        {PAYMENT_METHODS_COPY.chooseHeading}
      </legend>
      <div className="divide-y divide-subtle rounded-lg border border-subtle bg-surface-base">
        {ways.map(way => (
          <label
            key={way.id}
            className={cn(
              'flex min-h-11 cursor-pointer items-center gap-3 px-4 py-3 first:rounded-t-lg last:rounded-b-lg',
              chosen === way.id && 'bg-surface-raised'
            )}
          >
            <RailGlyph kind={way.glyph} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-fg-primary">{way.name}</span>
              <span className="block text-sm text-fg-secondary">{way.hint}</span>
            </span>
            <input
              type="radio"
              name="way-to-pay"
              value={way.id}
              checked={chosen === way.id}
              onChange={() => onChoose(way.id)}
              className="h-5 w-5 shrink-0 accent-current text-fg-primary"
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

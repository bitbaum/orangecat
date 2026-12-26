'use client';

/**
 * How this is paid: the way that is open, and every other one a tap behind it.
 *
 * Nobody should have to pick from a dozen names to hand over five francs, so
 * the likeliest way is already open (bestWay) and named here in one row. "Other
 * ways" lists them all as equals, each saying what happens next, and the choice
 * is remembered on this device.
 */

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { RailGlyph } from '@/components/payment/RailGlyph';
import { PAYMENT_METHODS, PAYMENT_METHODS_COPY, type HandleKind } from '@/config/payment-methods';
import type { PublicPaymentMethod } from '@/domain/payments/paymentMethodsService';
import { BITCOIN_WAY } from '@/lib/payments/best-way';
import { cn } from '@/lib/utils';

function hintFor(row: PublicPaymentMethod): string {
  if (!row.handle) {
    return PAYMENT_METHODS_COPY.askFirst;
  }
  return PAYMENT_METHODS[row.method].region === 'in_person'
    ? PAYMENT_METHODS_COPY.handOver
    : PAYMENT_METHODS_COPY.inThatApp;
}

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
  const [open, setOpen] = useState(false);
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
      hint: hintFor(row),
      glyph: PAYMENT_METHODS[row.method].handleKind,
    })),
  ];

  const current = ways.find(way => way.id === chosen);
  if (current && !open) {
    return (
      <div className="flex min-h-14 items-center gap-3 rounded-lg border border-subtle bg-surface-base px-4 py-2">
        <RailGlyph kind={current.glyph} />
        <span className="min-w-0 flex-1 truncate font-medium text-fg-primary">{current.name}</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-11 shrink-0"
          aria-expanded={false}
          onClick={() => setOpen(true)}
        >
          {PAYMENT_METHODS_COPY.otherWays(ways.length - 1)}
        </Button>
      </div>
    );
  }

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
              onChange={() => {
                onChoose(way.id);
                setOpen(false);
              }}
              // The way already open is confirmed by a tap, which is no change.
              onClick={() => chosen === way.id && setOpen(false)}
              className="h-5 w-5 shrink-0 accent-current text-fg-primary"
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

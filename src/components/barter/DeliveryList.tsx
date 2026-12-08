'use client';

/**
 * One side's deliveries, in due order. Each row: what, when, where it stands,
 * and the one step the reader can take now (mark delivered, confirm received).
 * A long schedule shows what is next and folds the rest behind a button.
 */

import { useState } from 'react';
import { CheckCircle2, Circle, Clock } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { BARTER_COPY, type DeliveryAction } from '@/config/barter';
import type { BarterDeliveryView } from '@/domain/barter/barterService';

/** Done rows beyond these, and future rows beyond the next few, stay folded. */
const SHOWN_AHEAD = 3;

const ICON = { due: Circle, delivered: Clock, confirmed: CheckCircle2 } as const;

export function DeliveryList({
  title,
  rows,
  busyId,
  onAct,
}: {
  title: string;
  rows: BarterDeliveryView[];
  busyId: string | null;
  onAct: (row: BarterDeliveryView, action: DeliveryAction) => void;
}) {
  const [open, setOpen] = useState(false);
  const firstOpen = rows.findIndex(r => r.status !== 'confirmed');
  const start = firstOpen < 0 ? Math.max(0, rows.length - 1) : Math.max(0, firstOpen - 1);
  const shown = open ? rows : rows.slice(start, start + SHOWN_AHEAD);
  const hidden = rows.length - shown.length;

  return (
    <section className="space-y-2">
      <h2 className="mb-0 font-heading text-base font-semibold text-fg-primary">{title}</h2>
      <ul className="divide-y divide-subtle overflow-hidden rounded-lg border border-subtle bg-surface-base">
        {shown.map(row => {
          const Icon = ICON[row.status];
          return (
            <li key={row.id} className="flex min-h-14 items-center gap-3 px-3 py-2">
              <Icon
                className={
                  row.status === 'confirmed'
                    ? 'h-5 w-5 shrink-0 text-status-positive'
                    : 'h-5 w-5 shrink-0 text-fg-tertiary'
                }
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-fg-primary">
                  {row.what}
                </span>
                <span className="block text-xs text-fg-secondary">
                  {row.due_on} · {BARTER_COPY.delivery[row.status]}
                </span>
              </span>
              {row.canAct && (
                <Button
                  variant={row.canAct === 'confirm' ? 'primary' : 'outline'}
                  size="sm"
                  className="shrink-0 pointer-coarse:min-h-11"
                  onClick={() => onAct(row, row.canAct!)}
                  isLoading={busyId === row.id}
                  disabled={busyId !== null}
                >
                  {BARTER_COPY.actions[row.canAct]}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {hidden > 0 && (
        <Button variant="ghost" size="sm" className="w-full" onClick={() => setOpen(true)}>
          {`Show all ${rows.length}`}
        </Button>
      )}
    </section>
  );
}

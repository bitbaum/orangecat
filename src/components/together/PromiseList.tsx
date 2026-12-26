'use client';

import Link from '@/components/ui/Link';
import { Button } from '@/components/ui/Button';
import { ROUTES } from '@/config/routes';
import type { PromiseState, TogetherPromise } from '@/config/together';
import { formatCurrency } from '@/services/currency';

const SAID: Record<PromiseState, string> = {
  in: '',
  unpaid: 'Not paid yet',
  reported: 'Says it is paid',
  paid: 'Paid',
  out: 'Can’t after all',
};

/** Who is in, for the owner alone, in the order they joined. */
export function PromiseList({
  promises,
  currency,
  onRemove,
  busy,
}: {
  promises: TogetherPromise[];
  currency: string;
  /** While it is open the owner can take out a promise they do not believe. */
  onRemove?: (promise: TogetherPromise) => void;
  busy: boolean;
}) {
  if (promises.length === 0) {
    return null;
  }
  return (
    <ul className="divide-y divide-default border-t border-default">
      {promises.map(p => (
        <li key={p.id} className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm">
          <span className="flex min-w-0 items-center">
            {p.username ? (
              <Link
                href={ROUTES.PROFILES.VIEW(p.username)}
                className="flex min-h-11 min-w-0 items-center font-medium text-fg-primary underline-offset-2 hover:underline"
              >
                <span className="truncate">{p.name}</span>
              </Link>
            ) : (
              <span className="block truncate font-medium text-fg-primary">{p.name}</span>
            )}
          </span>
          <span className="flex shrink-0 items-center gap-2 text-right text-fg-primary">
            <span>
              <span className="block tabular-nums">{formatCurrency(p.amount, currency)}</span>
              {SAID[p.state] && (
                <span className={p.state === 'paid' ? 'text-status-positive' : 'text-fg-secondary'}>
                  {SAID[p.state]}
                </span>
              )}
            </span>
            {onRemove && (
              <Button
                variant="ghost"
                size="sm"
                className="min-h-11"
                onClick={() => onRemove(p)}
                disabled={busy}
                aria-label={`Take out ${p.name}`}
              >
                Take out
              </Button>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

'use client';

/**
 * One way to pay — one anatomy for every family: name and one plain line,
 * who runs it, its "start here", and the detail behind a button that says so.
 */

import { useState } from 'react';
import { ArrowRight, ChevronDown, ExternalLink } from 'lucide-react';
import Link from '@/components/ui/Link';
import { WAYS_TO_PAY_COPY, type ExchangeEntry } from '@/config/means-of-exchange';
import { cn } from '@/lib/utils';

const isLink = (value: string) => value.startsWith('/') || value.startsWith('https://');

export function ExchangeRow({ entry, yours }: { entry: ExchangeEntry; yours: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="px-4 py-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="mb-0 flex items-center gap-2 font-medium text-fg-primary">
            <span className="truncate">{entry.name}</span>
            {yours && (
              <span className="shrink-0 rounded-full border border-subtle px-2 text-xs text-fg-secondary">
                {WAYS_TO_PAY_COPY.yours}
              </span>
            )}
          </p>
          <p className="mb-0 mt-0.5 text-sm text-fg-secondary">{entry.oneLiner}</p>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Link
          href={entry.start.href}
          {...(entry.start.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
          className="flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-default px-2 text-center text-sm font-medium text-fg-primary hover:bg-surface-raised"
        >
          <span className="truncate">{entry.start.label}</span>
          {entry.start.external ? (
            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
        </Link>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(v => !v)}
          className="flex min-h-11 items-center justify-center gap-1.5 rounded-md px-2 text-sm text-fg-secondary hover:text-fg-primary"
        >
          {WAYS_TO_PAY_COPY.details}
          <ChevronDown
            className={cn('h-4 w-4 transition-transform', open && 'rotate-180')}
            aria-hidden="true"
          />
        </button>
      </div>
      {open && (
        <dl className="mb-0 mt-2 space-y-2 rounded-md bg-surface-raised p-3 text-sm">
          {entry.depth.map(fact => (
            <div key={fact.label}>
              <dt className="text-fg-secondary">{fact.label}</dt>
              <dd className="mb-0 break-words text-fg-primary">
                {isLink(fact.value) ? (
                  <Link
                    href={fact.value}
                    {...(fact.value.startsWith('https://')
                      ? { target: '_blank', rel: 'noopener noreferrer' }
                      : {})}
                    className="underline underline-offset-4"
                  >
                    {fact.value}
                  </Link>
                ) : (
                  fact.value
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  );
}

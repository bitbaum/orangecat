'use client';

import { useState, type ReactNode } from 'react';
import { NeedsYouRow } from '@/components/needs-you/NeedsYouRow';
import { NEEDS_YOU_COPY } from '@/config/needs-you';
import type { NeedsYouItem } from '@/domain/needs-you/types';
import { DashboardSection } from './DashboardSection';

/** Rows shown before "N more": what fits a phone screen with the heading. */
export const NEEDS_YOU_ROWS = 5;

interface DashboardNeedsYouProps {
  /** Null until the list has answered once. */
  items: NeedsYouItem[] | null;
  failed: boolean;
  onRetry: () => void;
  onSettled: (key: string) => void;
  /** The Cat's questions as cards with their own yes and no, above the rows. */
  children?: ReactNode;
  /** How many cards `children` holds, so "nothing is waiting" is only said when true. */
  cards: number;
}

/**
 * "Needs you" on Home: everything that waits for this person, in one list,
 * from the one source (GET /api/needs-you). Somebody waiting comes first,
 * then what has a time, then what is theirs alone, then the Cat's offers.
 * With nothing waiting it says so in one calm line and takes no more room.
 *
 * What waits and what the Cat suggests are two groups, drawn apart: the
 * header line counts each by its name ("1 thing needs you, and your Cat has 2
 * suggestions"), and a reader should find one row and then two, not three.
 */
export function DashboardNeedsYou({
  items,
  failed,
  onRetry,
  onSettled,
  children,
  cards,
}: DashboardNeedsYouProps) {
  const [all, setAll] = useState(false);
  const rows = items ?? [];
  const waiting = rows.filter(item => item.group !== 'offer');
  const shown = all ? rows : rows.slice(0, NEEDS_YOU_ROWS);
  const hidden = rows.length - shown.length;
  // The list is sorted with the offers last, so each group keeps its order.
  const shownWaiting = shown.filter(item => item.group !== 'offer');
  const shownOffers = shown.filter(item => item.group === 'offer');

  return (
    <DashboardSection id="dashboard-needs-you" title={NEEDS_YOU_COPY.title}>
      <div className="space-y-3">
        {children}
        {items === null && !failed && (
          // The height of the calm line, so the page does not jump when it answers.
          <div className="h-5 w-48 animate-pulse rounded bg-surface-raised" aria-hidden="true" />
        )}
        {items === null && failed && (
          <p className="mb-0 text-sm text-fg-secondary" role="status">
            {NEEDS_YOU_COPY.loadFailed}{' '}
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-11 items-center font-medium text-fg-primary underline underline-offset-2"
            >
              {NEEDS_YOU_COPY.retry}
            </button>
          </p>
        )}
        {items !== null && waiting.length === 0 && cards === 0 && (
          <p className="mb-0 text-sm text-fg-secondary">{NEEDS_YOU_COPY.empty}</p>
        )}
        {shownWaiting.length > 0 && (
          <ul
            aria-label={NEEDS_YOU_COPY.title}
            className="divide-y divide-subtle rounded-lg border border-default bg-surface-base"
          >
            {shownWaiting.map(item => (
              <NeedsYouRow key={item.key} item={item} onSettled={onSettled} />
            ))}
          </ul>
        )}
        {shownOffers.length > 0 && (
          <ul
            aria-label={NEEDS_YOU_COPY.suggestions}
            className="divide-y divide-subtle rounded-lg border border-default bg-surface-base"
          >
            {shownOffers.map(item => (
              <NeedsYouRow key={item.key} item={item} onSettled={onSettled} />
            ))}
          </ul>
        )}
        {hidden > 0 && (
          <button
            type="button"
            onClick={() => setAll(true)}
            className="inline-flex min-h-11 items-center text-sm text-fg-secondary hover:text-fg-primary hover:underline"
          >
            {NEEDS_YOU_COPY.more(hidden)}
          </button>
        )}
      </div>
    </DashboardSection>
  );
}

export default DashboardNeedsYou;

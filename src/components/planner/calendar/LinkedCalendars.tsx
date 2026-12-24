'use client';

/**
 * Which calendars are shown here, named, in one row: "Your entries", then
 * each linked calendar by its own name ("Work", "Family") and where it
 * lives, a mark on one that could not be read last time, and a way to link
 * another. The same row on the calendar and on the to-do list, so the
 * question "which calendar is this?" has one answer wherever it comes up.
 */

import { useEffect, useState } from 'react';
import Link from '@/components/ui/Link';
import { AlertCircle, Link2 } from 'lucide-react';
import { API_ROUTES } from '@/config/api-routes';
import { ROUTES } from '@/config/routes';
import type { FeedProvider, LinkedCalendar } from '@/services/planner/feeds';
import { TryAgain } from '../TryAgain';

export const LINKED_COPY = {
  label: 'Calendars shown',
  own: 'Your entries',
  link: 'Link a calendar',
  manage: 'Manage',
  failed: 'Your linked calendars could not be loaded.',
  notRead: (name: string, reason: string) => `${name} could not be read last time: ${reason}`,
  provider: { google: 'Google', apple: 'Apple', outlook: 'Outlook', other: 'iCal' } as Record<
    FeedProvider,
    string
  >,
} as const;

/** `?connect=1` on the calendar opens its Connect sheet. */
export const CONNECT_PARAM = 'connect';

const chip =
  'inline-flex min-h-9 pointer-coarse:min-h-11 items-center gap-1.5 rounded-full border border-subtle px-3 text-sm text-fg-secondary';

export function LinkedCalendars({
  version = 0,
  onConnect,
}: {
  /** Bumped when a calendar was linked or removed: the row reads again. */
  version?: number;
  /** On the calendar the sheet opens in place; elsewhere the row leads there. */
  onConnect?: () => void;
}) {
  const [calendars, setCalendars] = useState<LinkedCalendar[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let live = true;
    fetch(API_ROUTES.CALENDAR.LINKED)
      .then(res => (res.ok ? res.json() : null))
      .then((json: { data?: { calendars: LinkedCalendar[] } } | null) => {
        if (live) {
          setFailed(!json?.data);
          setCalendars(json?.data?.calendars ?? null);
        }
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [version, again]);

  if (failed) {
    return <TryAgain message={LINKED_COPY.failed} onRetry={() => setAgain(n => n + 1)} />;
  }
  if (!calendars) {
    return null;
  }
  const action = calendars.length > 0 ? LINKED_COPY.manage : LINKED_COPY.link;
  const actionClass = `${chip} min-h-11 text-fg-primary hover:bg-surface-raised`;
  return (
    <ul aria-label={LINKED_COPY.label} className="m-0 flex list-none flex-wrap gap-2 p-0">
      <li className={chip}>{LINKED_COPY.own}</li>
      {calendars.map(cal => (
        <li
          key={cal.id}
          className={chip}
          title={cal.lastError ? LINKED_COPY.notRead(cal.name, cal.lastError) : cal.hint}
        >
          {cal.lastError && (
            <AlertCircle className="h-3.5 w-3.5 text-status-negative" aria-hidden="true" />
          )}
          <span className="text-fg-primary">{cal.name}</span>
          {cal.name !== LINKED_COPY.provider[cal.provider] && (
            <span className="text-fg-tertiary">· {LINKED_COPY.provider[cal.provider]}</span>
          )}
          {cal.lastError && (
            <span className="sr-only">{LINKED_COPY.notRead(cal.name, cal.lastError)}</span>
          )}
        </li>
      ))}
      <li>
        {onConnect ? (
          <button type="button" onClick={onConnect} className={actionClass}>
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            {action}
          </button>
        ) : (
          <Link href={`${ROUTES.DASHBOARD.CALENDAR}?${CONNECT_PARAM}=1`} className={actionClass}>
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            {action}
          </Link>
        )}
      </li>
    </ul>
  );
}

'use client';

/**
 * One entry, tapped. Your own is changed right here; one that is kept
 * somewhere else is shown, with where it is changed and the way there. A
 * to-do opens in its own sheet (todo/TodoSheet.tsx).
 */

import Link from '@/components/ui/Link';
import { ExternalLink } from 'lucide-react';
import { Sheet } from '@bitbaum/chatkit/react';
import { formatTime, isWallTime, type ISODate } from '@bitbaum/whenkit';
import Button from '@/components/ui/Button';
import type { CalendarPageRow } from '@/services/planner/calendar-page';
import { APP_LOCALE } from '@/utils/locale';
import { dayHeading } from '../days';
import { PrepareFor } from '../PrepareFor';
import { askCatHref } from '../task-actions';
import { CALENDAR_COPY } from './copy';
import { OwnEntry } from './OwnEntry';

/** "09:00 – 09:30", as this product writes a time. Pure. */
const timeWords = (row: CalendarPageRow) =>
  row.time
    .split(' to ')
    .map(t => (isWallTime(t) ? formatTime(t, APP_LOCALE) : t))
    .join(' – ');

export function EventSheet({
  row,
  day,
  today,
  onClose,
  onChanged,
  onTaskAdded,
}: {
  /** The entry that was tapped; null closes the sheet. */
  row: CalendarPageRow | null;
  day: ISODate | null;
  today: ISODate;
  onClose: () => void;
  /** It was changed or removed: the calendar reads again. */
  onChanged: () => unknown;
  /** A to-do that prepares for this entry was put on the list. */
  onTaskAdded?: () => void;
}) {
  return (
    <Sheet
      open={row !== null}
      onClose={onClose}
      title={row?.entryId ? CALENDAR_COPY.entry : (row?.title ?? '')}
      closeLabel={CALENDAR_COPY.close}
    >
      {row && day && (
        <div className="oc-planner flex flex-col gap-5 p-4">
          {row.entryId ? (
            <OwnEntry
              key={`${row.entryId}-${day}`}
              id={row.entryId}
              day={day}
              today={today}
              onChanged={onChanged}
              onClose={onClose}
            />
          ) : (
            <Elsewhere row={row} day={day} today={today} />
          )}
          {row.madeBy && row.madeBy !== 'me' && (
            <p className="mb-0 text-sm text-fg-secondary">
              {CALENDAR_COPY.madeBy(row.madeBy, row.madeByName)}
            </p>
          )}
          {day >= today && (
            <PrepareFor
              key={`${day}-${row.title}`}
              entry={{ title: row.title, day, time: row.time, location: row.location }}
              today={today}
              onAdded={onTaskAdded}
            />
          )}
          <Link
            href={askCatHref(
              CALENDAR_COPY.askCatAbout(row.title, `${dayHeading(day, today)}, ${timeWords(row)}`)
            )}
            className="inline-flex min-h-11 items-center text-sm text-fg-secondary underline underline-offset-2"
          >
            {CALENDAR_COPY.askCat}
          </Link>
        </div>
      )}
    </Sheet>
  );
}

/** One that is not kept here: what it says, and where it is changed. */
function Elsewhere({ row, day, today }: { row: CalendarPageRow; day: ISODate; today: ISODate }) {
  const provider = row.source === 'google' ? 'google' : (row.provider ?? 'other');
  const kept = CALENDAR_COPY.changedAt[provider];
  const facts = [
    { name: CALENDAR_COPY.when, value: `${dayHeading(day, today)} · ${timeWords(row)}` },
    { name: CALENDAR_COPY.where, value: row.location },
    { name: CALENDAR_COPY.notes, value: row.notes },
  ].filter(f => f.value);
  return (
    <>
      <dl className="m-0 flex flex-col gap-3">
        {facts.map(f => (
          <div key={f.name}>
            <dt className="text-xs uppercase tracking-wide text-fg-tertiary">{f.name}</dt>
            <dd className="m-0 whitespace-pre-wrap text-base text-fg-primary">{f.value}</dd>
          </div>
        ))}
      </dl>
      {row.href ? (
        <>
          <p className="mb-0 text-sm text-fg-secondary">
            {row.source === 'booking' ? CALENDAR_COPY.bookingHere : CALENDAR_COPY.eventHere}
          </p>
          <Button href={row.href} variant="primary">
            {row.source === 'booking' ? CALENDAR_COPY.openBooking : CALENDAR_COPY.openEvent}
          </Button>
        </>
      ) : (
        <>
          <p className="mb-0 text-sm text-fg-secondary">
            {CALENDAR_COPY.changedThere(row.calendarName ?? kept?.name ?? null)}
          </p>
          {kept && (
            <a
              href={kept.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 text-sm text-fg-primary underline underline-offset-2"
            >
              {CALENDAR_COPY.openThere(kept.name)}
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
        </>
      )}
    </>
  );
}

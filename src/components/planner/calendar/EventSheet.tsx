'use client';

/**
 * One entry, tapped: what, when, where, who put it there, and Remove for an
 * entry of your own. A task due that day leads to the to-do list instead.
 */

import { useState } from 'react';
import Link from '@/components/ui/Link';
import { Sheet } from '@bitbaum/chatkit/react';
import { formatTime, isWallTime, type ISODate } from '@bitbaum/whenkit';
import { DayStrip } from '@bitbaum/whenkit/react';
import Button from '@/components/ui/Button';
import { ROUTES } from '@/config/routes';
import type { CalendarPageRow } from '@/services/planner/calendar-page';
import { APP_LOCALE } from '@/utils/locale';
import { dayHeading } from '../days';
import { PrepareFor } from '../PrepareFor';
import { HandOver, type Bot } from '../HandOver';
import { askCatHref } from '../task-actions';
import { CALENDAR_COPY } from './copy';

export function EventSheet({
  open,
  row,
  day,
  today,
  busy,
  onClose,
  onRemove,
  onTaskDone,
  onTaskMove,
  onTaskPlan,
  onTaskAdded,
  bots,
  onTaskHandOver,
}: {
  open: boolean;
  row: CalendarPageRow | null;
  day: ISODate | null;
  today: ISODate;
  busy: boolean;
  onClose: () => void;
  onRemove: (entryId: string) => void;
  onTaskDone: (row: CalendarPageRow) => void;
  onTaskMove: (row: CalendarPageRow, day: ISODate) => void;
  /** Give the task an hour: opens the add sheet with its words, on its day. */
  onTaskPlan: (row: CalendarPageRow, day: ISODate) => void;
  /** A to-do that prepares for this entry was put on the list. */
  onTaskAdded?: () => void;
  /** The person's own bots, to hand a task to. */
  bots: Bot[] | null;
  onTaskHandOver: (row: CalendarPageRow, bot: Bot) => void;
}) {
  const [moving, setMoving] = useState(false);
  const time = row
    ? row.time
        .split(' to ')
        .map(t => (isWallTime(t) ? formatTime(t, APP_LOCALE) : t))
        .join(' – ')
    : '';
  return (
    <Sheet open={open} onClose={onClose} title={row?.title ?? ''} closeLabel={CALENDAR_COPY.close}>
      {row && day && (
        <div className="flex flex-col gap-4 p-4">
          <dl className="m-0 flex flex-col gap-3">
            <div>
              <dt className="text-xs uppercase tracking-wide text-fg-tertiary">When</dt>
              <dd className="m-0 text-base text-fg-primary">
                {dayHeading(day, today)} · {time}
              </dd>
            </div>
            {row.location && (
              <div>
                <dt className="text-xs uppercase tracking-wide text-fg-tertiary">Where</dt>
                <dd className="m-0 text-base text-fg-primary">{row.location}</dd>
              </div>
            )}
            {(row.madeBy || row.calendarName || CALENDAR_COPY.source[row.source]) && (
              <div>
                <dt className="text-xs uppercase tracking-wide text-fg-tertiary">From</dt>
                <dd className="m-0 text-base text-fg-primary">
                  {row.madeBy
                    ? CALENDAR_COPY.madeBy(
                        row.madeBy,
                        row.madeByName ?? bots?.find(b => b.id === row.madeBy)?.title
                      )
                    : row.calendarName
                      ? `Your ${row.calendarName} calendar`
                      : CALENDAR_COPY.source[row.source]}
                </dd>
              </div>
            )}
          </dl>
          {!row.taskId && day >= today && (
            <PrepareFor
              key={`${day}-${row.title}`}
              entry={{ title: row.title, day, time: row.time, location: row.location }}
              today={today}
              onAdded={onTaskAdded}
            />
          )}
          {row.entryId && row.repeats && (
            <p className="m-0 text-sm text-fg-secondary">{CALENDAR_COPY.repeats(row.repeats)}</p>
          )}
          {row.entryId ? (
            <Button
              type="button"
              variant="danger"
              disabled={busy}
              onClick={() => onRemove(row.entryId as string)}
            >
              {CALENDAR_COPY.remove}
            </Button>
          ) : row.taskId ? (
            <>
              <Button
                type="button"
                variant="primary"
                disabled={busy}
                onClick={() => onTaskDone(row)}
              >
                {CALENDAR_COPY.taskDone}
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" onClick={() => onTaskPlan(row, day)}>
                  {CALENDAR_COPY.taskPlan}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  aria-expanded={moving}
                  onClick={() => setMoving(m => !m)}
                >
                  {CALENDAR_COPY.taskMove}
                </Button>
              </div>
              {moving && (
                <DayStrip
                  label={CALENDAR_COPY.taskMove}
                  today={today}
                  days={7}
                  locale={APP_LOCALE}
                  value={day}
                  otherDateLabel={CALENDAR_COPY.quick.otherDate}
                  onChange={next => {
                    setMoving(false);
                    if (next.date && next.date !== day) {
                      onTaskMove(row, next.date);
                    }
                  }}
                />
              )}
              <HandOver bots={bots} busy={busy} onPick={bot => onTaskHandOver(row, bot)} />
              <Link href={ROUTES.DASHBOARD.TASKS} className="text-sm text-fg-secondary underline">
                {CALENDAR_COPY.openTasks}
              </Link>
            </>
          ) : row.href ? (
            <Button href={row.href} variant="primary">
              {row.source === 'booking' ? CALENDAR_COPY.openBooking : CALENDAR_COPY.openEvent}
            </Button>
          ) : null}
          <Link
            href={askCatHref(
              CALENDAR_COPY.askCatAbout(row.title, `${dayHeading(day, today)}, ${time}`)
            )}
            className="inline-flex min-h-11 items-center text-sm text-fg-secondary underline underline-offset-2"
          >
            {CALENDAR_COPY.askCat}
          </Link>
          {row.source === 'google' && (
            <Link
              href={ROUTES.DASHBOARD.CAT_SETTINGS}
              className="text-sm text-fg-secondary underline"
            >
              Google calendar settings
            </Link>
          )}
        </div>
      )}
    </Sheet>
  );
}

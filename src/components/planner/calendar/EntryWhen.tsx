'use client';

/** When an entry is: its day, its time, how long, how often. */
import { useState } from 'react';
import { formatLength, isWallTime, type ISODate } from '@bitbaum/whenkit';
import { ChipGroup, DayStrip } from '@bitbaum/whenkit/react';
import Input from '@/components/ui/Input';
import type { CalendarEntry } from '@/services/planner/entry-shape';
import { APP_LOCALE } from '@/utils/locale';
import { dayHeading } from '../days';
import { LENGTHS } from '../QuickAdd';
import { RepeatChips, TimeChips } from '../WhenChips';
import { CALENDAR_COPY as C } from './copy';
import type { EntryEdit } from './entry-calls';

/** How long it lasts, in minutes; null when no end was said. Pure. */
const minutesOf = (entry: Pick<CalendarEntry, 'start' | 'end' | 'all_day'>) =>
  entry.all_day || !entry.end
    ? null
    : Math.round((Date.parse(entry.end) - Date.parse(entry.start)) / 60_000);

/** The start as the planner reads it: a day alone is a whole day. Pure. */
const startText = (day: ISODate, time: string | null) => (time ? `${day}T${time}` : day);

export function EntryWhen({
  entry,
  day,
  today,
  onDay,
  save,
}: {
  entry: CalendarEntry;
  /** The day it is shown on: one that repeats is moved from the day that was tapped. */
  day: ISODate;
  today: ISODate;
  onDay: (day: ISODate) => void;
  save: (edit: EntryEdit) => Promise<string | null>;
}) {
  const [error, setError] = useState<string | null>(null);
  const said = entry.start.slice(11, 16);
  const time = !entry.all_day && isWallTime(said) ? said : null;
  const minutes = minutesOf(entry);
  const lengths =
    minutes && !LENGTHS.includes(minutes) ? [...LENGTHS, minutes].sort((a, b) => a - b) : LENGTHS;
  const change = async (edit: EntryEdit) => {
    const refused = await save(edit);
    setError(refused);
    return !refused;
  };

  return (
    <div className="flex flex-col gap-3">
      {day < today && <p className="mb-0 text-sm text-fg-secondary">{dayHeading(day, today)}</p>}
      <DayStrip
        label={C.quick.when}
        today={today}
        locale={APP_LOCALE}
        value={day}
        otherDateLabel={C.quick.otherDate}
        onChange={next => {
          const to = next.date;
          if (to && to !== day) {
            void change({ start: startText(to, time) }).then(kept => kept && onDay(to));
          }
        }}
      />
      <TimeChips
        label={C.quick.time}
        none={C.allDay}
        value={time}
        exact
        onChange={next =>
          void change({
            start: startText(day, next),
            // A whole day given a time lasts an hour, as a new entry does.
            ...(next && !time ? { minutes: 60 } : {}),
          })
        }
      />
      {time ? (
        <ChipGroup<number>
          label={C.quick.length}
          options={lengths.map(m => ({ value: m, label: formatLength(m, APP_LOCALE) }))}
          value={minutes}
          onChange={m => void change({ start: startText(day, time), minutes: m })}
        />
      ) : (
        !entry.repeats && (
          <Input
            type="date"
            label={C.lastDay}
            min={day}
            value={entry.end ?? day}
            onChange={e => {
              if (e.target.value >= day) {
                void change({ end: e.target.value });
              }
            }}
          />
        )
      )}
      <RepeatChips
        value={entry.repeats}
        onChange={repeats =>
          // When it stops repeating, the day on the screen is the one that stays.
          void change(repeats ? { repeats } : { start: startText(day, time), repeats: null })
        }
      />
      {entry.repeats && (
        <p className="mb-0 text-sm text-fg-secondary">{C.repeats(entry.repeats.words)}</p>
      )}
      {error && (
        <p role="alert" className="mb-0 text-sm text-status-negative">
          {error}
        </p>
      )}
    </div>
  );
}

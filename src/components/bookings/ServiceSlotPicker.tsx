'use client';

/**
 * Picking a time for a service: the same rows as whenkit's
 * BookingRequestPicker (when · day · start · for how long · the sentence),
 * with one difference that matters. The start times are the ones the
 * provider is really free at that day, asked from the server
 * (/api/bookings/slots), not every time inside opening hours. Nobody taps a
 * time and is then told it was taken.
 *
 * Built from whenkit's own DayStrip and ChipGroup and its `wk-` classes, so
 * it looks and behaves as the package's picker does. It lives here until
 * the package's picker can be given the day's times; then this file goes.
 */

import { useEffect, useState } from 'react';
import {
  DEFAULT_HOURS,
  describeRequest,
  formatLength,
  formatTime,
  lengthOptions,
  todayIn,
  weekday,
  type BookingChoice,
  type ISODate,
  type WallTime,
} from '@bitbaum/whenkit';
import { ChipGroup, DayStrip, DEFAULT_PICKER_WORDS as W } from '@bitbaum/whenkit/react';
import { API_ROUTES } from '@/config/api-routes';
import type { BookingShape } from '@/domain/bookings/shape';
import type { ServiceFreeTimes } from '@/services/scheduling/service-slots';
import { APP_LOCALE } from '@/utils/locale';

export const SLOT_PICKER_COPY = {
  loading: 'Looking for free times…',
  full: 'Nothing is free that day. Try another day, or choose “I’m flexible” and the provider suggests a time.',
  unknown: 'Free times could not be read just now. Try another day, or choose “I’m flexible”.',
  zone: (zone: string) => `Times in ${zone}.`,
} as const;

type Slot = Extract<BookingChoice, { kind: 'slot' }>;
type Loaded = { key: string; times: WallTime[] | null };

/** The free start times for a day and a length; `null` while unknown, `'failed'` when unreadable. */
function useFreeTimes(serviceId: string, day: ISODate | null, minutes: number, zone: string) {
  const key = day ? `${serviceId}|${day}|${minutes}|${zone}` : '';
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    if (!day) {
      return;
    }
    const controller = new AbortController();
    const q = new URLSearchParams({ bookable_id: serviceId, day, zone, minutes: String(minutes) });
    fetch(`${API_ROUTES.BOOKINGS.SLOTS}?${q.toString()}`, { signal: controller.signal })
      .then(res => (res.ok ? res.json() : null))
      .then((body: { data?: ServiceFreeTimes } | null) =>
        setLoaded({ key, times: body?.data?.times ?? null })
      )
      .catch(error => {
        if ((error as { name?: string }).name !== 'AbortError') {
          setLoaded({ key, times: null });
        }
      });
    return () => controller.abort();
  }, [serviceId, day, minutes, zone, key]);
  if (!day || loaded?.key !== key) {
    return null;
  }
  return loaded.times ?? 'failed';
}

export function ServiceSlotPicker({
  serviceId,
  shape,
  zone,
  value,
  onChange,
}: {
  serviceId: string;
  shape: BookingShape;
  /** The zone the times are read in: the listing's, else the booker's. */
  zone: string;
  value: BookingChoice | null;
  onChange: (choice: BookingChoice) => void;
}) {
  const today = todayIn(zone);
  const hours = shape.hours ?? DEFAULT_HOURS;
  const lengths = shape.lengths?.length ? shape.lengths : lengthOptions(hours);
  const empty: Slot = { kind: 'slot', date: null, time: null, lengthMinutes: lengths[0] ?? 60 };
  const choice: BookingChoice = value ?? empty;
  const slot = choice.kind === 'slot' ? choice : null;
  const length = slot?.lengthMinutes ?? lengths[0] ?? 60;
  const closed = (d: ISODate) =>
    shape.openWeekdays ? !shape.openWeekdays.includes(weekday(d)) : false;
  const free = useFreeTimes(serviceId, slot?.date ?? null, length, zone);

  // A time chosen for one length may not be free for a longer one.
  const chosen = slot?.time ?? null;
  useEffect(() => {
    if (slot && chosen && Array.isArray(free) && !free.includes(chosen)) {
      onChange({ ...slot, time: null });
    }
    // Only when the day's free times arrive or change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [free]);

  const summary = describeRequest(choice, { locale: APP_LOCALE, today });
  return (
    <div className="wk-picker">
      <ChipGroup<'exact' | 'flexible'>
        label={W.mode}
        hideLabel
        value={slot ? 'exact' : 'flexible'}
        options={[
          { value: 'exact', label: W.modeExact },
          { value: 'flexible', label: W.modeFlexible },
        ]}
        onChange={mode => onChange(mode === 'flexible' ? { kind: 'flexible', date: null } : empty)}
      />
      {choice.kind === 'flexible' && (
        <>
          <DayStrip
            label={W.preferredDay}
            today={today}
            locale={APP_LOCALE}
            value={choice.date}
            allowClear
            isDisabled={closed}
            otherDateLabel={W.otherDate}
            onChange={({ date }) => onChange({ kind: 'flexible', date })}
          />
          <p className="wk-hint">{W.flexibleHint}</p>
        </>
      )}
      {slot && (
        <>
          <DayStrip
            label={W.day}
            today={today}
            locale={APP_LOCALE}
            value={slot.date}
            isDisabled={closed}
            otherDateLabel={W.otherDate}
            onChange={({ date }) => onChange({ ...slot, date, time: null, lengthMinutes: length })}
          />
          {slot.date && lengths.length > 1 && (
            <ChipGroup<number>
              label={W.length}
              value={length}
              options={lengths.map(m => ({ value: m, label: formatLength(m, APP_LOCALE) }))}
              onChange={lengthMinutes => onChange({ ...slot, lengthMinutes })}
            />
          )}
          {slot.date &&
            (free === null ? (
              <p className="wk-hint" role="status">
                {SLOT_PICKER_COPY.loading}
              </p>
            ) : free === 'failed' ? (
              <p className="wk-hint" role="status">
                {SLOT_PICKER_COPY.unknown}
              </p>
            ) : free.length === 0 ? (
              <p className="wk-hint" role="status">
                {SLOT_PICKER_COPY.full}
              </p>
            ) : (
              <>
                <ChipGroup<string>
                  label={W.time}
                  value={slot.time}
                  options={free.map(t => ({ value: t, label: formatTime(t, APP_LOCALE) }))}
                  onChange={time => onChange({ ...slot, time, lengthMinutes: length })}
                />
                <p className="wk-hint">{SLOT_PICKER_COPY.zone(zone)}</p>
              </>
            ))}
        </>
      )}
      <p className="wk-summary" aria-live="polite" data-empty={summary ? undefined : true}>
        {summary}
      </p>
    </div>
  );
}

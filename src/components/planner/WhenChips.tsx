'use client';

/**
 * The time and the repeat as taps, for a to-do and a calendar entry alike.
 * The hours people start things at are chips; any other minute is one field
 * beside them.
 */
import { useEffect, useMemo, useRef } from 'react';
import { formatTime, isWallTime, type WallTime } from '@bitbaum/whenkit';
import { ChipGroup } from '@bitbaum/whenkit/react';
import Input from '@/components/ui/Input';
import { parseRule, type Repeats } from '@/services/planner/repeat';
import { APP_LOCALE } from '@/utils/locale';

const NO_TIME = 'none';
const HOURS: WallTime[] = Array.from(
  { length: 15 },
  (_, i) => `${String(i + 7).padStart(2, '0')}:00`
);

export const WHEN_CHIPS_COPY = {
  exact: 'Another time',
  repeat: 'Repeat',
  once: 'Once',
  'FREQ=DAILY': 'Every day',
  'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR': 'Weekdays',
  'FREQ=WEEKLY': 'Every week',
  'FREQ=MONTHLY': 'Every month',
  'FREQ=YEARLY': 'Every year',
} as const;

export function TimeChips({
  label,
  none,
  value,
  onChange,
  exact = false,
}: {
  label: string;
  /** What no time is called: "All day", "No time". Left out where a time is needed. */
  none?: string;
  value: WallTime | null;
  onChange: (time: WallTime | null) => void;
  /** Offer a field for the minutes the chips do not have. */
  exact?: boolean;
}) {
  const times = useMemo(
    () => (value && !HOURS.includes(value) ? [...HOURS, value].sort() : HOURS),
    [value]
  );
  // The chosen time is brought into view: nine in the morning said in a line
  // would otherwise be selected just off the edge of the row.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    row.current
      ?.querySelector<HTMLElement>('[data-selected]')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [value]);
  return (
    <div ref={row} className="flex flex-col gap-2">
      <ChipGroup<string>
        label={label}
        className="oc-planner-times"
        options={[
          ...(none ? [{ value: NO_TIME, label: none }] : []),
          ...times.map(t => ({ value: t, label: formatTime(t, APP_LOCALE) })),
        ]}
        value={value ?? NO_TIME}
        onChange={next => onChange(next === NO_TIME ? null : next)}
      />
      {exact && (
        <div className="w-36">
          <Input
            type="time"
            aria-label={`${label}: ${WHEN_CHIPS_COPY.exact}`}
            // Kept when it is left, not at every digit of "14:3".
            key={value ?? NO_TIME}
            defaultValue={value ?? ''}
            onBlur={e => {
              if (isWallTime(e.target.value) && e.target.value !== value) {
                onChange(e.target.value);
              }
            }}
          />
        </div>
      )}
    </div>
  );
}

const CHOICES = [
  'FREQ=DAILY',
  'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
  'FREQ=WEEKLY',
  'FREQ=MONTHLY',
  'FREQ=YEARLY',
] as const;

/** Which of the choices a stored rule is; the rule itself when it is none of them. Pure. */
export function repeatChoiceOf(repeats: Repeats | null): string {
  if (!repeats) {
    return 'once';
  }
  const rule = parseRule(repeats.rule);
  if (!rule || rule.interval !== 1 || (rule.freq === 'WEEKLY' && rule.days.length > 1)) {
    return CHOICES.find(c => c === repeats.rule) ?? repeats.rule;
  }
  return rule.freq === 'WEEKLY' ? 'FREQ=WEEKLY' : `FREQ=${rule.freq}`;
}

export function RepeatChips({
  value,
  onChange,
}: {
  value: Repeats | null;
  /** A rule, or null for once. */
  onChange: (rule: string | null) => void;
}) {
  const chosen = repeatChoiceOf(value);
  const other = value && chosen === value.rule && !(CHOICES as readonly string[]).includes(chosen);
  return (
    <ChipGroup<string>
      label={WHEN_CHIPS_COPY.repeat}
      options={[
        { value: 'once', label: WHEN_CHIPS_COPY.once },
        ...CHOICES.map(c => ({ value: c, label: WHEN_CHIPS_COPY[c] })),
        ...(other
          ? [{ value: chosen, label: value.words.charAt(0).toUpperCase() + value.words.slice(1) }]
          : []),
      ]}
      value={chosen}
      onChange={next => {
        if (next !== chosen) {
          onChange(next === 'once' ? null : next);
        }
      }}
    />
  );
}

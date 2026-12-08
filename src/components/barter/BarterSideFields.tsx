'use client';

/**
 * One side of a barter: what is given, how often, how many times, from when.
 * Both sides are this one shape, so the two halves of the trade read alike.
 */

import Textarea from '@/components/ui/Textarea';
import { Input } from '@/components/ui/Input';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import {
  BARTER_CADENCES,
  BARTER_COPY,
  BARTER_MAX_TIMES,
  BARTER_WHAT_MAX_LENGTH,
  type BarterCadence,
  type BarterSide,
} from '@/config/barter';

const CADENCE_ITEMS = BARTER_CADENCES.map(value => ({
  value,
  label: BARTER_COPY.cadence[value],
}));

export function BarterSideFields({
  legend,
  placeholder,
  value,
  onChange,
}: {
  legend: string;
  placeholder: string;
  value: BarterSide;
  onChange: (next: BarterSide) => void;
}) {
  const set = (patch: Partial<BarterSide>) => onChange({ ...value, ...patch });
  return (
    <fieldset className="space-y-3 rounded-lg border border-subtle bg-surface-base p-4">
      <legend className="px-1 font-heading text-base font-semibold text-fg-primary">
        {legend}
      </legend>
      <Textarea
        multiline={false}
        aria-label={legend}
        value={value.gives}
        onValueChange={gives => set({ gives })}
        placeholder={placeholder}
        maxLength={BARTER_WHAT_MAX_LENGTH}
      />
      <div className="space-y-1">
        <span className="text-sm font-medium text-fg-primary">{BARTER_COPY.form.every}</span>
        <SegmentedControl<BarterCadence>
          label={`${legend}: ${BARTER_COPY.form.every}`}
          items={CADENCE_ITEMS}
          value={value.every}
          onChange={every => set({ every, times: every === 'once' ? 1 : Math.max(value.times, 2) })}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Input
          label={BARTER_COPY.form.startsOn}
          type="date"
          value={value.starts_on}
          onChange={e => set({ starts_on: e.target.value })}
          className="min-h-11"
        />
        {value.every !== 'once' && (
          <Input
            label={BARTER_COPY.form.times}
            type="number"
            inputMode="numeric"
            min={1}
            max={BARTER_MAX_TIMES}
            value={String(value.times)}
            onChange={e =>
              set({
                times: Math.min(
                  BARTER_MAX_TIMES,
                  Math.max(1, Math.floor(Number(e.target.value) || 1))
                ),
              })
            }
            className="min-h-11"
          />
        )}
      </div>
    </fieldset>
  );
}

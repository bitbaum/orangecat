'use client';

import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { TIMELINE_VISIBILITY_OPTIONS } from '@/config/timeline';
import type { TimelineVisibility } from '@/types/timeline';

/**
 * Who can read this: every audience there is, with the present one marked.
 * One control for a short post and an article. The post box once had its own
 * two-way switch, which drew a followers-only post as private and made it
 * public on the next press.
 */
export default function AudienceControl({
  label,
  value,
  onChange,
}: {
  /** Names the group for screen readers. */
  label: string;
  value: TimelineVisibility;
  onChange: (value: TimelineVisibility) => void;
}) {
  return (
    <SegmentedControl
      label={label}
      value={value}
      onChange={onChange}
      items={TIMELINE_VISIBILITY_OPTIONS.map(option => ({
        value: option.key,
        label: option.label,
        icon: option.Icon,
      }))}
    />
  );
}

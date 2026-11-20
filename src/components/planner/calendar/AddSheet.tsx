'use client';

/**
 * Add by typing, when speaking will not do: the one line and its chips, in a
 * sheet, starting from the day (and hour) that was tapped to get here.
 */

import { useState } from 'react';
import { Sheet } from '@bitbaum/chatkit/react';
import type { ISODate } from '@bitbaum/whenkit';
import type { Attachment } from '@bitbaum/chatkit';
import type { QuickAdd as Parsed } from '@/services/planner/quick-add';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { QuickAdd } from '../QuickAdd';
import { CALENDAR_COPY } from './copy';

const KINDS = (['calendar', 'task'] as const).map(value => ({
  value,
  label: CALENDAR_COPY.kinds[value],
}));

export function AddSheet({
  open,
  today,
  day,
  time,
  line,
  busy,
  onClose,
  onAdd,
  onAddTask,
}: {
  open: boolean;
  today: ISODate;
  day: ISODate;
  time: string | null;
  /** Words to start from: a task being given a time. */
  line?: string;
  busy: boolean;
  onClose: () => void;
  onAdd: (entry: Parsed) => Promise<boolean>;
  /** Something to do that day rather than a time to be somewhere. */
  onAddTask: (entry: Parsed, files: Attachment[]) => Promise<boolean>;
}) {
  const [kind, setKind] = useState<'calendar' | 'task'>('calendar');
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={CALENDAR_COPY.quick.label}
      closeLabel={CALENDAR_COPY.close}
    >
      <div className="oc-planner flex flex-col gap-3 p-4">
        <SegmentedControl
          items={KINDS}
          value={kind}
          onChange={setKind}
          label={CALENDAR_COPY.kindsLabel}
        />
        {open && (
          <QuickAdd
            // A fresh line for every opening, starting from what was tapped.
            key={`${kind}-${day}-${time ?? ''}-${line ?? ''}`}
            kind={kind}
            today={today}
            copy={kind === 'calendar' ? CALENDAR_COPY.quick : CALENDAR_COPY.taskQuick}
            busy={busy}
            initialDay={day}
            initialTime={time}
            initialLine={line}
            autoFocus
            onAdd={async (entry, files) => {
              const ok = kind === 'calendar' ? await onAdd(entry) : await onAddTask(entry, files);
              if (ok) {
                onClose();
              }
              return ok;
            }}
          />
        )}
        {kind === 'calendar' && (
          <p className="mb-0 text-sm text-fg-secondary">{CALENDAR_COPY.hint}</p>
        )}
      </div>
    </Sheet>
  );
}

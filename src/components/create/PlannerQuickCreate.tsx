'use client';

/**
 * A to-do or a calendar entry, made where the person is: the planner's own
 * line and chips (QuickAdd) and its own writes, without its pages around them.
 */

import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import type { Attachment } from '@bitbaum/chatkit';
import Button from '@/components/ui/Button';
import { QuickAdd } from '@/components/planner/QuickAdd';
import { CALENDAR_COPY } from '@/components/planner/calendar/copy';
import { useCalendarWrites } from '@/components/planner/calendar/useCalendarWrites';
import { browserToday } from '@/components/planner/days';
import { taskAdd } from '@/components/planner/task-actions';
import type { PlannerCreateKind } from '@/config/create-options';
import type { QuickAdd as Parsed } from '@/services/planner/quick-add';

const nothing = () => {};

/**
 * The calendar may be the page under the sheet. It reads itself again when the
 * window gets the focus, as after a visit to another tab, so it is told that.
 */
const readPageAgain = () => {
  window.dispatchEvent(new Event('focus'));
};

export function PlannerQuickCreate({
  kind,
  onBack,
  onAdded,
}: {
  kind: PlannerCreateKind;
  onBack: () => void;
  /** It is saved: the sheet closes and the person is where they were. */
  onAdded: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const today = browserToday();
  // No calendar of its own to move: only the write counts, and its Undo.
  const noPage = {
    anchor: today,
    today,
    openedTitle: undefined,
    setBusy,
    setAnchor: nothing,
    reload: async () => readPageAgain(),
    onClosed: nothing,
    onTaskChanged: nothing,
  };
  const { add: addEntry } = useCalendarWrites(noPage);

  // Not the calendar's own addTask: that gives a to-do without a day today's.
  async function addTodo(entry: Parsed, files: Attachment[]): Promise<boolean> {
    setBusy(true);
    const id = await taskAdd(entry.title, entry.day, files);
    setBusy(false);
    if (!id) {
      toast.error(CALENDAR_COPY.notAdded);
      return false;
    }
    readPageAgain();
    toast.success(CALENDAR_COPY.taskAdded(entry.title));
    return true;
  }

  return (
    <div className="oc-planner flex flex-col gap-3">
      <Button type="button" variant="ghost" size="sm" onClick={onBack} className="self-start">
        <ArrowLeft className="mr-2 h-4 w-4" aria-hidden />
        Back
      </Button>
      <QuickAdd
        kind={kind}
        today={today}
        copy={kind === 'task' ? CALENDAR_COPY.taskQuick : CALENDAR_COPY.quick}
        busy={busy}
        autoFocus
        onAdd={async (entry, files) => {
          const added = await (kind === 'task' ? addTodo(entry, files) : addEntry(entry));
          if (added) {
            onAdded();
          }
          return added;
        }}
      />
    </div>
  );
}

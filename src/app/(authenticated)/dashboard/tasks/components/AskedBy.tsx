'use client';

/**
 * Under a to-do somebody else asked for: who asked, and the two answers.
 * Accepted, only the name stays; "Not me" takes it off the list.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import { taskAnswer } from '@/components/planner/task-actions';
import type { ListTask } from '@/services/planner/tasks';
import { COPY } from './my-list';

const BUTTON =
  'min-h-9 pointer-coarse:min-h-11 rounded-full border border-default px-3 text-sm text-fg-primary hover:bg-surface-raised disabled:opacity-50';

export function AskedBy({
  taskId,
  ask,
  onAnswered,
}: {
  taskId: string;
  ask: NonNullable<ListTask['askedBy']>;
  onAnswered: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  async function answer(value: 'accept' | 'decline') {
    setBusy(true);
    if (!(await taskAnswer(taskId, value))) {
      toast.error(COPY.notChanged);
    }
    await onAnswered();
    setBusy(false);
  }

  return (
    <span className="block text-sm text-fg-secondary">
      {COPY.from(ask.name)}
      {ask.message && <span className="block">{ask.message}</span>}
      {!ask.accepted && (
        <span className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void answer('accept')}
            className={BUTTON}
          >
            {COPY.accept}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void answer('decline')}
            className={BUTTON}
          >
            {COPY.notMe}
          </button>
        </span>
      )}
    </span>
  );
}

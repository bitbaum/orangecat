'use client';

/**
 * Under a to-do somebody else asked for: who asked, and the two answers.
 * Accepted, only the name stays; "Not me" takes it off the list.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import { taskAnswer } from '../task-actions';
import type { ListTask } from '@/services/planner/tasks';
import { CALL_FAILED } from '../planner-call';
import { TODO_COPY as C } from './copy';

const BUTTON =
  'min-h-9 pointer-coarse:min-h-11 rounded-full border border-default px-3 text-sm text-fg-primary hover:bg-surface-raised disabled:opacity-50';

export function AskedBy({
  taskId,
  ask,
  onAnswered,
}: {
  taskId: string;
  ask: NonNullable<ListTask['askedBy']>;
  onAnswered: () => unknown;
}) {
  const [busy, setBusy] = useState(false);

  async function answer(value: 'accept' | 'decline') {
    setBusy(true);
    if (!(await taskAnswer(taskId, value))) {
      toast.error(CALL_FAILED);
    }
    await onAnswered();
    setBusy(false);
  }

  return (
    <span className="block text-sm text-fg-secondary">
      {C.from(ask.name)}
      {ask.message && <span className="block">{ask.message}</span>}
      {!ask.accepted && (
        <span className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void answer('accept')}
            className={BUTTON}
          >
            {C.accept}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void answer('decline')}
            className={BUTTON}
          >
            {C.notMe}
          </button>
        </span>
      )}
    </span>
  );
}

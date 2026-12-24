'use client';

/**
 * A bot's question with its two answers: exactly what a yes does, Yes, No,
 * and then the one line that says what came of it. The same on the to-do and in
 * the "Waiting for you" list.
 */

import { useState } from 'react';
import Link from '@/components/ui/Link';
import { usePendingActions } from '@/components/ai-chat/usePendingActions';
import { waitingActions } from '@/stores/waiting';

export const YES_NO_COPY = {
  needs: (who: string) => `${who} needs your yes`,
  does: 'If you say yes:',
  alsoAllows: 'It may also ask you for things like this from now on.',
  yes: 'Yes',
  no: 'No',
  running: 'Doing it…',
  done: 'Done.',
  saidNo: 'You said no. Nothing was done.',
  failed: 'That did not go through. Try again.',
  open: 'Open',
} as const;

const BUTTON = 'min-h-11 rounded-full px-5 text-sm font-medium disabled:opacity-60';

export function YesOrNo({
  id,
  sentence,
  alsoAllows = false,
  onAnswered,
}: {
  id: string;
  sentence: string;
  alsoAllows?: boolean;
  /** It was answered; the list this sits in reads itself again. */
  onAnswered?: () => void;
}) {
  const { confirmAction, rejectAction } = usePendingActions();
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [outcome, setOutcome] = useState<{ text: string; url?: string } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  async function answer(yes: boolean) {
    setBusy(yes ? 'yes' : 'no');
    setFailed(null);
    try {
      if (yes) {
        const result = await confirmAction(id);
        setOutcome({ text: result.message ?? YES_NO_COPY.done, url: result.url });
      } else {
        await rejectAction(id);
        setOutcome({ text: YES_NO_COPY.saidNo });
      }
      onAnswered?.();
    } catch (error) {
      const why = error instanceof Error && error.message ? error.message : YES_NO_COPY.failed;
      if (await waitingActions.stillAsked(id)) {
        setFailed(why);
      } else {
        // It ran and did not work: that is the answer, and there is nothing left to tap.
        setOutcome({ text: why });
        onAnswered?.();
      }
    } finally {
      setBusy(null);
    }
  }

  if (outcome) {
    return (
      <p role="status" className="mb-0 text-sm text-fg-primary">
        {outcome.text}{' '}
        {outcome.url && (
          <Link href={outcome.url} className="underline underline-offset-2">
            {YES_NO_COPY.open}
          </Link>
        )}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="mb-0 break-words text-sm text-fg-primary">
        <span className="text-fg-secondary">{YES_NO_COPY.does}</span> {sentence}
        {alsoAllows && <span className="block text-fg-secondary">{YES_NO_COPY.alsoAllows}</span>}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void answer(true)}
          className={`${BUTTON} bg-fg-primary text-fg-inverted`}
        >
          {busy === 'yes' ? YES_NO_COPY.running : YES_NO_COPY.yes}
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void answer(false)}
          className={`${BUTTON} border border-default text-fg-primary hover:bg-surface-raised`}
        >
          {YES_NO_COPY.no}
        </button>
      </div>
      {failed && (
        <p role="alert" className="mb-0 text-sm text-status-negative">
          {failed}
        </p>
      )}
    </div>
  );
}

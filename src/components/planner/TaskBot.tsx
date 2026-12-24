'use client';

/**
 * A to-do and its bot, on the to-do itself: the button that hands it over,
 * then who has it and how that stands, the question it asks with Yes and No,
 * and what Loki says about it.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import { Bot as BotIcon } from 'lucide-react';
import { Sheet } from '@bitbaum/chatkit/react';
import Link from '@/components/ui/Link';
import { lokiRunWords } from '@/services/planner/hand-over-shape';
import type { ListTask } from '@/services/planner/tasks';
import { waitingActions } from '@/stores/waiting';
import { DelegateLine, HandOver, HAND_OVER_COPY, handOver, type Bot } from './HandOver';
import { YES_NO_COPY, YesOrNo } from './YesOrNo';

export const TASK_BOT_COPY = {
  hand: 'Hand to a bot',
  again: 'Hand it over again',
  handed: (title: string, bot: string) => `${title} is with ${bot}.`,
  close: 'Close',
  openRun: 'Open it in Loki',
  madeByCat: 'Added by your Cat',
  madeBy: (bot: string) => `Added by ${bot}`,
  madeByProgram: 'Added by a program you connected',
} as const;

/** Who put it on the list, when it was not the person. Pure. */
export function madeByWords(
  madeBy: string | null | undefined,
  bots: Bot[] | null,
  /** The program's own name, when a connected one wrote it. */
  program?: string
): string | null {
  if (!madeBy || madeBy === 'me') {
    return null;
  }
  if (madeBy === 'cat') {
    return TASK_BOT_COPY.madeByCat;
  }
  if (program) {
    return TASK_BOT_COPY.madeBy(program);
  }
  // The bots are not read yet: say nothing rather than name the wrong one.
  if (!bots) {
    return null;
  }
  const bot = bots.find(b => b.id === madeBy);
  return bot ? TASK_BOT_COPY.madeBy(bot.title) : TASK_BOT_COPY.madeByProgram;
}

export function TaskBot({
  task,
  bots,
  onChanged,
}: {
  task: ListTask;
  bots: Bot[] | null;
  /** Something about it changed: the list reads itself again. */
  onChanged: () => unknown;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { delegate, loki } = task;
  const withBot = delegate?.state === 'working' || delegate?.state === 'needs_you';
  const madeBy = madeByWords(task.madeBy, bots, task.madeByName);

  async function give(bot: Bot) {
    setBusy(true);
    const refused = await handOver(task.id, bot.id);
    setBusy(false);
    if (refused) {
      toast.error(refused);
      return;
    }
    setOpen(false);
    toast.success(TASK_BOT_COPY.handed(task.title, bot.title));
    await onChanged();
  }

  const stopped = delegate?.state === 'failed';
  const same = delegate && bots?.find(b => b.id === delegate.assistantId);

  return (
    <div className="flex flex-col gap-1">
      {madeBy && <span className="text-sm text-fg-secondary">{madeBy}</span>}
      {delegate && <DelegateLine delegate={delegate} bots={bots} />}
      {delegate?.ask && (
        <div className="my-1 rounded-xl border border-default p-3">
          <p className="mb-1 text-sm font-medium text-fg-primary">
            {YES_NO_COPY.needs(same ? same.title : HAND_OVER_COPY.yourBot)}
          </p>
          <YesOrNo
            id={delegate.ask.id}
            sentence={delegate.ask.sentence}
            onAnswered={() => {
              waitingActions.drop(delegate.ask?.id ?? '');
              void onChanged();
            }}
          />
        </div>
      )}
      {loki && (
        <span className="text-sm text-fg-secondary">
          {lokiRunWords(loki)}.{' '}
          {loki.url && (
            <Link href={loki.url} className="whitespace-nowrap underline underline-offset-2">
              {TASK_BOT_COPY.openRun}
            </Link>
          )}
        </span>
      )}
      {/* A task somebody else asked for is theirs: it is not this person's to give away. */}
      {!task.askedBy && !withBot && (
        <button
          type="button"
          disabled={busy}
          onClick={() => (stopped && same ? void give(same) : setOpen(true))}
          className="inline-flex min-h-11 w-fit items-center gap-2 rounded-full border border-subtle px-3 text-sm text-fg-primary hover:bg-surface-raised disabled:opacity-60"
        >
          <BotIcon className="h-4 w-4" aria-hidden="true" />
          {stopped && same ? TASK_BOT_COPY.again : TASK_BOT_COPY.hand}
        </button>
      )}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={task.title}
        closeLabel={TASK_BOT_COPY.close}
      >
        <div className="p-4">
          <HandOver bots={bots} busy={busy} onPick={bot => void give(bot)} />
        </div>
      </Sheet>
    </div>
  );
}

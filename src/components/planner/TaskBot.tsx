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
import type { ListTask, TaskDelegate } from '@/services/planner/tasks';
import { waitingActions } from '@/stores/waiting';
import {
  DelegateLine,
  HandOver,
  HAND_OVER_COPY,
  handOver,
  readBots,
  type Bot,
  type MyBots,
} from './HandOver';
import { LokiLine } from './todo/LokiSend';
import { YES_NO_COPY, YesOrNo } from './YesOrNo';

export const TASK_BOT_COPY = {
  hand: 'Hand to a bot',
  again: 'Hand it over again',
  handed: (title: string, bot: string) => `${title} is with ${bot}.`,
  close: 'Close',
  madeByCat: 'Added by your Cat',
  madeBy: (bot: string) => `Added by ${bot}`,
  madeByProgram: 'Added by a program you connected',
} as const;

/** Who put it on the list, when it was not the person. Pure. */
export function madeByWords(
  madeBy: string | null | undefined,
  bots: MyBots,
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
  const known = readBots(bots);
  if (!known) {
    return null;
  }
  const bot = known.find(b => b.id === madeBy);
  return bot ? TASK_BOT_COPY.madeBy(bot.title) : TASK_BOT_COPY.madeByProgram;
}

/** What the bot asks, with the two answers. Nothing when it asks nothing. */
export function BotAsk({
  delegate,
  bots,
  onAnswered,
}: {
  delegate: TaskDelegate | null;
  bots: MyBots;
  onAnswered: () => unknown;
}) {
  const ask = delegate?.ask;
  if (!ask) {
    return null;
  }
  const bot = readBots(bots)?.find(b => b.id === delegate.assistantId);
  return (
    <div className="my-1 rounded-xl border border-default p-3">
      <p className="mb-1 text-sm font-medium text-fg-primary">
        {YES_NO_COPY.needs(bot?.title ?? HAND_OVER_COPY.yourBot)}
      </p>
      <YesOrNo
        id={ask.id}
        sentence={ask.sentence}
        onAnswered={() => {
          waitingActions.drop(ask.id);
          void onAnswered();
        }}
      />
    </div>
  );
}

export function TaskBot({
  task,
  bots,
  choosing = false,
  onChanged,
}: {
  task: ListTask;
  bots: MyBots;
  /** Several are being chosen for one bot: this one is not handed over alone. */
  choosing?: boolean;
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
  const same = delegate && readBots(bots)?.find(b => b.id === delegate.assistantId);

  return (
    <div className="flex flex-col gap-1">
      {madeBy && <span className="text-sm text-fg-secondary">{madeBy}</span>}
      {delegate && <DelegateLine delegate={delegate} bots={bots} />}
      <BotAsk delegate={delegate} bots={bots} onAnswered={onChanged} />
      {loki && <LokiLine loki={loki} />}
      {/* A task somebody else asked for is theirs: it is not this person's to give away. */}
      {!task.askedBy && !withBot && !choosing && (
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
      {/* Only once asked for: a list of fifty does not carry fifty closed sheets. */}
      {open && (
        <Sheet
          open
          onClose={() => setOpen(false)}
          title={task.title}
          closeLabel={TASK_BOT_COPY.close}
        >
          <div className="p-4">
            <HandOver bots={bots} busy={busy} onPick={bot => void give(bot)} />
          </div>
        </Sheet>
      )}
    </div>
  );
}

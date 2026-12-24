'use client';

/**
 * Hand several to-dos to one bot. They are handed over in the order they
 * stand in the list; the bot takes them one after another (the server keeps
 * the queue), and each row says whether it waits, is being worked on, or is
 * done.
 */
import { useState } from 'react';
import { toast } from 'sonner';
import { HandOver, handInOrder, type Bot, type MyBots } from '@/components/planner/HandOver';
import { HAND_TO_COPY } from '@/components/planner/HandOverTo';
import { COPY } from './my-list';

export function HandSeveral({
  ids,
  bots,
  onHanded,
  onCancel,
}: {
  /** The chosen ones, in the order of the list. */
  ids: string[];
  bots: MyBots;
  /** The ones that did not go stay chosen. */
  onHanded: (left: string[]) => void;
  onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);

  async function give(bot: Bot) {
    setBusy(true);
    const { handed, left, refusal } = await handInOrder(ids, bot.id);
    setBusy(false);
    if (handed.length > 0) {
      toast.success(COPY.handedSeveral(handed.length, bot.title));
    }
    if (refusal) {
      toast.error(COPY.notHanded(left.length, refusal));
    }
    onHanded(left);
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-default bg-surface-base p-4">
      {ids.length === 0 ? (
        <p role="status" className="mb-0 text-sm text-fg-secondary">
          {COPY.chooseFirst}
        </p>
      ) : (
        <HandOver
          bots={bots}
          busy={busy}
          onPick={bot => void give(bot)}
          label={COPY.handThese(ids.length)}
          button={name => HAND_TO_COPY.handAll(ids.length, name)}
        />
      )}
      <button
        type="button"
        disabled={busy}
        onClick={onCancel}
        className="min-h-11 self-start text-sm text-fg-secondary underline underline-offset-2"
      >
        {COPY.cancel}
      </button>
    </div>
  );
}

'use client';

/**
 * "Send this to…" on one of your own tasks: your own bots first, as one row
 * of choices. Picking one hands the task over (planner delegate): the bot
 * gets it in its own chat, works on it, and reports back on the task.
 *
 * The task page's send dialog only searched people, so the owner saw the Cat
 * and other accounts but not his own bots (2026-11-19).
 */

import { useState } from 'react';
import Link from 'next/link';
import { ROUTES } from '@/config/routes';
import { handOver, useMyBots, type Bot } from './HandOver';

export const SEND_TO_COPY = {
  title: 'Send this to…',
  botsLabel: 'Your bots',
  botsHint: 'The bot gets the task in its chat, works on it and reports back here.',
  noBots: 'You have no bot of your own yet.',
  makeBot: 'Make a bot',
  peopleLabel: 'Or a person',
  handing: 'Sending…',
  handed: (bot: string) => `${bot} has the task. Its answer appears in its chat and on this task.`,
  openChat: 'Open the chat',
} as const;

/** The viewer's own bots as one row of choices, for one of their own tasks. */
export function OwnBotsRow({
  taskId,
  onHandedOver,
}: {
  taskId: string;
  onHandedOver?: () => void;
}) {
  const bots = useMyBots();
  const [busy, setBusy] = useState(false);
  const [handed, setHanded] = useState<Bot | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = async (bot: Bot) => {
    setBusy(true);
    setError(null);
    const refused = await handOver(taskId, bot.id);
    setBusy(false);
    if (refused) {
      setError(refused);
      return;
    }
    setHanded(bot);
    onHandedOver?.();
  };

  return (
    <section aria-label={SEND_TO_COPY.botsLabel} className="space-y-2">
      <h3 className="mb-0 text-sm font-medium text-fg-primary">{SEND_TO_COPY.botsLabel}</h3>
      {handed ? (
        <p role="status" className="mb-0 text-sm text-fg-primary">
          {SEND_TO_COPY.handed(handed.title)}{' '}
          <Link
            href={ROUTES.AI_ASSISTANTS.TALK_WITH(handed.id)}
            className="whitespace-nowrap underline underline-offset-2"
          >
            {SEND_TO_COPY.openChat}
          </Link>
        </p>
      ) : bots && bots.length === 0 ? (
        <p className="mb-0 text-sm text-fg-secondary">
          {SEND_TO_COPY.noBots}{' '}
          <Link
            href={ROUTES.DASHBOARD.AI_ASSISTANTS_CREATE}
            className="underline underline-offset-2"
          >
            {SEND_TO_COPY.makeBot}
          </Link>
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {(bots ?? []).map(bot => (
              <button
                key={bot.id}
                type="button"
                disabled={busy}
                onClick={() => void pick(bot)}
                className="min-h-11 rounded-full border border-default px-4 text-sm text-fg-primary hover:bg-surface-raised disabled:opacity-60"
              >
                {bot.title}
              </button>
            ))}
          </div>
          <p className="mb-0 text-sm text-fg-secondary">
            {busy ? SEND_TO_COPY.handing : SEND_TO_COPY.botsHint}
          </p>
        </>
      )}
      {error && (
        <p role="alert" className="mb-0 text-sm text-status-error">
          {error}
        </p>
      )}
    </section>
  );
}

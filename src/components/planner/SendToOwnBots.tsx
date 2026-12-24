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
import Link from '@/components/ui/Link';
import { useRouter } from 'next/navigation';
import { ROUTES } from '@/config/routes';
import { askCatOnOpen } from '@/lib/chat/cat-send-event';
import { handOver, useMyBots, type Bot } from './HandOver';
import { HandOverTo } from './HandOverTo';

export const SEND_TO_COPY = {
  title: 'Send this to…',
  botsLabel: 'Your Cat and your bots',
  botsHint: 'A bot gets the task in its chat, works on it and reports back here.',
  cat: 'The Cat',
  noMatch: 'None of your bots is called that.',
  noBots: 'You have no bot of your own yet.',
  makeBot: 'Make a bot',
  peopleLabel: 'Find a bot or a person',
  handed: (bot: string) => `${bot} has the task. Its answer appears in its chat and on this task.`,
  openChat: 'Open the chat',
} as const;

export interface SendableTask {
  id: string;
  title: string;
  description?: string | null;
}

/** What the Cat is sent for a task: the task in words and its address. Pure. */
export function catAskForTask(task: SendableTask, origin: string): string {
  return [
    `Here is a task from my to-do list: "${task.title}".`,
    task.description?.trim() ? `Notes: ${task.description.trim()}` : null,
    `${origin}${ROUTES.DASHBOARD.TASKS_VIEW(task.id)}`,
    'Help me get it done, and offer to remind me.',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Bots whose name holds the words typed in the dialog's search box. Pure. */
export function botsMatching<T extends { title: string }>(bots: T[], query: string): T[] {
  const q = query.trim().replace(/^@/, '').toLowerCase();
  return q ? bots.filter(b => b.title.toLowerCase().includes(q)) : bots;
}

/** True when the typed words name the Cat (or nothing is typed yet). Pure. */
export function queryNamesCat(query: string): boolean {
  const q = query.trim().replace(/^@/, '').toLowerCase();
  return !q || 'the cat'.includes(q) || q.startsWith('cat');
}

/**
 * The Cat and the viewer's own bots as one row of choices, for one of their
 * own tasks, narrowed by what was typed in the dialog's search box.
 */
export function OwnBotsRow({
  task,
  query = '',
  onHandedOver,
}: {
  task: SendableTask;
  query?: string;
  onHandedOver?: () => void;
}) {
  const taskId = task.id;
  const router = useRouter();
  const allBots = useMyBots();
  const bots = allBots ? botsMatching(allBots, query) : null;
  const showCat = queryNamesCat(query);
  const sendToCat = () => {
    askCatOnOpen(catAskForTask(task, window.location.origin));
    router.push(ROUTES.DASHBOARD.CAT);
  };
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Bot | null>(null);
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
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {showCat && (
              <button
                type="button"
                disabled={busy}
                onClick={sendToCat}
                className="min-h-11 rounded-full border border-default px-4 text-sm text-fg-primary hover:bg-surface-raised disabled:opacity-60"
              >
                {SEND_TO_COPY.cat}
              </button>
            )}
            {(bots ?? []).map(bot => (
              <button
                key={bot.id}
                type="button"
                disabled={busy}
                aria-pressed={picked?.id === bot.id}
                onClick={() => setPicked(bot)}
                className={`min-h-11 rounded-full border px-4 text-sm text-fg-primary hover:bg-surface-raised disabled:opacity-60 ${
                  picked?.id === bot.id ? 'border-fg-primary font-medium' : 'border-default'
                }`}
              >
                {bot.title}
              </button>
            ))}
          </div>
          {allBots && allBots.length === 0 ? (
            <p className="mb-0 text-sm text-fg-secondary">
              {SEND_TO_COPY.noBots}{' '}
              <Link href={ROUTES.AI_ASSISTANTS.TALK_NEW} className="underline underline-offset-2">
                {SEND_TO_COPY.makeBot}
              </Link>
            </p>
          ) : bots && bots.length === 0 && !showCat ? (
            <p className="mb-0 text-sm text-fg-secondary">{SEND_TO_COPY.noMatch}</p>
          ) : picked && bots?.some(b => b.id === picked.id) ? (
            <HandOverTo bot={picked} busy={busy} onHand={() => void pick(picked)} />
          ) : (
            <p className="mb-0 text-sm text-fg-secondary">{SEND_TO_COPY.botsHint}</p>
          )}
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

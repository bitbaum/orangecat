'use client';

/**
 * Hand a task to one of your own bots: pick who, and it works on it and
 * reports back on the task. The row of bots is the person's own; with none
 * yet, the one button leads to making one.
 */

import { useEffect, useState } from 'react';
import Link from '@/components/ui/Link';
import { API_ROUTES } from '@/config/api-routes';
import { ROUTES } from '@/config/routes';
import { useAuth } from '@/hooks/useAuth';
import type { TaskDelegate } from '@/services/planner/tasks';
import { HandOverTo } from './HandOverTo';
import { TryAgain } from './TryAgain';

export const HAND_OVER_COPY = {
  label: 'Hand to a bot',
  yourBot: 'Your bot',
  none: 'You have no bot yet.',
  make: 'Make a bot',
  loading: 'Reading your bots…',
  unread: 'Your bots could not be loaded.',
  waiting: (bot: string) => `Waiting. ${bot} takes it when the one before is done.`,
  working: (bot: string) => `${bot} is working on it.`,
  needsYou: (bot: string) => `${bot} waits for your answer.`,
  reported: (bot: string) => `${bot} reported:`,
  failed: (bot: string) => `${bot} stopped:`,
  open: 'Open the chat',
  failedToStart: 'That could not be handed over. Try again.',
} as const;

export interface Bot {
  id: string;
  title: string;
}

/** Null while they are read; a way to read them again when that failed. */
export type MyBots = Bot[] | null | { retry: () => void };

/** The bots, or null while they are not known (being read, or it failed). Pure. */
export const readBots = (bots: MyBots): Bot[] | null => (Array.isArray(bots) ? bots : null);

/** The person's own bots, read once per page. */
export function useMyBots(): MyBots {
  const { user } = useAuth();
  const [bots, setBots] = useState<MyBots>(null);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (!user?.id) {
      return;
    }
    let live = true;
    const retry = () => {
      setBots(null);
      setAgain(n => n + 1);
    };
    fetch(`${API_ROUTES.AI_ASSISTANTS.BASE}?limit=50&user_id=${encodeURIComponent(user.id)}`)
      .then(res => (res.ok ? res.json() : null))
      .then((json: { data?: Array<{ id: string; title?: string | null }> } | null) => {
        if (live) {
          // "You have no bot yet" is only said when that was read.
          setBots(
            Array.isArray(json?.data)
              ? json.data.map(b => ({ id: b.id, title: b.title?.trim() || HAND_OVER_COPY.yourBot }))
              : { retry }
          );
        }
      })
      .catch(() => live && setBots({ retry }));
    return () => {
      live = false;
    };
  }, [user?.id, again]);
  return bots;
}

/** While a bot is on a task, look again every few seconds for its report. */
export function useReportWatch(working: boolean, reload: () => unknown): void {
  useEffect(() => {
    if (!working) {
      return;
    }
    const timer = setInterval(() => void reload(), 8000);
    return () => clearInterval(timer);
  }, [working, reload]);
}

/** Hand a task over; the message to show when it could not start, else null. */
export async function handOver(taskId: string, assistantId: string): Promise<string | null> {
  const res = await fetch(API_ROUTES.PLANNER_TASKS.DELEGATE(taskId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ assistantId }),
  }).catch(() => null);
  if (res?.ok) {
    return null;
  }
  const body = (await res?.json().catch(() => null)) as { error?: { message?: string } } | null;
  return body?.error?.message ?? HAND_OVER_COPY.failedToStart;
}

/**
 * Hand several over, one request after another, so they stand in the bot's
 * queue in this order. The ones that were refused come back, with the first reason.
 */
export async function handInOrder(
  taskIds: readonly string[],
  assistantId: string
): Promise<{ handed: string[]; left: string[]; refusal: string | null }> {
  const handed: string[] = [];
  const left: string[] = [];
  let first: string | null = null;
  for (const id of taskIds) {
    const refusal = await handOver(id, assistantId);
    (refusal ? left : handed).push(id);
    first ??= refusal;
  }
  return { handed, left, refusal: first };
}

/** How it stands, in one sentence. */
function standing(delegate: TaskDelegate, bot: string): string {
  switch (delegate.state) {
    case 'working':
      return delegate.queued ? HAND_OVER_COPY.waiting(bot) : HAND_OVER_COPY.working(bot);
    case 'needs_you':
      return HAND_OVER_COPY.needsYou(bot);
    case 'reported':
      return `${HAND_OVER_COPY.reported(bot)} ${delegate.note ?? ''}`;
    case 'failed':
      return `${HAND_OVER_COPY.failed(bot)} ${delegate.note ?? ''}`;
  }
}

/** Who has the task and what came back, under its title. */
export function DelegateLine({ delegate, bots }: { delegate: TaskDelegate; bots: MyBots }) {
  const bot =
    readBots(bots)?.find(b => b.id === delegate.assistantId)?.title ?? HAND_OVER_COPY.yourBot;
  return (
    <span className="line-clamp-3 text-sm text-fg-secondary">
      {standing(delegate, bot)}{' '}
      <Link
        href={ROUTES.AI_ASSISTANTS.TALK_WITH(delegate.assistantId)}
        className="whitespace-nowrap underline underline-offset-2"
      >
        {HAND_OVER_COPY.open}
      </Link>
    </span>
  );
}

export function HandOver({
  bots,
  busy,
  onPick,
  label = HAND_OVER_COPY.label,
  button,
}: {
  bots: MyBots;
  busy: boolean;
  onPick: (bot: Bot) => void;
  /** "Hand these 3 to a bot" when it is more than one task. */
  label?: string;
  /** What the last button says then: "Hand all 3 to Max". */
  button?: (bot: string) => string;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const known = readBots(bots) ?? [];
  const bot = known.find(b => b.id === picked) ?? known[0] ?? null;
  return (
    <section aria-label={label} className="flex flex-col gap-2">
      <h3 className="mb-0 text-sm font-medium text-fg-primary">{label}</h3>
      {bots === null ? (
        <p role="status" className="mb-0 text-sm text-fg-secondary">
          {HAND_OVER_COPY.loading}
        </p>
      ) : !Array.isArray(bots) ? (
        <TryAgain message={HAND_OVER_COPY.unread} onRetry={bots.retry} />
      ) : bots.length === 0 ? (
        <p className="mb-0 text-sm text-fg-secondary">
          {HAND_OVER_COPY.none}{' '}
          <Link href={ROUTES.AI_ASSISTANTS.TALK_NEW} className="underline underline-offset-2">
            {HAND_OVER_COPY.make}
          </Link>
        </p>
      ) : (
        <>
          {bots.length > 1 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {bots.map(b => (
                <button
                  key={b.id}
                  type="button"
                  disabled={busy}
                  aria-pressed={b.id === bot?.id}
                  onClick={() => setPicked(b.id)}
                  className={`min-h-11 truncate rounded-full border px-4 text-sm text-fg-primary hover:bg-surface-raised disabled:opacity-60 ${
                    b.id === bot?.id ? 'border-fg-primary font-medium' : 'border-default'
                  }`}
                >
                  {b.title}
                </button>
              ))}
            </div>
          )}
          {bot && (
            <HandOverTo
              bot={bot}
              busy={busy}
              onHand={() => onPick(bot)}
              label={button?.(bot.title)}
            />
          )}
        </>
      )}
    </section>
  );
}

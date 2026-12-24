'use client';

/**
 * Get ready for something in the calendar: one tap asks for the to-dos that
 * prepare for it, each already given a day before it; a tap keeps one, or
 * all. A kept one is an ordinary task on the list, which can be handed to a
 * bot from there. The same block on the to-do list and on a calendar entry.
 */

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Check, Loader2, Plus, Sparkles } from 'lucide-react';
import { API_ROUTES } from '@/config/api-routes';
import type { PrepEntry, PrepTodo } from '@/services/planner/prepare-shape';
import { dayChip } from './days';
import { HAND_TO_COPY } from './HandOverTo';
import { HandOver, handOver, useMyBots, type Bot } from './HandOver';
import { taskAdd } from './task-actions';

export const PREPARE_COPY = {
  ask: 'What should I prepare?',
  asking: 'Thinking it through…',
  label: (title: string) => `To-dos to get ready for ${title}`,
  none: 'Nothing to prepare for this one.',
  failed: 'No suggestions just now. Try again in a minute.',
  keep: (title: string) => `Add ${title} to your list`,
  kept: 'On your list',
  keepAll: 'Add all',
  added: (n: number) => (n === 1 ? 'Added to your list.' : `${n} to-dos added to your list.`),
  notAdded: 'That could not be added. Try again.',
  handLabel: (n: number) => (n === 1 ? 'Hand it to a bot' : `Hand these ${n} to a bot`),
  handed: (n: number, bot: string) =>
    n === 1 ? `${bot} has it.` : `${bot} has ${n} and takes them one by one.`,
} as const;

export function PrepareFor({
  entry,
  today,
  existing = [],
  onAdded,
  initialTodos,
}: {
  entry: PrepEntry;
  today: string;
  /** Suggestions already made (the Cat's morning message): shown at once, no asking. */
  initialTodos?: PrepTodo[];
  /** Titles already on the list: a suggestion that matches one shows as kept. */
  existing?: readonly string[];
  /** A to-do was added: the list reads again. */
  onAdded?: () => void;
}) {
  const [todos, setTodos] = useState<PrepTodo[] | null>(initialTodos ?? null);
  /** The tasks this block put on the list, so they can be handed to a bot together. */
  const [addedIds, setAddedIds] = useState<string[]>([]);
  const bots = useMyBots();
  const [handing, setHanding] = useState(false);
  const [handedTo, setHandedTo] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'asking' | 'failed'>('idle');
  const [added, setAdded] = useState<string[]>([]);
  const kept = useMemo(
    () => new Set([...added, ...existing.map(t => t.toLowerCase())]),
    [added, existing]
  );

  async function ask() {
    setState('asking');
    const res = await fetch(API_ROUTES.PLANNER_PREPARE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...entry, today }),
    }).catch(() => null);
    const json = res?.ok
      ? ((await res.json().catch(() => null)) as { data?: { todos: PrepTodo[] } } | null)
      : null;
    if (!json?.data) {
      setState('failed');
      return;
    }
    setTodos(json.data.todos);
    setState('idle');
  }

  async function keep(list: PrepTodo[]) {
    const fresh = list.filter(t => !kept.has(t.title.toLowerCase()));
    const results = await Promise.all(fresh.map(t => taskAdd(t.title, t.day)));
    const done = fresh.filter((_, i) => results[i]);
    setAddedIds(ids => [...ids, ...results.filter((id): id is string => Boolean(id))]);
    if (done.length < fresh.length) {
      toast.error(PREPARE_COPY.notAdded);
    }
    if (done.length > 0) {
      setAdded(a => [...a, ...done.map(t => t.title.toLowerCase())]);
      toast.success(PREPARE_COPY.added(done.length));
      onAdded?.();
    }
  }

  /** Give every to-do this block added to one bot; each reports back on its own task. */
  async function handAll(bot: Bot) {
    setHanding(true);
    // One after another: the bot takes them in this order.
    const refusals: string[] = [];
    for (const id of addedIds) {
      const refused = await handOver(id, bot.id);
      if (refused) {
        refusals.push(refused);
      }
    }
    setHanding(false);
    // One that was refused does not undo the others, so the list is read again either way.
    onAdded?.();
    const given = addedIds.length - refusals.length;
    if (given > 0) {
      toast.success(PREPARE_COPY.handed(given, bot.title));
    }
    if (refusals.length) {
      toast.error(refusals[0]);
      return;
    }
    setHandedTo(bot.title);
  }

  if (!todos) {
    return (
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => void ask()}
          disabled={state === 'asking'}
          className="inline-flex min-h-11 w-fit items-center gap-2 rounded-full border border-default px-4 text-sm text-fg-primary hover:bg-surface-raised disabled:opacity-60"
        >
          {state === 'asking' ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          )}
          {state === 'asking' ? PREPARE_COPY.asking : PREPARE_COPY.ask}
        </button>
        {state === 'failed' && (
          <p role="alert" className="mb-0 text-sm text-fg-secondary">
            {PREPARE_COPY.failed}
          </p>
        )}
      </div>
    );
  }
  if (todos.length === 0) {
    return <p className="mb-0 text-sm text-fg-secondary">{PREPARE_COPY.none}</p>;
  }
  const open = todos.filter(t => !kept.has(t.title.toLowerCase()));
  return (
    <section aria-label={PREPARE_COPY.label(entry.title)} className="flex flex-col gap-2">
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {todos.map(t => {
          const isKept = kept.has(t.title.toLowerCase());
          return (
            <li key={t.title} className="flex items-center gap-2">
              <button
                type="button"
                disabled={isKept}
                aria-label={isKept ? PREPARE_COPY.kept : PREPARE_COPY.keep(t.title)}
                onClick={() => void keep([t])}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-subtle text-fg-secondary hover:bg-surface-raised disabled:border-transparent disabled:text-status-positive"
              >
                {isKept ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Plus className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
              <span className="min-w-0 flex-1 text-sm text-fg-primary">{t.title}</span>
              <span className="shrink-0 text-xs text-fg-secondary">{dayChip(t.day, today)}</span>
            </li>
          );
        })}
      </ul>
      {open.length > 1 && (
        <button
          type="button"
          onClick={() => void keep(open)}
          className="inline-flex min-h-11 w-fit items-center gap-2 rounded-full bg-fg-primary px-4 text-sm font-medium text-fg-inverted"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {PREPARE_COPY.keepAll}
        </button>
      )}
      {addedIds.length > 0 &&
        (handedTo ? (
          <p className="mb-0 text-sm text-fg-secondary">
            {PREPARE_COPY.handed(addedIds.length, handedTo)}
          </p>
        ) : (
          <HandOver
            bots={bots}
            busy={handing}
            onPick={bot => void handAll(bot)}
            label={PREPARE_COPY.handLabel(addedIds.length)}
            button={name => HAND_TO_COPY.handAll(addedIds.length, name)}
          />
        ))}
    </section>
  );
}

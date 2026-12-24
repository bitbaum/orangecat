'use client';

/**
 * "Waiting for you": everything a bot or the Cat asked and the person has not
 * answered, in one place, on top of the To-do and Cat pages. Nothing is shown
 * when nothing waits.
 */

import { useState } from 'react';
import Link from '@/components/ui/Link';
import { ROUTES } from '@/config/routes';
import type { WaitingItem } from '@/services/planner/waiting';
import { useWaiting, waitingActions } from '@/stores/waiting';
import { YES_NO_COPY, YesOrNo } from './YesOrNo';

export const WAITING_COPY = {
  title: 'Waiting for you',
  cat: 'Your Cat',
  about: (title: string) => `for "${title}"`,
  chat: 'Open the chat',
} as const;

export function WaitingForYou({
  onlyBots = false,
  onAnswered,
  className = '',
}: {
  /** On the Cat's page its own questions already stand in the chat below. */
  onlyBots?: boolean;
  onAnswered?: () => void;
  className?: string;
}) {
  const waiting = useWaiting();
  /** Answered here: it stays, with what came of it, although it no longer waits. */
  const [answered, setAnswered] = useState<WaitingItem[]>([]);
  const items = [
    ...waiting.filter(i => (i.bot || !onlyBots) && !answered.some(a => a.id === i.id)),
    ...answered,
  ];
  if (items.length === 0) {
    return null;
  }
  const open = items.length - answered.length;
  return (
    <section
      aria-label={WAITING_COPY.title}
      className={`rounded-2xl border border-default bg-surface-base ${className}`}
    >
      <h2 className="mb-0 px-4 pt-3 text-sm font-semibold text-fg-primary">
        {WAITING_COPY.title}
        {open > 0 && ` · ${open}`}
      </h2>
      <ul className="m-0 list-none p-0">
        {items.map(item => (
          <li key={item.id} className="border-b border-subtle px-4 py-3 last:border-b-0">
            <p className="mb-1 text-sm font-medium text-fg-primary">
              {YES_NO_COPY.needs(item.bot?.title ?? WAITING_COPY.cat)}{' '}
              {item.todo && (
                <span className="font-normal text-fg-secondary">
                  {WAITING_COPY.about(item.todo.title)}
                </span>
              )}{' '}
              {item.bot && (
                <Link
                  href={ROUTES.AI_ASSISTANTS.TALK_WITH(item.bot.id)}
                  className="whitespace-nowrap font-normal text-fg-secondary underline underline-offset-2"
                >
                  {WAITING_COPY.chat}
                </Link>
              )}
            </p>
            <YesOrNo
              id={item.id}
              sentence={item.sentence}
              alsoAllows={item.alsoAllows}
              onAnswered={() => {
                setAnswered(list => [...list, item]);
                waitingActions.drop(item.id);
                onAnswered?.();
              }}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

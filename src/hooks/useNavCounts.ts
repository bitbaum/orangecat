'use client';

import type { NavCounterSource } from '@/config/navigation';
import { useUnreadCount } from '@/stores/messaging';
import { useWaitingCount } from '@/stores/waiting';

/** Every live number a nav item can show, by its source. */
export function useNavCounts(): Record<NavCounterSource, number> {
  const messages = useUnreadCount();
  const waiting = useWaitingCount();
  return { messages, waiting };
}

const COUNT_WORDS: Record<NavCounterSource, string> = {
  messages: 'unread',
  waiting: 'waiting for your yes',
};

/** "Messages (3 unread)": the name a screen reader hears, count included. */
export function countedName(
  name: string,
  counter: NavCounterSource | undefined,
  count: number
): string {
  return counter && count > 0 ? `${name} (${count} ${COUNT_WORDS[counter]})` : name;
}

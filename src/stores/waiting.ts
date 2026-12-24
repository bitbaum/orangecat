'use client';

/**
 * How many things wait for the person's yes: what the Cat or a bot prepared
 * and may not do before being told to. One number, read by the sidebar and the
 * phone tab bar; useWaitingSync keeps it, and every read of the list sets it.
 */

import { create } from 'zustand';

const useWaitingStore = create<{ count: number }>(() => ({ count: 0 }));

export const useWaitingCount = (): number => useWaitingStore(state => state.count);

export const setWaitingCount = (count: number): void => useWaitingStore.setState({ count });

/** Fired after a yes or a no, so the number is read again at once. */
export const WAITING_CHANGED_EVENT = 'orangecat:waiting-changed';

export function announceWaitingChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(WAITING_CHANGED_EVENT));
  }
}

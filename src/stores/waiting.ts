'use client';

/**
 * What waits for the person's yes, once for the whole app: the list on the
 * To-do and Cat pages, the to-do itself and the number in the navigation all
 * show this, so an answer given in one place is gone from the others.
 */
import { create } from 'zustand';
import { API_ROUTES } from '@/config/api-routes';
import type { WaitingItem } from '@/services/planner/waiting';

interface WaitingState {
  items: WaitingItem[];
  loaded: boolean;
}

const useWaitingStore = create<WaitingState>(() => ({ items: [], loaded: false }));

const NOTHING: WaitingState = { items: [], loaded: false };

/** The list as it is now, or null when it could not be read: that is not "nothing waits". */
async function read(): Promise<WaitingItem[] | null> {
  const res = await fetch(API_ROUTES.CAT.WAITING, { credentials: 'same-origin' }).catch(() => null);
  const json = res?.ok
    ? ((await res.json().catch(() => null)) as { data?: { items?: WaitingItem[] } } | null)
    : null;
  return Array.isArray(json?.data?.items) ? json.data.items : null;
}

export const waitingActions = {
  /** Read the list again; a failed read keeps what is shown. */
  refresh: async (): Promise<void> => {
    const items = await read();
    if (items) {
      useWaitingStore.setState({ items, loaded: true });
    }
  },
  /** Is this one still to be answered? Asked after a yes that went wrong. */
  stillAsked: async (id: string): Promise<boolean> =>
    (await read())?.some(item => item.id === id) ?? true,
  /** Answered: it is gone at once, everywhere. */
  drop: (id: string) =>
    useWaitingStore.setState(s => ({ items: s.items.filter(item => item.id !== id) })),
  clear: () => useWaitingStore.setState(NOTHING),
};

export const useWaiting = () => useWaitingStore(s => s.items);
export const useWaitingCount = () => useWaitingStore(s => s.items.length);

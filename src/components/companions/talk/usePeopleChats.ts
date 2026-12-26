'use client';

/**
 * The people on Catbot's list: every conversation of the person's that has
 * another person in it, alone or in a group, with or without bots. They are
 * Messages' own conversations (ADR-0015), read through the same transport, so
 * a chat opened here and in Messages is one chat.
 *
 * A conversation with only a bot in it is left out: that bot is already on
 * the list, with its routines and what it may do.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  conversationTitle,
  otherPeople,
  type MessengerConversation,
  type MessengerTransport,
} from '@bitbaum/chatkit/messenger';
import { COMPANION_COPY } from '@/config/companions';
import { createMessengerTransport } from '@/features/messaging/messenger-transport';
import { logger } from '@/utils/logger';

export interface PeopleChat {
  id: string;
  title: string;
  preview: string | null;
  at: string | null;
  unread: number;
  /** The other people in it, for its face. */
  faces: Array<{ name: string; avatarUrl: string | null }>;
}

/** How often the list is read again while the page is in front. */
const REFRESH_MS = 30_000;

export function toPeopleChat(c: MessengerConversation, viewerId: string): PeopleChat | null {
  const people = otherPeople(c, viewerId);
  if (people.length === 0) {
    return null;
  }
  return {
    id: c.id,
    title: conversationTitle(c, viewerId, COMPANION_COPY.talk.people.title),
    preview: c.last?.body || null,
    at: c.last?.createdAt ? c.last.createdAt.toISOString() : null,
    unread: c.muted ? 0 : (c.unread ?? 0),
    faces: people.map(p => ({ name: p.name, avatarUrl: p.avatarUrl ?? null })),
  };
}

export function usePeopleChats(userId: string): {
  chats: PeopleChat[];
  transport: MessengerTransport;
  reload: () => void;
} {
  const transport = useMemo(() => createMessengerTransport({ userId }), [userId]);
  const [chats, setChats] = useState<PeopleChat[]>([]);

  const reload = useCallback(() => {
    transport.conversations({}).then(
      all =>
        setChats(all.flatMap(c => toPeopleChat(c, userId) ?? []).filter(Boolean) as PeopleChat[]),
      err => logger.error('catbot: people failed to load', err, 'usePeopleChats')
    );
  }, [transport, userId]);

  useEffect(() => {
    reload();
    const again = () => {
      if (document.visibilityState === 'visible') {
        reload();
      }
    };
    const timer = setInterval(again, REFRESH_MS);
    document.addEventListener('visibilitychange', again);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', again);
    };
  }, [reload]);

  return { chats, transport, reload };
}

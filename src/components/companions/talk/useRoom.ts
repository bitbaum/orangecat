'use client';

/**
 * One group of bots, as its header and its details sheet need it: who is in
 * it, what it is called, the face it wears, and the ways to change those.
 *
 * The talking is not here. Since the group sits on the shared chat frame
 * (room-chat.ts), the frame runs the turns; this hook loads the group once
 * and hands that same read to the frame's store, so opening a group asks the
 * server one time.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { API_ROUTES } from '@/config/api-routes';
import { COMPANION_COPY } from '@/config/companions';
import type { NewRoomMember, RoomView } from '@/services/companions/rooms/types';
import { logger } from '@/utils/logger';
import type { PictureChoice } from './picture-choice';
import { fetchRoom } from './room-chat';

interface Envelope<T> {
  success?: boolean;
  data?: T;
  error?: { message?: string };
}

export function useRoom(roomId: string) {
  const [room, setRoom] = useState<RoomView | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The first read, shared with the chat's store.
  const first = useMemo(
    () =>
      fetchRoom(roomId).catch(err => {
        logger.error('room failed to load', err, 'useRoom');
        return null;
      }),
    [roomId]
  );
  useEffect(() => {
    let live = true;
    setRoom(null);
    setError(null);
    void first.then(view => {
      if (live) {
        setRoom(view);
        setError(view ? null : COMPANION_COPY.talk.room.notFound);
      }
    });
    return () => {
      live = false;
    };
  }, [first]);

  const patch = useCallback(
    async (body: unknown) => {
      const res = await fetch(API_ROUTES.AI_ASSISTANTS.ROOM(roomId), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as Envelope<{ avatarUrl?: string | null }>;
      return res.ok ? (json.data ?? {}) : null;
    },
    [roomId]
  );

  const rename = useCallback(
    async (title: string) => {
      if (await patch({ title })) {
        setRoom(r => (r ? { ...r, title } : r));
      }
    },
    [patch]
  );

  /** A face of its own (shape and colour), or null for its members' faces again. */
  const setFace = useCallback(
    async (face: PictureChoice | null): Promise<boolean> => {
      const done = await patch({ face });
      if (!done) {
        return false;
      }
      setRoom(r => (r ? { ...r, avatarUrl: done.avatarUrl ?? null } : r));
      return true;
    },
    [patch]
  );

  const remove = useCallback(async () => {
    const res = await fetch(API_ROUTES.AI_ASSISTANTS.ROOM(roomId), { method: 'DELETE' });
    return res.ok;
  }, [roomId]);

  const members = useCallback(async (method: 'POST' | 'DELETE', url: string, body?: unknown) => {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as Envelope<{ members: RoomView['members'] }>;
    if (res.ok && json.data) {
      const next = json.data.members;
      setRoom(r => (r ? { ...r, members: next } : r));
      setError(null);
    } else {
      setError(json.error?.message ?? COMPANION_COPY.room.sendFailed);
    }
  }, []);

  const addMember = useCallback(
    (member: NewRoomMember) =>
      members('POST', API_ROUTES.AI_ASSISTANTS.ROOM_MEMBERS(roomId), member),
    [roomId, members]
  );
  const removeMember = useCallback(
    (memberId: string) => members('DELETE', API_ROUTES.AI_ASSISTANTS.ROOM_MEMBER(roomId, memberId)),
    [roomId, members]
  );

  return { room, error, first, rename, setFace, remove, addMember, removeMember };
}

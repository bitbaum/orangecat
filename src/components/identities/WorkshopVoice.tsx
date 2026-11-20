'use client';

/**
 * The Workshop in Messages: open it from "Writing as", and inside it choose
 * which of your names speaks (domain/identities/workshop.ts). Nobody else is
 * ever in that room, so a row of your own faces is all the picker needs.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { User } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { API_ROUTES } from '@/config/api-routes';
import { cn } from '@/lib/utils';

export interface WorkshopMember {
  id: string;
  name: string | null;
  username: string | null;
  avatarUrl: string | null;
  isCurrent: boolean;
}

export interface WorkshopRoom {
  conversationId: string;
  members: WorkshopMember[];
}

/** Open (or make) the caller's Workshop. Throws with the server's words. */
export async function openWorkshopRoom(): Promise<WorkshopRoom> {
  const response = await fetch(API_ROUTES.IDENTITIES.WORKSHOP, {
    method: 'POST',
    credentials: 'same-origin',
  });
  const payload = (await response.json().catch(() => null)) as {
    data?: WorkshopRoom;
    error?: { message?: string };
  } | null;
  if (!response.ok || !payload?.data) {
    throw new Error(payload?.error?.message || 'Could not open the Workshop. Try again.');
  }
  return payload.data;
}

/**
 * Which name speaks in the Workshop. `speakAs()` is read by the transport at
 * send time: the chosen name when the Workshop is the open conversation,
 * otherwise nothing (every other conversation is written as yourself).
 */
export function useWorkshopVoice(openConversationId: string | null | undefined) {
  const [room, setRoom] = useState<WorkshopRoom | null>(null);
  const [speakerId, setSpeakerId] = useState<string | null>(null);
  const live = useRef({ room, speakerId, openConversationId });
  live.current = { room, speakerId, openConversationId };

  useEffect(() => {
    // Asked once: which conversation is this person's Workshop, if any. It is
    // only ever made by opening it from "Writing as".
    let cancelled = false;
    fetch(API_ROUTES.IDENTITIES.WORKSHOP, { credentials: 'same-origin' })
      .then(r => (r.ok ? r.json() : null))
      .then((payload: { data?: { workshop?: WorkshopRoom | null } } | null) => {
        if (!cancelled && payload?.data?.workshop) {
          setRoom(payload.data.workshop);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [openConversationId]);

  const active = Boolean(room && openConversationId === room.conversationId);
  const speakAs = useCallback((): string | null => {
    const { room: r, speakerId: s, openConversationId: open } = live.current;
    return r && open === r.conversationId ? s : null;
  }, []);
  return { active, room, speakerId, setSpeakerId, speakAs };
}

export function WorkshopVoicePicker({ voice }: { voice: ReturnType<typeof useWorkshopVoice> }) {
  const { room, speakerId, setSpeakerId: onPick } = voice;
  if (!room) {
    return null;
  }
  const current = speakerId ?? room.members.find(m => m.isCurrent)?.id ?? null;
  return (
    <div className="px-3 pt-1" role="radiogroup" aria-label="Speaking as">
      <p className="mb-1 text-xs text-fg-secondary">Speaking as</p>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {room.members.map(member => {
          const on = member.id === current;
          return (
            <button
              key={member.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onPick(member.id)}
              className={cn(
                'flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3 text-sm',
                on
                  ? 'border-fg-primary bg-surface-raised font-medium text-fg-primary'
                  : 'border-subtle text-fg-secondary'
              )}
            >
              <Avatar className="h-6 w-6">
                <AvatarImage src={member.avatarUrl || undefined} />
                <AvatarFallback>
                  <User className="h-3.5 w-3.5" />
                </AvatarFallback>
              </Avatar>
              <span className="max-w-32 truncate">{member.name || member.username || 'You'}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

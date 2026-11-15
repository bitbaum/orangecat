'use client';

/**
 * The Cat's chats, under its row in the talk list: one lane for bots and
 * their chats, not a second list beside the first. The newest few show; the
 * rest are one tap away. xAI's notes on Grok Bot found people "rarely go back
 * beyond the most recent five" (x.ai/news/designing-grok-bot), so five it is.
 */

import { useState } from 'react';
import { Loader2, SquarePen } from 'lucide-react';
import type { ChatListState } from '@bitbaum/chatkit/react';
import { COMPANION_COPY } from '@/config/companions';
import { matchesQuery, whenLabel } from './format';

export const CAT_CHATS_SHOWN = 5;

const ROW =
  'flex min-h-11 w-full items-center gap-2 rounded-xl py-2 pl-[68px] pr-3 text-left text-sm';

function when(at: string | number): string {
  return whenLabel(typeof at === 'number' ? new Date(at).toISOString() : at);
}

export function CatChatList({
  list,
  query,
  onOpen,
  onNew,
}: {
  list: ChatListState;
  query: string;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const copy = COMPANION_COPY.talk.lane;
  const [all, setAll] = useState(false);
  const matching = list.conversations.filter(c => matchesQuery(c.title, query));
  // A search looks through every chat; otherwise the newest few, and the open one.
  const shown =
    all || query.trim()
      ? matching
      : matching.filter((c, i) => i < CAT_CHATS_SHOWN || c.id === list.activeId);
  const hidden = matching.length - shown.length;

  return (
    <ul aria-label={copy.chats} className="mb-1">
      <li>
        <button
          type="button"
          onClick={onNew}
          aria-current={list.activeId === null ? 'page' : undefined}
          className={`${ROW} ${
            list.activeId === null
              ? 'bg-surface-raised font-medium text-fg-primary'
              : 'text-fg-secondary hover:bg-surface-hover'
          }`}
        >
          <SquarePen className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{copy.newChat}</span>
        </button>
      </li>
      {shown.map(c => {
        const active = c.id === list.activeId;
        const busy = list.busyIds.has(c.id);
        const title = c.title.trim() || copy.untitled;
        const at = when(c.updatedAt);
        return (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => onOpen(c.id)}
              aria-label={[title, busy ? copy.working : at].filter(Boolean).join(', ')}
              aria-current={active ? 'page' : undefined}
              className={`${ROW} ${
                active
                  ? 'bg-surface-raised font-medium text-fg-primary'
                  : 'text-fg-secondary hover:bg-surface-hover'
              }`}
            >
              <span className="min-w-0 flex-1 truncate">{title}</span>
              {busy ? (
                <Loader2
                  className="h-3.5 w-3.5 shrink-0 animate-spin text-fg-tertiary"
                  aria-hidden="true"
                />
              ) : (
                <span className="shrink-0 text-xs text-fg-tertiary">{at}</span>
              )}
            </button>
          </li>
        );
      })}
      {(hidden > 0 || all) && !query.trim() && (
        <li>
          <button
            type="button"
            onClick={() => setAll(v => !v)}
            className={`${ROW} text-fg-tertiary hover:bg-surface-hover`}
          >
            {all ? copy.showFewer : copy.showAll(matching.length)}
          </button>
        </li>
      )}
    </ul>
  );
}

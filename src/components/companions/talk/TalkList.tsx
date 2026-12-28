'use client';

/**
 * The list: every chat the person can open, newest first. On top the search
 * and the one "+", then the first three as faces with a name, then a row
 * each: a face, the name, the last line (or, before anything was said, what
 * it is for). At the bottom, whose list it is.
 *
 * One lane: the open Cat's own chats sit under its row (CatChatList), not in
 * a second list beside this one. On a wide screen the lane folds to faces
 * only, so the conversation gets the room; the face is enough to find a bot.
 */

import Link from '@/components/ui/Link';
import { useMemo, useState } from 'react';
import { PanelLeftClose, Search } from 'lucide-react';
import type { ChatListState } from '@bitbaum/chatkit/react';
import { DevicePushRow } from '@/components/push/DevicePush';
import { COMPANION_COPY } from '@/config/companions';
import { CatChatList } from './CatChatList';
import { FaceRail, FOLD } from './FaceRail';
import { GetTheApp } from './GetTheApp';
import { ListOwner } from './ListOwner';
import { matchesQuery, nameWithJob } from './format';
import { NewMenu } from './NewMenu';
import { rowsFor, type Row } from './talk-rows';
import type { PeopleChat } from './usePeopleChats';
import type { TalkHomeData, TalkTarget } from './types';
import { sameTarget } from './types';

/** How many of the list stand on top as faces with a name. */
const TILES = 3;

export { rowsFor, type Row };

export interface TalkListProps {
  home: TalkHomeData | null;
  /** Conversations with people in them (usePeopleChats). */
  people?: readonly PeopleChat[];
  onNewPeople?: () => void;
  open: TalkTarget;
  fleetPreviews: Record<string, string | null>;
  onNewCompanion: () => void;
  onNewRoom: () => void;
  /**
   * The chats of the open Cat or bot, when the lane draws them (wide
   * screens): they sit under the open row. The names are the Cat's because
   * it had them first.
   */
  catChats?: ChatListState | null;
  onOpenCatChat?: (id: string) => void;
  onNewCatChat?: () => void;
  /** Faces only. */
  collapsed?: boolean;
  /** Offered on wide screens only; absent = no fold button. */
  onToggleCollapsed?: () => void;
}

export function TalkList(props: TalkListProps) {
  const { home, fleetPreviews, people } = props;
  const rows = useMemo(
    () => (home ? rowsFor(home, fleetPreviews, people) : []),
    [home, fleetPreviews, people]
  );
  return props.collapsed ? (
    <FaceRail {...props} rows={rows} />
  ) : (
    <FullList {...props} rows={rows} />
  );
}

function FullList({
  home,
  open,
  rows,
  onNewCompanion,
  onNewRoom,
  onNewPeople,
  catChats,
  onOpenCatChat,
  onNewCatChat,
  onToggleCollapsed,
}: TalkListProps & { rows: Row[] }) {
  const [query, setQuery] = useState('');
  const copy = COMPANION_COPY.talk;
  // The row whose chats these are: the open Cat's or the open bot's.
  const chatsUnder =
    open?.kind === 'cat'
      ? 'cat'
      : open?.kind === 'companion'
        ? `c:${open.id}`
        : open?.kind === 'fleet'
          ? `f:${open.slug}`
          : null;
  const showCatChats = !!chatsUnder && !!catChats && !!onOpenCatChat && !!onNewCatChat;
  // The Cat or bot stays when its chats match, though its name does not.
  const shown = rows.filter(
    r =>
      matchesQuery(`${r.title} ${r.job ?? ''}`, query) ||
      (r.key === chatsUnder &&
        showCatChats &&
        catChats.conversations.some(c => matchesQuery(c.title, query)))
  );

  // The three on top as faces with a name: the Cat and whoever was spoken to
  // last. A search shows one plain list, so a match is never in two places.
  const tiles = query ? [] : shown.slice(0, TILES);
  const listed = query ? shown : shown.slice(TILES);
  const chatsOf = (row: Row) =>
    row.key === chatsUnder && showCatChats ? (
      <CatChatList list={catChats} query={query} onOpen={onOpenCatChat} onNew={onNewCatChat} />
    ) : null;

  return (
    <nav aria-label={copy.title} className="flex h-full min-h-0 flex-col">
      <h1 className="sr-only">{copy.listTitle}</h1>
      <div className="flex items-center gap-1 px-3 pb-2 pt-3">
        {onToggleCollapsed && (
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={copy.lane.collapse}
            title={copy.lane.collapse}
            className={FOLD}
          >
            <PanelLeftClose className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-surface-raised px-4">
          <Search className="h-4 w-4 shrink-0 text-fg-tertiary" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={copy.search}
            aria-label={copy.search}
            className="min-w-0 flex-1 bg-transparent text-base text-fg-primary outline-none placeholder:text-fg-tertiary"
          />
        </label>
        <NewMenu onNewCompanion={onNewCompanion} onNewRoom={onNewRoom} onNewPeople={onNewPeople} />
      </div>

      <DevicePushRow />
      <div className="min-h-0 flex-1 overflow-y-auto px-2">
        {home && shown.length === 0 && (
          <div className="px-3 py-10 text-center">
            <p className="mb-1 text-base font-semibold text-fg-primary">{copy.empty.title}</p>
            <p className="mb-0 text-sm text-fg-secondary">{copy.empty.body}</p>
          </div>
        )}
        {tiles.length > 0 && (
          <ul className="grid grid-cols-3 gap-1 pb-2">
            {tiles.map(row => {
              const active = sameTarget(open, row.target);
              const chats = chatsOf(row);
              return (
                // The tile and, when it is the open one, its chats across the
                // whole row under the three faces.
                <li key={row.key} className="contents">
                  <Link
                    href={row.href}
                    aria-current={active ? 'page' : undefined}
                    title={nameWithJob(row.title, row.job)}
                    className={`relative flex min-w-0 flex-col items-center gap-1.5 rounded-2xl px-1 py-2 ${
                      active ? 'bg-surface-raised' : 'hover:bg-surface-hover'
                    }`}
                  >
                    {row.face(56)}
                    <span className="w-full truncate text-center text-xs font-medium text-fg-primary">
                      {row.title}
                    </span>
                    {!!row.unread && (
                      <Unread count={row.unread} className="absolute right-2 top-1" />
                    )}
                  </Link>
                  {chats && <div className="order-last col-span-3">{chats}</div>}
                </li>
              );
            })}
          </ul>
        )}
        <ul>
          {listed.map(row => {
            const active = sameTarget(open, row.target);
            return (
              <li key={row.key}>
                <Link
                  href={row.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-14 items-center gap-3 rounded-2xl px-3 py-1.5 ${
                    active ? 'bg-surface-raised' : 'hover:bg-surface-hover'
                  }`}
                >
                  {row.face(40)}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-medium text-fg-primary">
                      {row.title}
                    </span>
                    <span className="flex items-center gap-2">
                      {/* What was said last; before anything was said, what it is for. */}
                      <span className="min-w-0 flex-1 truncate text-sm text-fg-secondary">
                        {row.preview ||
                          row.job ||
                          (row.target?.kind === 'people' ? copy.noActivityYet : copy.noJob)}
                      </span>
                      {!!row.unread && <Unread count={row.unread} />}
                    </span>
                  </span>
                </Link>
                {chatsOf(row)}
              </li>
            );
          })}
          {home && !home.fleet.mapReachable && (
            <li className="px-3 py-2 text-xs text-fg-tertiary">{copy.fleetUnreachable}</li>
          )}
        </ul>
      </div>

      <div className="px-3 pb-3 pt-2">
        <ListOwner />
        <GetTheApp />
      </div>
    </nav>
  );
}

/** How many messages wait, on a row or on a face. */
function Unread({ count, className = '' }: { count: number; className?: string }) {
  return (
    <span
      aria-label={COMPANION_COPY.talk.people.unread(count)}
      className={`flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-fg-primary px-1.5 text-xs font-semibold text-fg-inverted ${className}`}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}

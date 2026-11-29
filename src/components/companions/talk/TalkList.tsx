'use client';

/**
 * The list: every chat the person can open, one anatomy per row — a face,
 * the name with its job, the last line, when — newest first, with a search
 * box and one "+" that offers New companion · New group chat.
 *
 * One lane: the open Cat's own chats sit under its row (CatChatList), not in
 * a second list beside this one. On a wide screen the lane folds to faces
 * only, so the conversation gets the room; the face is enough to find a bot.
 */

import Link from '@/components/ui/Link';
import { useMemo, useState } from 'react';
import { PanelLeftClose, PanelLeftOpen, Search } from 'lucide-react';
import type { ChatListState } from '@bitbaum/chatkit/react';
import { CAT_AGENT } from '@/config/cat-hub';
import { COMPANION_COPY } from '@/config/companions';
import { ROUTES } from '@/config/routes';
import { CatChatList } from './CatChatList';
import { Face, GroupFaces } from './CompanionFace';
import { matchesQuery, nameWithJob, whenLabel } from './format';
import { NewMenu } from './NewMenu';
import type { TalkHomeData, TalkTarget } from './types';
import { sameTarget } from './types';

interface Row {
  key: string;
  href: string;
  target: TalkTarget;
  title: string;
  job: string | null;
  preview: string | null;
  at: string | null;
  face: (size: number) => React.ReactNode;
  /** Stays at the top whatever was said last: the one bot that can act here. */
  pinned?: boolean;
}

/** The OrangeCat app icon, the Cat's face in the list. */
const CAT_MARK = '/icons/icon-192.png';

export function rowsFor(home: TalkHomeData, fleetPreviews: Record<string, string | null>): Row[] {
  const rows: Row[] = [
    {
      key: 'cat',
      href: ROUTES.AI_ASSISTANTS.TALK_CAT,
      target: { kind: 'cat' },
      title: CAT_AGENT.name,
      job: COMPANION_COPY.talk.cat.job,
      preview: COMPANION_COPY.talk.cat.preview,
      at: null,
      face: size => <Face name={CAT_AGENT.name} avatarUrl={CAT_MARK} size={size} />,
      pinned: true,
    },
  ];
  for (const c of home.companions) {
    rows.push({
      key: `c:${c.id}`,
      href: ROUTES.AI_ASSISTANTS.TALK_WITH(c.id),
      target: { kind: 'companion', id: c.id },
      title: c.title,
      job: c.description,
      preview: c.preview,
      at: c.lastAt,
      face: size => <Face name={c.title} avatarUrl={c.avatarUrl} size={size} />,
    });
  }
  for (const r of home.rooms) {
    rows.push({
      key: `r:${r.id}`,
      href: ROUTES.AI_ASSISTANTS.TALK_ROOM(r.id),
      target: { kind: 'room', id: r.id },
      title: r.title,
      job: null,
      preview: r.preview ?? COMPANION_COPY.talk.groupLine(r.members.length),
      at: r.lastMessageAt ?? r.createdAt,
      face: size => <GroupFaces members={r.members} avatarUrl={r.avatarUrl} size={size} />,
    });
  }
  for (const b of home.fleet.bots) {
    rows.push({
      key: `f:${b.slug}`,
      href: ROUTES.AI_ASSISTANTS.TALK_FLEET(b.slug),
      target: { kind: 'fleet', slug: b.slug },
      title: b.name,
      job: b.job,
      preview: fleetPreviews[b.slug] ?? null,
      at: null,
      face: size => <Face name={b.name} avatarUrl={b.mark} size={size} />,
    });
  }
  return rows.sort((a, b) => {
    if (a.pinned !== b.pinned) {
      return a.pinned ? -1 : 1;
    }
    if (a.at && b.at) {
      return b.at.localeCompare(a.at);
    }
    return a.at ? -1 : b.at ? 1 : 0;
  });
}

interface TalkListProps {
  home: TalkHomeData | null;
  open: TalkTarget;
  fleetPreviews: Record<string, string | null>;
  onNewCompanion: () => void;
  onNewRoom: () => void;
  /** The open Cat's chats, when the lane draws them (wide screens). */
  catChats?: ChatListState | null;
  onOpenCatChat?: (id: string) => void;
  onNewCatChat?: () => void;
  /** Faces only. */
  collapsed?: boolean;
  /** Offered on wide screens only; absent = no fold button. */
  onToggleCollapsed?: () => void;
}

export function TalkList(props: TalkListProps) {
  const { home, fleetPreviews } = props;
  const rows = useMemo(() => (home ? rowsFor(home, fleetPreviews) : []), [home, fleetPreviews]);
  return props.collapsed ? (
    <FaceRail {...props} rows={rows} />
  ) : (
    <FullList {...props} rows={rows} />
  );
}

const FOLD =
  'flex h-11 w-11 items-center justify-center rounded-full text-fg-secondary hover:bg-surface-hover hover:text-fg-primary';

/** Faces only: one column of faces, the open one ringed, the name on hover. */
function FaceRail({
  open,
  rows,
  onNewCompanion,
  onNewRoom,
  onToggleCollapsed,
}: TalkListProps & { rows: Row[] }) {
  const copy = COMPANION_COPY.talk;
  return (
    <nav aria-label={copy.title} className="flex h-full min-h-0 flex-col items-center">
      <div className="flex flex-col items-center gap-1 pb-2 pt-3">
        {onToggleCollapsed && (
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={copy.lane.expand}
            title={copy.lane.expand}
            className={FOLD}
          >
            <PanelLeftOpen className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        <NewMenu onNewCompanion={onNewCompanion} onNewRoom={onNewRoom} />
      </div>
      <ul className="flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-y-auto py-1">
        {rows.map(row => {
          const active = sameTarget(open, row.target);
          return (
            <li key={row.key}>
              <Link
                href={row.href}
                aria-label={row.title}
                title={row.title}
                aria-current={active ? 'page' : undefined}
                className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                  active ? 'bg-surface-raised ring-2 ring-fg-primary' : 'hover:bg-surface-hover'
                }`}
              >
                {row.face(40)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function FullList({
  home,
  open,
  rows,
  onNewCompanion,
  onNewRoom,
  catChats,
  onOpenCatChat,
  onNewCatChat,
  onToggleCollapsed,
}: TalkListProps & { rows: Row[] }) {
  const [query, setQuery] = useState('');
  const copy = COMPANION_COPY.talk;
  const catOpen = open?.kind === 'cat';
  const showCatChats = catOpen && !!catChats && !!onOpenCatChat && !!onNewCatChat;
  // The Cat stays when its chats match, though its name does not.
  const shown = rows.filter(
    r =>
      matchesQuery(`${r.title} ${r.job ?? ''}`, query) ||
      (r.key === 'cat' &&
        showCatChats &&
        catChats.conversations.some(c => matchesQuery(c.title, query)))
  );

  return (
    <nav aria-label={copy.title} className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-1 px-4 pb-2 pt-3">
        <h1 className="mb-0 min-w-0 flex-1 text-xl font-semibold text-fg-primary">{copy.title}</h1>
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
        <NewMenu onNewCompanion={onNewCompanion} onNewRoom={onNewRoom} />
      </div>

      <ul className="min-h-0 flex-1 overflow-y-auto px-2">
        {home && shown.length === 0 && (
          <li className="px-3 py-10 text-center">
            <p className="mb-1 text-base font-semibold text-fg-primary">{copy.empty.title}</p>
            <p className="mb-0 text-sm text-fg-secondary">{copy.empty.body}</p>
          </li>
        )}
        {shown.map(row => {
          const active = sameTarget(open, row.target);
          return (
            <li key={row.key}>
              <Link
                href={row.href}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-[72px] items-center gap-3 rounded-2xl px-3 py-2 ${
                  active ? 'bg-surface-raised' : 'hover:bg-surface-hover'
                }`}
              >
                {row.face(48)}
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate text-base font-medium text-fg-primary">
                      {nameWithJob(row.title, row.job)}
                    </span>
                    <span className="shrink-0 text-xs text-fg-tertiary">{whenLabel(row.at)}</span>
                  </span>
                  <span className="block truncate text-sm text-fg-secondary">
                    {(row.preview ?? (row.job ? '' : copy.noJob)) || copy.noActivityYet}
                  </span>
                </span>
              </Link>
              {row.key === 'cat' && showCatChats && (
                <CatChatList
                  list={catChats}
                  query={query}
                  onOpen={onOpenCatChat}
                  onNew={onNewCatChat}
                />
              )}
            </li>
          );
        })}
        {home && !home.fleet.mapReachable && (
          <li className="px-3 py-2 text-xs text-fg-tertiary">{copy.fleetUnreachable}</li>
        )}
      </ul>

      <div className="px-3 pb-3 pt-2">
        <label className="flex h-11 items-center gap-2 rounded-full bg-surface-raised px-4">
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
      </div>
    </nav>
  );
}

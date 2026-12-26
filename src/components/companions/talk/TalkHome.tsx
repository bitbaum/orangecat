'use client';

/**
 * Catbot: the list on the left, the open chat on the right; on a phone one or
 * the other, the address deciding which. Bots, people and groups are one
 * list. It is loaded once and refreshed after every turn, so the last line
 * and the order stay true.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { ChatAppHandle, ChatListState } from '@bitbaum/chatkit/react';
import { API_ROUTES } from '@/config/api-routes';
import { COMPANION_COPY } from '@/config/companions';
import { APP_CONTENT_HEIGHT_CLASS, IMMERSIVE_CHAT_ATTR } from '@/config/layout-chrome';
import { ROUTES } from '@/config/routes';
import { STORAGE_KEYS } from '@/config/storage-keys';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import type { CompanionRow } from '@/services/companions/talk-home';
import { logger } from '@/utils/logger';
import { CatChat } from './CatChat';
import { CompanionChat } from './CompanionChat';
import { ConnectionNotice } from './ConnectionNotice';
import { FleetChat } from './FleetChat';
import { JoinSheet } from './JoinSheet';
import { NewCompanionSheet } from './NewCompanionSheet';
import { NewPeopleSheet } from './NewPeopleSheet';
import { NewRoomSheet } from './NewRoomSheet';
import { PeopleChatPane } from './PeopleChatPane';
import { RoomChat } from './RoomChat';
import { TalkList } from './TalkList';
import { targetFromParams, type TalkHomeData, type TalkTarget } from './types';
import { usePeopleChats } from './usePeopleChats';

interface Envelope<T> {
  data?: T;
}

/** Where the lane sits beside the chat (Tailwind `lg`), and where chatkit's
 *  own rail would have stood: below it the Cat keeps chatkit's drawer. */
const LANE_QUERY = '(min-width: 64rem)';

/** The list row an open chat's own chats sit under (TalkList's row keys), or null where there are none. */
const laneKey = (target: TalkTarget) =>
  target?.kind === 'cat'
    ? 'cat'
    : target?.kind === 'companion'
      ? `c:${target.id}`
      : target?.kind === 'fleet'
        ? `f:${target.slug}`
        : null;

/** The lane folded to faces, remembered on this device. */
function useLaneCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(STORAGE_KEYS.TALK_LANE_COLLAPSED) === '1');
    } catch {
      // Storage unavailable: the lane starts open.
    }
  }, []);
  const toggle = useCallback(() => {
    setCollapsed(v => {
      try {
        localStorage.setItem(STORAGE_KEYS.TALK_LANE_COLLAPSED, v ? '0' : '1');
      } catch {
        // Not remembered; it still folds now.
      }
      return !v;
    });
  }, []);
  return [collapsed, toggle];
}

export function TalkHome({ userId }: { userId: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const target = targetFromParams(params);
  const [home, setHome] = useState<TalkHomeData | null>(null);
  const [fleetPreviews, setFleetPreviews] = useState<Record<string, string | null>>({});
  const [sheet, setSheet] = useState<'companion' | 'room' | 'people' | null>(null);
  const people = usePeopleChats(userId);
  // "Make a bot" from anywhere else lands here with the sheet already open.
  const wantsNew = params?.get('new') === 'bot';
  useEffect(() => {
    if (wantsNew) {
      setSheet('companion');
      router.replace(ROUTES.AI_ASSISTANTS.TALK);
    }
  }, [wantsNew, router]);
  const wide = useMediaQuery(LANE_QUERY);
  const [collapsedPref, toggleCollapsed] = useLaneCollapsed();
  const collapsed = wide && collapsedPref;
  // The chats of the open Cat or bot (a fleet bot too), drawn in the lane under its row; the
  // handle opens them. One chat is open at a time, so one state holds,
  // and it says whose chats it has: a list is never shown under another row.
  const [chats, setChats] = useState<{ of: string; list: ChatListState } | null>(null);
  const catHandle = useRef<ChatAppHandle | null>(null);
  const chatsOf = laneKey(target);
  const setCatChats = useCallback(
    (list: ChatListState) => {
      if (chatsOf) {
        setChats({ of: chatsOf, list });
      }
    },
    [chatsOf]
  );
  const catChats = chats && chats.of === chatsOf ? chats.list : null;

  const load = useCallback(async () => {
    try {
      const res = await fetch(API_ROUTES.AI_ASSISTANTS.TALK);
      const json = (await res.json()) as Envelope<TalkHomeData>;
      if (res.ok && json.data) {
        setHome(json.data);
      }
    } catch (err) {
      logger.error('talk home failed to load', err, 'TalkHome');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // A companion not on the list this screen holds. Most often it is the bot
  // the person made a moment ago, so the list is read again first: read from
  // the list it is theirs, with its routines, abilities and chips. Only one
  // that is still not there (someone else's, opened from a link) is fetched
  // by itself, for its name (RLS decides whether it exists).
  const companionId = target?.kind === 'companion' ? target.id : null;
  const known = companionId ? home?.companions.find(c => c.id === companionId) : undefined;
  useEffect(() => {
    if (!companionId || !home || known) {
      return;
    }
    let cancelled = false;
    (async () => {
      const fresh = await fetch(API_ROUTES.AI_ASSISTANTS.TALK)
        .then(async r => (r.ok ? ((await r.json()) as Envelope<TalkHomeData>).data : undefined))
        .catch(() => undefined);
      if (cancelled) {
        return;
      }
      if (fresh?.companions.some(c => c.id === companionId)) {
        setHome(fresh);
        return;
      }
      const res = await fetch(API_ROUTES.AI_ASSISTANTS.BY_ID(companionId));
      const json = (await res.json().catch(() => ({}))) as Envelope<Record<string, unknown>>;
      if (cancelled || !res.ok || !json.data) {
        return;
      }
      const a = json.data;
      const row: CompanionRow = {
        id: companionId,
        title: String(a.title ?? ''),
        description: (a.description as string | null) ?? null,
        avatarUrl: (a.avatar_url as string | null) ?? null,
        welcomeMessage: (a.welcome_message as string | null) ?? null,
        mine: false,
        lastAt: null,
        preview: null,
      };
      setHome(h =>
        h && !h.companions.some(c => c.id === row.id)
          ? { ...h, companions: [...h.companions, row] }
          : h
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [companionId, home, known]);

  const reloadPeople = people.reload;
  const back = useCallback(() => {
    // What was read in the open chat is no longer unread on the list.
    reloadPeople();
    router.push(ROUTES.AI_ASSISTANTS.TALK);
  }, [router, reloadPeople]);
  const onPreview = useCallback(
    (slug: string, preview: string | null) =>
      setFleetPreviews(p => (p[slug] === preview ? p : { ...p, [slug]: preview })),
    []
  );

  let conversation: React.ReactNode = null;
  if (target?.kind === 'cat') {
    conversation = (
      <CatChat onBack={back} hostList={wide} onListChange={setCatChats} handleRef={catHandle} />
    );
  } else if (target?.kind === 'companion') {
    conversation = (
      <CompanionChat
        key={target.id}
        id={target.id}
        row={known ?? null}
        onBack={back}
        onActivity={() => void load()}
        hostList={wide}
        onListChange={setCatChats}
        handleRef={catHandle}
      />
    );
  } else if (target?.kind === 'fleet') {
    conversation = (
      <FleetChat
        key={target.slug}
        slug={target.slug}
        bot={home?.fleet.bots.find(b => b.slug === target.slug) ?? null}
        onBack={back}
        onPreview={onPreview}
        hostList={wide}
        onListChange={setCatChats}
        handleRef={catHandle}
      />
    );
  } else if (target?.kind === 'room') {
    conversation = (
      <RoomChat
        key={target.id}
        id={target.id}
        home={home}
        onBack={back}
        onActivity={() => void load()}
        onDeleted={() => {
          void load();
          back();
        }}
      />
    );
  } else if (target?.kind === 'people') {
    conversation = (
      <PeopleChatPane key={target.id} userId={userId} conversationId={target.id} onBack={back} />
    );
  }

  return (
    <div className={`flex min-h-0 ${APP_CONTENT_HEIGHT_CLASS}`}>
      <aside
        className={`${target ? 'hidden lg:flex' : 'flex'} min-h-0 w-full flex-col border-subtle lg:shrink-0 lg:border-r ${
          collapsed ? 'lg:w-[72px]' : 'lg:w-80'
        }`}
      >
        <TalkList
          home={home}
          people={people.chats}
          open={target}
          fleetPreviews={fleetPreviews}
          onNewPeople={() => setSheet('people')}
          onNewCompanion={() => setSheet('companion')}
          onNewRoom={() => setSheet('room')}
          catChats={wide ? catChats : null}
          onOpenCatChat={id => catHandle.current?.openConversation(id)}
          onNewCatChat={() => catHandle.current?.newChat()}
          collapsed={collapsed}
          onToggleCollapsed={wide ? toggleCollapsed : undefined}
        />
      </aside>
      {/* An open chat is the whole phone screen, as the Cat's is: its own
          floating header carries the way back to this list. */}
      <section
        className={`${target ? 'flex' : 'hidden lg:flex'} relative min-h-0 min-w-0 flex-1 flex-col`}
        {...(conversation ? { [IMMERSIVE_CHAT_ATTR]: '' } : {})}
      >
        {conversation ?? (
          <div className="flex flex-1 items-center justify-center p-8 text-center">
            <p className="mb-0 max-w-prose text-base text-fg-secondary">
              {COMPANION_COPY.talk.empty.body}
            </p>
          </div>
        )}
      </section>
      <ConnectionNotice />
      <NewCompanionSheet
        open={sheet === 'companion'}
        onClose={() => setSheet(null)}
        companions={home?.companions}
        fleet={home?.fleet.bots}
      />
      <NewRoomSheet open={sheet === 'room'} home={home} onClose={() => setSheet(null)} />
      <NewPeopleSheet
        open={sheet === 'people'}
        transport={people.transport}
        onClose={() => setSheet(null)}
        onOpened={people.reload}
      />
      <JoinSheet onJoined={() => void load()} />
    </div>
  );
}

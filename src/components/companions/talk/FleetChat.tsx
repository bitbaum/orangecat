'use client';

/**
 * One of the fleet's bots, one to one, on the same chat frame as the Cat and
 * a person's own bots. The product answers over the shared /api/ask contract;
 * the chats stay in this browser (fleet-chat.ts), and the line under the box
 * says so, with the way to the product itself for everything it does beyond
 * a chat.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, ChevronLeft } from 'lucide-react';
import { ChatApp, type ChatAppHandle, type ChatListState } from '@bitbaum/chatkit/react';
import '@bitbaum/chatkit/styles.css';
import { COMPANION_COPY } from '@/config/companions';
import { FLEET_BOTS, fleetBotVisitUrl } from '@/config/fleet-bots';
import { useDisplayDate } from '@/hooks/useDisplayDate';
import { CHAT_VOICE } from '@/hooks/useDictation';
import { useListenSpeaker } from '@/hooks/useListenSpeaker';
import { ATTACHMENT_UNSUPPORTED_COPY } from '@/components/ai-chat/ModernChatPanel/attachments';
import type { FleetBot } from '@/services/companions/rooms/fleet';
import { fleetAttach } from './attachments';
import { Face } from './CompanionFace';
import { fleetConversationStore, fleetTransport, lastFleetLine } from './fleet-chat';
import { DetailRow, TalkDetailsSheet } from './TalkDetailsSheet';

export function FleetChat({
  slug,
  bot,
  onBack,
  onPreview,
  hostList,
  onListChange,
  handleRef,
}: {
  slug: string;
  bot: FleetBot | null;
  onBack: () => void;
  onPreview: (slug: string, preview: string | null) => void;
  /** The talk list draws this bot's chats under its row (wide screens). */
  hostList?: boolean;
  onListChange?: (list: ChatListState) => void;
  handleRef?: { current: ChatAppHandle | null };
}) {
  const [details, setDetails] = useState(false);
  const copy = COMPANION_COPY.talk;
  const { locale } = useDisplayDate();
  const speaker = useListenSpeaker();
  const name = bot?.name ?? slug;
  const host = bot ? new URL(bot.url).host : '';
  const opening = FLEET_BOTS[slug]?.opening;
  const visit = bot ? fleetBotVisitUrl(bot.url, slug) : null;
  const chat = useRef<ChatAppHandle | null>(null);

  const later = useRef(onPreview);
  later.current = onPreview;
  const { store, transport } = useMemo(
    () => ({
      store: fleetConversationStore(slug),
      transport: fleetTransport(slug, { onAnswered: text => later.current(slug, text) }),
    }),
    [slug]
  );
  // The bot's row in the list shows what was said last, also before a turn.
  useEffect(() => {
    let live = true;
    lastFleetLine(store)
      .then(line => live && later.current(slug, line))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [slug, store]);

  const setChat = useCallback(
    (h: ChatAppHandle | null) => {
      chat.current = h;
      if (handleRef) {
        handleRef.current = h;
      }
    },
    [handleRef]
  );

  return (
    <>
      <div className="oc-chat-app oc-chat-named min-h-0 min-w-0 flex-1" data-fc-place="hidden">
        <ChatApp
          key={slug}
          ref={setChat}
          name={name}
          store={store}
          transport={transport}
          fill="parent"
          rememberKey={`oc-fleet-open:${slug}`}
          // What is asked here stays on the device already.
          temporaryChats={false}
          locale={locale}
          hostList={hostList}
          onListChange={onListChange}
          placeholder={copy.fleet.placeholder(name)}
          talk={{ speaker }}
          starters={opening?.starters}
          startersTitle={
            <div className="flex flex-col gap-2">
              {(opening?.line || bot?.job) && (
                <p className="mb-0 text-base text-fg-primary">{opening?.line ?? bot?.job}</p>
              )}
              {visit && (
                <a
                  href={visit}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-1 text-base text-fg-primary underline underline-offset-4"
                >
                  {copy.fleet.open(name)}
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </a>
              )}
            </div>
          }
          headerStart={
            <>
              <button
                type="button"
                className="ck-glass lg:!hidden"
                aria-label={copy.back}
                onClick={onBack}
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="ck-glass oc-chat-who flex min-w-0 items-center gap-2 pl-1 pr-3"
                onClick={() => setDetails(true)}
                aria-label={`${name} · ${copy.details}`}
              >
                <Face name={name} avatarUrl={bot?.mark} size={32} />
                <span className="max-w-[28vw] truncate text-base font-medium lg:max-w-48">
                  {name}
                </span>
              </button>
            </>
          }
          composer={{
            layout: 'inline',
            attach: fleetAttach(name),
            attachmentOnlyText: copy.attach.only,
            voice: CHAT_VOICE,
            labels: { attachNotes: { wrongType: () => ATTACHMENT_UNSUPPORTED_COPY } },
          }}
          thread={{ speaker, share: false, labels: { working: copy.fleet.working(name) } }}
          // The product's name stays a link for the whole chat: the opening's
          // "Open" scrolls away with the first answer.
          footnote={
            visit ? (
              <>
                {copy.fleetFrom}{' '}
                <a
                  href={visit}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2"
                >
                  {host}
                </a>{' '}
                · {copy.fleetSaved}
              </>
            ) : (
              copy.fleetUnreachable
            )
          }
        />
      </div>
      <TalkDetailsSheet
        open={details}
        onClose={() => setDetails(false)}
        title={name}
        face={<Face name={name} avatarUrl={bot?.mark} size={96} />}
        lines={[bot?.what, host ? copy.fleetLine(host) : copy.fleetUnreachable]}
      >
        <div className="flex flex-col">
          {visit && <DetailRow href={visit}>{copy.fleet.open(name)}</DetailRow>}
          <DetailRow
            onClick={() => {
              chat.current?.newChat();
              setDetails(false);
            }}
          >
            {COMPANION_COPY.room.newConversation}
          </DetailRow>
        </div>
      </TalkDetailsSheet>
    </>
  );
}

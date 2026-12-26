'use client';

/**
 * One bot, one to one, on the same chat frame as the Cat (chatkit's ChatApp):
 * its chats in the lane or behind the Chats button, a new chat, rename and
 * delete, Stop, Retry, a message queued while it answers, and Talk. The
 * turns are the bot's own stored threads (bot-chat.ts). A bot made in a
 * minute asks what it is for; that question and its choices are the starters
 * of its first chat.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import type { ConversationSummary } from '@bitbaum/chatkit';
import { ChatApp, type ChatAppHandle, type ChatListState } from '@bitbaum/chatkit/react';
import '@bitbaum/chatkit/styles.css';
import { COMPANION_COPY } from '@/config/companions';
import { ROUTES } from '@/config/routes';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';
import { useDisplayDate } from '@/hooks/useDisplayDate';
import { CHAT_VOICE } from '@/hooks/useDictation';
import { useListenSpeaker } from '@/hooks/useListenSpeaker';
import { ATTACHMENT_UNSUPPORTED_COPY } from '@/components/ai-chat/ModernChatPanel/attachments';
import type { PendingAction } from '@/components/ai-chat/usePendingActions';
import type { CompanionRow } from '@/services/companions/talk-home';
import { waitingActions } from '@/stores/waiting';
import { COMPANION_ATTACH } from './attachments';
import { botConversationStore, botTransport } from './bot-chat';
import { BotPage } from './BotPage';
import { readChosenModel } from './chosen-model';
import { Face } from './CompanionFace';
import { DoItCard } from './DoItCard';
import { ModelRow } from './ModelRow';
import { SuggestionChips, useSuggestionChips } from './SuggestionChips';
import { DetailRow, TalkDetailsSheet } from './TalkDetailsSheet';
import { whenLabel } from './format';

/**
 * Hidden where the list stands beside the chat. Forced: the chat package's
 * styles are not in a layer, so a plain `lg:hidden` loses to `.ck-glass`.
 */
const PHONE_ONLY = 'lg:!hidden';

const at = (c: ConversationSummary) =>
  typeof c.updatedAt === 'number' ? new Date(c.updatedAt).toISOString() : c.updatedAt;

export function CompanionChat({
  id,
  row,
  onBack,
  onActivity,
  hostList,
  onListChange,
  handleRef,
}: {
  id: string;
  row: CompanionRow | null;
  onBack: () => void;
  onActivity: () => void;
  /** The talk list draws this bot's chats under its row (wide screens). */
  hostList?: boolean;
  onListChange?: (list: ChatListState) => void;
  handleRef?: { current: ChatAppHandle | null };
}) {
  const copy = COMPANION_COPY.talk;
  const name = row?.title ?? '…';
  const { formatAmountBtc } = useDisplayCurrency();
  const { locale } = useDisplayDate();
  const speaker = useListenSpeaker();
  const chips = useSuggestionChips(row?.mine ? id : null);
  const [details, setDetails] = useState(false);
  const chat = useRef<ChatAppHandle | null>(null);
  const [list, setList] = useState<ChatListState | null>(null);
  // What the bot asked and nobody answered, by conversation.
  const [waiting, setWaiting] = useState<Record<string, PendingAction | null>>({});
  // A card that ran wrote its outcome into the stored thread: the chat is
  // opened again from the server so the line shows where it was asked for.
  const [reread, setReread] = useState(0);

  const later = useRef({ onActivity, formatAmountBtc });
  later.current = { onActivity, formatAmountBtc };
  const { store, transport } = useMemo(() => {
    const hooks = {
      onWaiting: (conversationId: string, action: PendingAction | null) => {
        setWaiting(w => ({ ...w, [conversationId]: action }));
        if (action) {
          void waitingActions.refresh();
        }
      },
      onAnswered: () => later.current.onActivity(),
      model: () => readChosenModel(id),
      amount: (btc: number) => later.current.formatAmountBtc(btc),
    };
    return { store: botConversationStore(id, hooks), transport: botTransport(id, hooks) };
  }, [id]);

  // A bot is one ongoing conversation: it opens on its latest chat, not on an
  // empty one. `undefined` = not known yet; `null` = a new chat.
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    store
      .list()
      .then(rows => live && setOpen(o => (o === undefined ? (rows[0]?.id ?? null) : o)))
      .catch(() => live && setOpen(o => (o === undefined ? null : o)));
    return () => {
      live = false;
    };
  }, [store]);

  const setChat = useCallback(
    (h: ChatAppHandle | null) => {
      chat.current = h;
      if (handleRef) {
        handleRef.current = h;
      }
    },
    [handleRef]
  );
  const onList = useCallback(
    (next: ChatListState) => {
      setList(next);
      onListChange?.(next);
    },
    [onListChange]
  );

  const threads = (list?.conversations ?? []).map(c => ({
    id: c.id,
    title: c.title,
    last_message_at: at(c),
    created_at: at(c),
  }));
  const openThread = (threadId: string | null) => {
    setOpen(threadId);
    setDetails(false);
  };

  // The person's own bot has a page; somebody else's has the short sheet.
  const page = details && row?.mine;
  if (open === undefined) {
    return <div className="min-h-0 flex-1" aria-busy="true" />;
  }

  // Still waiting for its job: the starters ask it. A shelf bot has a job
  // from the start, so it never asks.
  const fresh = Boolean(row?.mine && !row.description);
  const card = open ? waiting[open] : null;
  const above =
    card || (!fresh && chips.length > 0) ? (
      <>
        {card && (
          // Keyed by the action: a second card in the same chat starts clean
          // instead of inheriting the first one's failure line.
          <DoItCard
            key={card.id}
            action={card}
            asker={name}
            onDone={() => setWaiting(w => ({ ...w, [open as string]: null }))}
            onOutcome={() => {
              void waitingActions.refresh();
              setReread(n => n + 1);
            }}
          />
        )}
        {!fresh && chips.length > 0 && (
          <SuggestionChips chips={chips} onPick={draft => chat.current?.fill(draft)} />
        )}
      </>
    ) : undefined;

  return (
    <>
      {page && row && (
        <BotPage
          row={row}
          threads={threads}
          activeThreadId={open}
          onBack={() => setDetails(false)}
          onSaved={onActivity}
          onNewThread={() => openThread(null)}
          onThread={openThread}
        />
      )}
      {/* The chat stays where it is behind the bot's page: an answer still
          being written arrives, and the words in the box are kept. */}
      <div
        className={`oc-chat-app min-h-0 min-w-0 flex-1 ${page ? '!hidden' : ''}`}
        data-fc-place="hidden"
      >
        <ChatApp
          key={`${id}:${reread}`}
          ref={setChat}
          name={name}
          store={store}
          transport={transport}
          fill="parent"
          // The open chat is held here, so the bot's page can open one too.
          rememberKey={null}
          conversationId={open}
          onConversationChange={setOpen}
          // A bot keeps what it is told: it has no chat that keeps nothing.
          temporaryChats={false}
          locale={locale}
          hostList={hostList}
          onListChange={onList}
          placeholder={copy.companion.placeholder(name)}
          talk={{ speaker }}
          starters={fresh ? copy.starters.firstOptions : undefined}
          startersTitle={
            <div className="flex flex-col gap-1">
              {fresh ? (
                <p className="mb-0 text-base text-fg-primary">{copy.starters.firstQuestion}</p>
              ) : (
                row?.welcomeMessage && (
                  <p className="mb-0 text-base text-fg-primary">{row.welcomeMessage}</p>
                )
              )}
              <p className="mb-0 text-xs text-fg-tertiary">{COMPANION_COPY.disclosure(name)}</p>
            </div>
          }
          headerStart={
            <>
              <button
                type="button"
                className={`ck-glass ${PHONE_ONLY}`}
                aria-label={copy.back}
                onClick={onBack}
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              {/* Who this is, always in sight: the frame's own title is the
                  chat's, and on a phone there is no list beside the chat. */}
              <button
                type="button"
                className="ck-glass flex min-w-0 items-center gap-2 pl-1 pr-3"
                onClick={() => setDetails(true)}
                aria-label={`${name} · ${copy.details}`}
              >
                <Face name={name} avatarUrl={row?.avatarUrl} size={32} />
                <span className="max-w-[28vw] truncate text-base font-medium lg:max-w-48">
                  {name}
                </span>
              </button>
            </>
          }
          composer={{
            attach: COMPANION_ATTACH,
            attachmentOnlyText: copy.attach.only,
            voice: CHAT_VOICE,
            above,
            labels: { attachNotes: { wrongType: () => ATTACHMENT_UNSUPPORTED_COPY } },
          }}
          thread={{
            speaker,
            share: false,
            labels: { working: copy.companion.working(name) },
          }}
        />
      </div>
      <TalkDetailsSheet
        open={details && !row?.mine}
        onClose={() => setDetails(false)}
        title={name}
        face={<Face name={name} avatarUrl={row?.avatarUrl} size={96} />}
        lines={[row?.description, COMPANION_COPY.disclosure(name)]}
      >
        <div className="flex flex-col">
          <DetailRow href={ROUTES.AI_ASSISTANTS.VIEW(id)}>{copy.companion.profile}</DetailRow>
          <DetailRow href={`${ROUTES.AI_ASSISTANTS.VIEW(id)}/memory`}>
            {copy.companion.memory(name)}
          </DetailRow>
          <DetailRow href={`${ROUTES.AI_ASSISTANTS.VIEW(id)}/library`}>
            {COMPANION_COPY.library.row}
          </DetailRow>
          <ModelRow assistantId={id} />
          <DetailRow onClick={() => openThread(null)}>
            {COMPANION_COPY.room.newConversation}
          </DetailRow>
          {threads.length > 0 && (
            <p className="mb-0 mt-3 px-4 text-xs uppercase tracking-wide text-fg-tertiary">
              {COMPANION_COPY.room.pastConversations}
            </p>
          )}
          {threads.map(t => (
            <DetailRow key={t.id} onClick={() => openThread(t.id)}>
              <span className={t.id === open ? 'text-fg-primary' : 'text-fg-secondary'}>
                {whenLabel(t.last_message_at)}
                {t.title ? ` · ${t.title}` : ''}
              </span>
            </DetailRow>
          ))}
        </div>
      </TalkDetailsSheet>
    </>
  );
}

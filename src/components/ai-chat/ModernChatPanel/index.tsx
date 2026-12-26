'use client';

/**
 * THE CAT CHAT — chatkit's ChatApp with the Cat's transport and words.
 *
 * ChatApp is the whole app around a conversation, the same in every fleet
 * product: the header (Chats · title · New chat · "…" with Temporary chat,
 * Rename, Delete), the chat list (a drawer on a phone, a rail from 64rem)
 * with search and Today / Yesterday / Earlier, reopening the open chat after
 * a reload, the composer with Camera · Photos · Files and the microphone,
 * queueing a message typed while an answer runs, Stop and Retry.
 *
 * What is the Cat's own, and stays here:
 *   - the transport (useCatTransport): its routes, models, page context
 *   - the store (catConversationStore): its signed-in server rows
 *   - "Your things" as rows of chatkit's attach sheet (`attachExtras`), shown
 *     on the sent message (`chipsFor`), and the model picker
 *   - what it did, under each answer (CatAnswerFooter); "what next" only under
 *     the latest (`isLatest`)
 *   - actions waiting for a confirmation and memories it just noted, over
 *     the composer: they belong to the person, not to one chat, so they show
 *     on a new chat too (`thread.after` draws only inside a thread)
 *   - its greeting and opener over the starters
 *
 * Words from outside the composer (`?q=` and the Loki sheet's `askCat`) go
 * through ChatApp's own handle and deep link, the same path as typing.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import Link from '@/components/ui/Link';
import {
  ChatApp,
  type ChatAppHandle,
  type ChatListState,
  type RenderLink,
} from '@bitbaum/chatkit/react';
import '@bitbaum/chatkit/styles.css';
import { CAT_SEND_EVENT, type CatSendDetail } from '@/lib/chat/cat-send-event';
import { usePendingCatAsk } from './hooks/usePendingCatAsk';
import { postChatFeedback } from '@/lib/chat/feedback';
import { catConversationStore } from '@/lib/chat/cat-conversation-store';
import { refChip, type CatMessage } from '@/lib/chat/cat-messages';
import { CAT_AGENT, CAT_HUB_COPY } from '@/config/cat-hub';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import type { CatPageDescriptor } from '@/config/cat-page-context';
import type { CatReference } from '@/config/cat-prompts';
import { CHAT_VOICE } from '@/hooks/useDictation';
import { useListenSpeaker } from '@/hooks/useListenSpeaker';
import { useDisplayDate } from '@/hooks/useDisplayDate';
import { cn } from '@/lib/utils';
import { useSuggestions, usePendingActionsManager, useMemoryNotes } from './hooks';
import { useCatTransport } from './hooks/useCatTransport';
import { PhotoChoices } from './components/PhotoChoices';
import { CatAnswerFooter } from './components/CatAnswerFooter';
import { ComposerAttachments } from './components/ComposerAttachments';
import { EmptyState, catStarters } from './components/EmptyState';
import { YourThingsSheet, yourThingsRows } from './components/YourThings';
import { MemoryNoteCard } from './components/MemoryNoteCard';
import { ModelSelector } from './components/ModelSelector';
import { PendingActionsCard } from '../PendingActionsCard';
import { ATTACHMENT_UNSUPPORTED_COPY, CAT_ATTACH_LIMITS } from './attachments';
import { readCatFile } from './pdfAttachments';
import type { CatAction } from './types';

/** Which chat was open, so a reload reopens it (device storage: an id, nothing else). */
export const CAT_OPEN_CHAT_KEY = 'oc-cat:open-chat';

/** An in-app route navigates in place; everything else opens beside it. */
const renderAnswerLink: RenderLink = ({ href, internal, className, children }) =>
  internal ? (
    <Link href={href} className={className}>
      {children}
    </Link>
  ) : (
    <a href={href} className={className} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );

interface ModernChatPanelProps {
  /** The query parameter whose words are sent as a new chat's first message
   *  and taken off the address (the hub's `?q=`; never on the launcher). */
  deepLinkParam?: string;
  /** A first-time visitor: the welcome greeting instead of the time of day. */
  isNewUser?: boolean;
  /** The page behind the Cat, when it runs over one (GlobalCatLauncher). */
  pageContext?: CatPageDescriptor | null;
  /** The open chat, when the owner keeps it; `null` = a new chat. */
  conversationId?: string | null;
  onConversationChange?: (id: string | null) => void;
  /** Device key that reopens the open chat after a reload; `null` = never. */
  rememberKey?: string | null;
  /** When the chat list stays beside the chat instead of in a drawer. */
  railQuery?: string;
  /** The page's controls in the header. */
  headerStart?: ReactNode;
  headerEnd?: ReactNode;
  /** One quiet line under the composer. */
  footnote?: ReactNode;
  /** In the chat drawer under the conversations: the app's other places. */
  historySlot?: ReactNode;
  /** After every turn, answered or not (the page's quota meter). */
  onTurnSettled?: () => void;
  /** The page draws the chat list in its own sidebar (the talk home's one
   *  lane): no rail and no drawer here. Read it from `onListChange`. */
  hostList?: boolean;
  onListChange?: (list: ChatListState) => void;
  /** The chat's handle, for a page that opens and starts chats itself. */
  handleRef?: { current: ChatAppHandle | null };
  className?: string;
}

export function ModernChatPanel({
  deepLinkParam,
  isNewUser,
  pageContext,
  conversationId,
  onConversationChange,
  rememberKey = CAT_OPEN_CHAT_KEY,
  railQuery,
  headerStart,
  headerEnd,
  footnote,
  historySlot,
  onTurnSettled,
  hostList,
  onListChange,
  handleRef,
  className,
}: ModernChatPanelProps) {
  const router = useRouter();
  // chatkit writes the chat list's dates ("Thu", "20 Nov") in this locale; with none
  // it used the browser's, which printed German dates in an English interface.
  const { locale: dateLocale } = useDisplayDate();

  // The model picked in the composer, remembered across reloads (incl. custom ids).
  const [model, setModel] = useState('auto');
  useEffect(() => {
    try {
      const saved = localStorage.getItem('cat:model');
      if (saved) {
        setModel(saved);
      }
    } catch {
      // Storage unavailable — the in-memory default stands.
    }
  }, []);
  const pickModel = useCallback((m: string) => {
    setModel(m);
    try {
      localStorage.setItem('cat:model', m);
    } catch {
      // ignore persistence failures
    }
  }, []);

  // The person's own things for the next message, taken by the send.
  const [references, setReferences] = useState<CatReference[]>([]);
  const referencesRef = useRef(references);
  referencesRef.current = references;
  const [thingsOpen, setThingsOpen] = useState(false);
  const takeReferences = useCallback(() => {
    const taken = referencesRef.current;
    if (taken.length) {
      setReferences([]);
    }
    return taken;
  }, []);

  const { memoryNotes, checkAfterSend, undoNote, dismissNote } = useMemoryNotes();
  const { today, opener, chips, attachable, dismissOpener, isLoadingSuggestions } =
    useSuggestions();

  // Pending actions the person answered since their turn ended: the chip
  // under that turn settles, and what the handler said (with its one link)
  // stays over the composer until dismissed.
  const [answered, setAnswered] = useState<Record<string, 'completed' | 'declined'>>({});
  const [outcomes, setOutcomes] = useState<{ id: string; text: string; url?: string }[]>([]);
  const { pendingActions, handleConfirmAction, handleRejectAction, refreshPendingActions } =
    usePendingActionsManager({
      onActionConfirmed: (action, outcome) => {
        setAnswered(a => ({ ...a, [action.id]: 'completed' }));
        setOutcomes(o => [
          ...o,
          {
            id: action.id,
            text: outcome.message ?? `Done: ${action.description}`,
            url: outcome.url,
          },
        ]);
      },
      onActionRejected: id => setAnswered(a => ({ ...a, [id]: 'declined' })),
    });

  const settledRef = useRef(onTurnSettled);
  settledRef.current = onTurnSettled;
  // Who answered the last reply — the composer names that, not the setting.
  const [answeredOn, setAnsweredOn] = useState<{ provider?: string; model?: string } | null>(null);
  const { transport, endTemporary } = useCatTransport({
    model,
    onAnswered: setAnsweredOn,
    pageContext,
    takeReferences,
    onSettled: () => {
      // New memories land a few seconds after the reply (detached
      // extraction): poll so they surface as an undoable card, never silently.
      checkAfterSend();
      settledRef.current?.();
    },
    onPendingConfirmation: () => void refreshPendingActions(),
  });

  const store = useMemo(() => catConversationStore(), []);

  // Words sent from outside the composer — the Loki sheet
  // (lib/chat/cat-send-event) — go through ChatApp's own send, so they take
  // exactly the path typing does (new chat, queue, Stop).
  const chatRef = useRef<ChatAppHandle>(null);
  // Listen reads in the server voice, the browser's own as the fallback.
  const listenSpeaker = useListenSpeaker();
  const setChatRef = useCallback(
    (h: ChatAppHandle | null) => {
      chatRef.current = h;
      if (handleRef) {
        handleRef.current = h;
      }
    },
    [handleRef]
  );
  useEffect(() => {
    const onSend = (e: Event) => {
      const detail = (e as CustomEvent<CatSendDetail>).detail;
      const text = detail?.text;
      if (typeof text !== 'string' || !text.trim()) {
        return;
      }
      if (!detail.send) {
        // A template for the person to finish: into the box, not sent.
        chatRef.current?.fill(text);
        return;
      }
      // Its staged things go with it, so they show on it as they would typed.
      void chatRef.current?.send(text, [], { chips: referencesRef.current.map(refChip) });
    };
    window.addEventListener(CAT_SEND_EVENT, onSend);
    return () => window.removeEventListener(CAT_SEND_EVENT, onSend);
  }, []);
  usePendingCatAsk(() => (chatRef.current ? t => void chatRef.current?.send(t, []) : null));

  const attachExtras = useMemo(() => yourThingsRows({ openThings: () => setThingsOpen(true) }), []);

  const onAction = useCallback(
    (action: CatAction) => {
      const prefill = (values: Record<string, unknown>) => {
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(values)) {
          if (value !== null && value !== undefined && value !== '') {
            params.set(key, String(value));
          }
        }
        return params.toString();
      };
      if (action.type === 'create_entity') {
        const meta = ENTITY_REGISTRY[action.entityType];
        if (meta?.createPath) {
          router.push(`${meta.createPath}?${prefill(action.prefill)}`);
        }
      } else if (action.type === 'update_entity' || action.type === 'publish_entity') {
        // Entities are edited on their create page in edit mode (?edit=<id>).
        const meta = ENTITY_REGISTRY[action.entityType];
        if (meta?.createPath) {
          router.push(`${meta.createPath}?edit=${action.entityId}`);
        }
      } else if (action.type === 'suggest_wallet') {
        router.push(`${ENTITY_REGISTRY.wallet.basePath}?${prefill(action.prefill)}`);
      }
    },
    [router]
  );

  const above =
    pendingActions.length > 0 || outcomes.length > 0 || memoryNotes.length > 0 ? (
      <div className="oc-chat-above">
        {pendingActions.map(action => (
          <PendingActionsCard
            key={action.id}
            action={action}
            onConfirm={handleConfirmAction}
            onReject={handleRejectAction}
          />
        ))}
        {outcomes.map(o => (
          <p key={o.id} className="oc-chat-outcome" role="status">
            <span className="min-w-0 flex-1">
              {o.text}
              {o.url && (
                <>
                  {' '}
                  <Link href={o.url} className="underline underline-offset-2">
                    Open
                  </Link>
                </>
              )}
            </span>
            <button
              type="button"
              className="ck-icon-btn"
              aria-label="Dismiss"
              onClick={() => setOutcomes(list => list.filter(x => x.id !== o.id))}
            >
              ×
            </button>
          </p>
        ))}
        <MemoryNoteCard notes={memoryNotes} onUndo={undoNote} onDismiss={dismissNote} />
      </div>
    ) : undefined;

  return (
    <div className={cn('oc-chat-app', className)} data-fc-place="hidden">
      <ChatApp
        ref={setChatRef}
        name={CAT_AGENT.name}
        transport={transport}
        store={store}
        fill="parent"
        rememberKey={rememberKey}
        conversationId={conversationId}
        onConversationChange={onConversationChange}
        onTemporaryEnd={endTemporary}
        deepLinkParam={deepLinkParam}
        // The door, the palette and "ask about this" links send what they
        // carry: the person already said it once, where they came from.
        deepLinkAutoSend={!!deepLinkParam}
        chipsFor={() => referencesRef.current.map(refChip)}
        locale={dateLocale}
        railQuery={railQuery}
        hostList={hostList}
        onListChange={onListChange}
        placeholder={CAT_HUB_COPY.composerPlaceholder}
        starters={catStarters(opener, chips, pageContext?.starters)}
        startersTitle={
          <EmptyState
            today={today}
            opener={opener}
            chips={chips}
            isLoadingSuggestions={isLoadingSuggestions}
            onDismissOpener={dismissOpener}
            isNewUser={isNewUser}
          />
        }
        // Talk to the Cat: the header's Talk button, from the chat package, so
        // the Cat and every bot are spoken to the same way. A spoken turn is a
        // turn of this chat; the answer is read in the voice Listen uses.
        talk={{ speaker: listenSpeaker }}
        headerStart={headerStart}
        headerEnd={headerEnd}
        footnote={footnote}
        historySlot={historySlot}
        composer={{
          attach: { ...CAT_ATTACH_LIMITS, readFile: readCatFile },
          attachExtras,
          attachmentOnlyText: CAT_HUB_COPY.attachmentOnly,
          heldAttachments: references.length,
          voice: CHAT_VOICE,
          above,
          header:
            references.length > 0 ? (
              <ComposerAttachments
                references={references}
                onRemove={ref => setReferences(list => list.filter(r => r !== ref))}
              />
            ) : undefined,
          tools: (
            <ModelSelector
              selectedModel={model}
              onSelect={pickModel}
              answeredOn={answeredOn}
              openUp
              subtle
            />
          ),
          labels: {
            voice: 'Dictate your message',
            attachNotes: { wrongType: () => ATTACHMENT_UNSUPPORTED_COPY },
          },
        }}
        thread={{
          renderLink: renderAnswerLink,
          share: { title: CAT_AGENT.name },
          speaker: listenSpeaker,
          labels: { working: CAT_HUB_COPY.thinking },
          onFeedback: ({ conversationId: id, ...feedback }) => {
            if (id) {
              void postChatFeedback(id, feedback);
            }
          },
          renderFooter: (m, { isLatest }) =>
            m.role === 'assistant' ? (
              <>
                <CatAnswerFooter
                  message={m as CatMessage}
                  isLatest={isLatest}
                  onAction={onAction}
                  answered={answered}
                />
                {isLatest && (m as CatMessage).photoOptions && (
                  <PhotoChoices
                    key={m.id}
                    choices={(m as CatMessage).photoOptions!}
                    send={async text => chatRef.current?.send(text, []) ?? false}
                    focus={() => chatRef.current?.focus()}
                  />
                )}
              </>
            ) : null,
        }}
      />
      <YourThingsSheet
        open={thingsOpen}
        onClose={() => setThingsOpen(false)}
        attachable={attachable}
        onReference={ref =>
          setReferences(list =>
            list.some(r => r.id === ref.id && r.type === ref.type) ? list : [...list, ref]
          )
        }
      />
    </div>
  );
}

export default ModernChatPanel;

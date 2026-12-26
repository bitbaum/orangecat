'use client';

/**
 * A group chat as the screen: chatkit's ChatScreen with a frosted header
 * (back on a phone · the faces and the name · details), the thread, and the
 * composer with the microphone.
 *
 * The Cat, a person's own bots and the fleet's bots sit on chatkit's whole
 * `ChatApp` instead. A group chat cannot yet: there one message is answered
 * by several members in turn, each in its own name, and `ChatApp` takes one
 * answer for one message. Until it takes several, this is built from the
 * same parts of the package by hand.
 */

import { useRef, type ReactNode } from 'react';
import { AudioLines, ChevronLeft, MoreHorizontal } from 'lucide-react';
import type { Attachment, AttachOptions } from '@bitbaum/chatkit';
import {
  ChatScreen,
  ChatThread,
  Composer,
  type ChatMessageData,
  type ComposerHandle,
  type LiveTurn,
  type Starter,
} from '@bitbaum/chatkit/react';
import '@bitbaum/chatkit/styles.css';
import { ChatStarters } from '@bitbaum/chatkit/react';
import { COMPANION_COPY } from '@/config/companions';
import { CHAT_VOICE } from '@/hooks/useDictation';
import { useListenSpeaker } from '@/hooks/useListenSpeaker';
import { ATTACHMENT_UNSUPPORTED_COPY } from '@/components/ai-chat/ModernChatPanel/attachments';
import { COMPANION_ATTACH } from './attachments';
import { SuggestionChips, type SuggestionChip } from './SuggestionChips';

export function ChatFrame({
  title,
  face,
  onBack,
  onDetails,
  onTalk,
  placeholder,
  messages,
  live,
  sending,
  onSend,
  onStop,
  onRetry,
  starters,
  startersTitle,
  showSpeakers,
  aboveComposer,
  chips,
  footnote,
  loading,
  attach = COMPANION_ATTACH,
}: {
  title: string;
  face: ReactNode;
  onBack: () => void;
  onDetails: () => void;
  /** Opens a spoken conversation (chatkit's VoiceMode); the button is there only when given. */
  onTalk?: () => void;
  placeholder: string;
  messages: ChatMessageData[];
  live: LiveTurn | null;
  sending: boolean;
  onSend: (text: string, attachments: Attachment[]) => boolean | Promise<boolean>;
  onStop?: () => void;
  /** The paperclip: the Cat's limits and PDF reader unless a chat says otherwise. */
  attach?: AttachOptions;
  onRetry?: () => void;
  starters?: readonly Starter[];
  startersTitle?: ReactNode;
  showSpeakers?: boolean;
  aboveComposer?: ReactNode;
  /** One-tap starts of a sentence, above the box; the row is there only when given. */
  chips?: readonly SuggestionChip[];
  footnote?: ReactNode;
  loading?: boolean;
}) {
  const copy = COMPANION_COPY.talk;
  const composer = useRef<ComposerHandle>(null);
  const speaker = useListenSpeaker();
  return (
    <ChatScreen
      fill="parent"
      header={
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
            className="ck-glass flex items-center gap-2 pl-1 pr-3"
            onClick={onDetails}
            aria-label={`${title} · ${copy.details}`}
          >
            {face}
            <span className="max-w-[40vw] truncate text-base font-medium">{title}</span>
          </button>
          <span style={{ flex: 1 }} />
          {onTalk && (
            <button type="button" className="ck-glass" aria-label={copy.talk} onClick={onTalk}>
              <AudioLines className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
          <button type="button" className="ck-glass" aria-label={copy.details} onClick={onDetails}>
            <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
          </button>
        </>
      }
      composer={
        <>
          {aboveComposer}
          <Composer
            onSend={onSend}
            placeholder={placeholder}
            sending={sending}
            onStop={onStop}
            voice={CHAT_VOICE}
            attach={attach}
            handleRef={composer}
            above={
              chips && chips.length > 0 ? (
                <SuggestionChips
                  chips={chips}
                  onPick={draft => {
                    composer.current?.setText(draft);
                    composer.current?.focus();
                  }}
                />
              ) : undefined
            }
            attachmentOnlyText={copy.attach.only}
            labels={{ attachNotes: { wrongType: () => ATTACHMENT_UNSUPPORTED_COPY } }}
          />
        </>
      }
      footnote={footnote}
    >
      <ChatThread
        messages={messages}
        live={live}
        loading={loading}
        onStop={onStop}
        onRetry={onRetry}
        onReply={text => void onSend(text, [])}
        showSpeakers={showSpeakers}
        speaker={speaker}
        share={false}
        empty={
          // chatkit renders the empty slot outside its padded scroller, so it
          // takes the screen's published insets here or sits under the header.
          <div
            className="flex flex-col gap-3 px-4"
            style={{ paddingBlock: 'var(--ck-top-inset, 4rem) var(--ck-bottom-inset, 6rem)' }}
          >
            {startersTitle}
            {starters && starters.length > 0 && (
              <ChatStarters starters={starters} onPick={text => void onSend(text, [])} />
            )}
          </div>
        }
      />
    </ChatScreen>
  );
}

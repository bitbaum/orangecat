'use client';

import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChatInput } from '@/components/ai-chat/ModernChatPanel/components/ChatInput';
import { DoorExamples } from '@/components/dashboard/DoorExamples';
import { CAT_DOOR, catHrefWithSentence } from '@/config/cat-door';
import { ROUTES } from '@/config/routes';
import { CHAT_VOICE } from '@/hooks/useDictation';
import { askCat } from '@/lib/chat/cat-send-event';
import { cn } from '@/lib/utils';

interface TheDoorProps {
  /** A short row of example sentences the visitor can tap. */
  examples?: readonly string[];
  /** The question, and the field's hint, where the door asks for one thing. */
  prompt?: string;
  placeholder?: string;
  /** Turns the typed words into what the Cat is asked. */
  sentenceFor?: (words: string) => string;
  /** The person is on the way to the Cat: a sheet holding the door closes. */
  onSent?: () => void;
  className?: string;
}

/**
 * The door — "What do you want to do?", one sentence in, the Cat out.
 *
 * The one entry of its kind, signed in or not: the dashboard, My things and
 * the public map all render this. The public map used to hand-roll a text
 * input with no microphone while the signed-in one had chatkit's Composer
 * (via ChatInput): two components for one thing, and the one a newcomer met
 * could not be spoken to.
 *
 * Sending pushes `/dashboard/cat?q=…`. A signed-out visitor is carried
 * through sign-up by the middleware and arrives at the Cat with the sentence
 * intact. The microphone is the same for everyone: the server transcriber
 * takes a visitor's take too, on a per-IP budget (api/cat/transcribe).
 */
export function TheDoor({
  examples,
  prompt = CAT_DOOR.prompt,
  placeholder = CAT_DOOR.placeholder,
  sentenceFor = words => words,
  onSent,
  className,
}: TheDoorProps = {}) {
  const router = useRouter();
  const headingId = useId();
  const [value, setValue] = useState('');
  const text = value.trim();
  const tooLong = text.length > CAT_DOOR.maxLength;
  const blockedReason = tooLong
    ? `Use ${CAT_DOOR.maxLength} characters or fewer to start a conversation.`
    : text.length < CAT_DOOR.minLength
      ? `Enter at least ${CAT_DOOR.minLength} characters.`
      : null;

  return (
    <section aria-labelledby={headingId} className={cn('space-y-2', className)}>
      <h2 id={headingId} className="font-heading text-lg text-fg-primary">
        {prompt}
      </h2>
      <ChatInput
        value={value}
        onChange={setValue}
        onSend={() => {
          if (!blockedReason) {
            const sentence = sentenceFor(text);
            // The Cat's page reads the address only when it opens. For somebody
            // already on it (the header's plus is there too) the words were lost.
            if (window.location.pathname === ROUTES.DASHBOARD.CAT) {
              askCat(sentence);
            } else {
              router.push(catHrefWithSentence(sentence));
            }
            onSent?.();
          }
          // Keep the words until navigation succeeds and this entry unmounts.
          return false;
        }}
        isLoading={false}
        placement="inline"
        autoFocus={false}
        placeholder={placeholder}
        ariaLabel={prompt}
        sendLabel={CAT_DOOR.submit}
        sendBlockedReason={blockedReason}
        voice={CHAT_VOICE}
      />
      <DoorExamples examples={examples} />
      {tooLong && (
        <p role="alert" className="text-sm text-status-negative">
          {blockedReason}
        </p>
      )}
    </section>
  );
}

export default TheDoor;

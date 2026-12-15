'use client';

import { useRef, useState } from 'react';
import { ChatStarters, ChatThread, Composer, type ChatMessageData } from '@bitbaum/chatkit/react';
import '@bitbaum/chatkit/styles.css';
import Button from '@/components/ui/Button';
import { CHAT_VOICE } from '@/hooks/useDictation';
import { ARTICLE_COPY } from '@/config/articles';
import { askAboutArticle } from '@/services/articles/ai-client';

/** A turn of the talk; an answer that amounts to one edit carries it as an instruction. */
export type AskMessage = ChatMessageData & { change?: string };

let turn = 0;
const nextId = () => `ask-${Date.now()}-${turn++}`;

/**
 * Talking with your own article while reading it: ask what is weak, what is
 * missing, whether a part is clear. Cat has the whole article and knows which
 * part is on screen. It changes nothing; an answer that recommends one edit
 * offers it as a press, which hands the instruction to the change flow.
 * The thread and the box (with its microphone) are chatkit's.
 */
export default function ArticleAsk({
  article,
  focus,
  messages,
  onMessages,
  onMakeChange,
}: {
  article: { title: string; body: string };
  /** The part of the article on screen, so "this" means something. */
  focus?: string;
  /** Held by the caller, so the talk is still there when the panel reopens. */
  messages: AskMessage[];
  onMessages: (next: AskMessage[]) => void;
  onMakeChange: (instruction: string) => void;
}) {
  const copy = ARTICLE_COPY.ask;
  const [sending, setSending] = useState(false);
  const request = useRef<AbortController | null>(null);

  async function answer(history: AskMessage[]) {
    const controller = new AbortController();
    request.current = controller;
    setSending(true);
    onMessages(history);
    try {
      const reply = await askAboutArticle(
        {
          title: article.title,
          text: article.body,
          focus,
          messages: history.map(m => ({ role: m.role, content: m.content })),
        },
        controller.signal
      );
      onMessages([
        ...history,
        { id: nextId(), role: 'assistant', content: reply.answer, change: reply.change },
      ]);
    } catch (cause) {
      if (controller.signal.aborted) {
        return;
      }
      onMessages([
        ...history,
        {
          id: nextId(),
          role: 'assistant',
          content: '',
          failed: true,
          failure: { message: cause instanceof Error ? cause.message : copy.failed },
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  function send(text: string): boolean {
    const said = text.trim();
    if (!said || sending) {
      return false;
    }
    void answer([
      ...messages.filter(m => !m.failed),
      { id: nextId(), role: 'user', content: said },
    ]);
    return true;
  }

  return (
    <div className="space-y-3">
      <ChatThread
        messages={messages}
        live={sending ? { status: copy.thinking } : null}
        share={false}
        onStop={() => {
          request.current?.abort();
          setSending(false);
        }}
        onRetry={() => void answer(messages.filter(m => !m.failed))}
        empty={<ChatStarters starters={copy.starters} onPick={send} title={copy.intro} />}
        renderFooter={message =>
          (message as AskMessage).change ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onMakeChange((message as AskMessage).change!)}
            >
              {copy.makeChange}
            </Button>
          ) : null
        }
      />
      <Composer
        onSend={send}
        placeholder={copy.placeholder}
        ariaLabel={copy.heading}
        sending={sending}
        attach={false}
        voice={CHAT_VOICE}
        density="compact"
      />
    </div>
  );
}

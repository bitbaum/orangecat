/**
 * A chat with one of the fleet's bots, for chatkit's `ChatApp`: where its
 * chats are kept and how a turn is sent.
 *
 * The product on the far side keeps nothing (Diplodoctor's /api/ask stores no
 * question and no answer), and neither does OrangeCat: the chats live in this
 * browser, so what a person asks a health or legal bot stays on their own
 * device. Each turn carries the lines before it, because nobody else has them.
 */

import {
  deriveTitle,
  localConversationStore,
  type ConversationStore,
  type StoredMessage,
} from '@bitbaum/chatkit';
import { ChatTurnError, type ChatTransport } from '@bitbaum/chatkit/react';
import { API_ROUTES } from '@/config/api-routes';
import { COMPANION_COPY } from '@/config/companions';
import { outgoing, shownTurn } from './attachments';

type KeyValue = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Where a fleet bot's chats are kept on the device. */
export const fleetChatsKey = (slug: string) => `oc-fleet-chats:${slug}`;
/** The one thread a fleet bot had before it could hold several chats. */
export const oldFleetThreadKey = (slug: string) => `oc-fleet-talk:${slug}:v1`;
/** The lines sent along; the contract takes at most twenty. */
export const FLEET_CONTEXT = 20;

function deviceStorage(): KeyValue | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // Storage blocked: the chats live for the page.
  }
}

function oldThread(storage: KeyValue, slug: string): StoredMessage[] {
  try {
    const list = JSON.parse(storage.getItem(oldFleetThreadKey(slug)) ?? '[]') as unknown;
    if (!Array.isArray(list)) {
      return [];
    }
    return (list as Array<Partial<StoredMessage> & { failed?: boolean }>)
      .filter(
        m =>
          !m.failed &&
          typeof m.content === 'string' &&
          m.content &&
          (m.role === 'user' || m.role === 'assistant')
      )
      .map((m, i) => ({
        id: typeof m.id === 'string' ? m.id : `old-${i}`,
        role: m.role as 'user' | 'assistant',
        ...shownTurn(m.role as 'user' | 'assistant', m.content as string),
      }));
  } catch {
    return [];
  }
}

/**
 * A fleet bot's chats, on the device. What somebody wrote while the bot had
 * a single thread becomes their first chat, once: it is copied, and only
 * then is the old thread taken away.
 */
export function fleetConversationStore(
  slug: string,
  storage: KeyValue | null = deviceStorage()
): ConversationStore {
  const store = localConversationStore({ key: fleetChatsKey(slug), storage });
  let moved: Promise<void> | null = null;
  const moveOldThread = () =>
    (moved ??= (async () => {
      if (!storage) {
        return;
      }
      const lines = oldThread(storage, slug);
      if (lines.length) {
        const asked = lines.find(m => m.role === 'user')?.content ?? '';
        const row = await store.create({ title: deriveTitle(asked) ?? undefined });
        for (const line of lines) {
          await store.append(row.id, line);
        }
      }
      storage.removeItem(oldFleetThreadKey(slug));
    })().catch(() => undefined));
  return {
    list: () => moveOldThread().then(() => store.list()),
    get: id => moveOldThread().then(() => store.get(id)),
    create: init => store.create(init),
    append: (id, message) => store.append(id, message),
    rename: (id, title) => store.rename(id, title),
    remove: id => store.remove(id),
  };
}

/** The last thing said in the newest chat, for the bot's row in the list. */
export async function lastFleetLine(store: ConversationStore): Promise<string | null> {
  const [newest] = await store.list();
  const chat = newest ? await store.get(newest.id) : null;
  return chat?.messages.at(-1)?.content ?? null;
}

interface AskAnswer {
  data?: { text: string; replies?: string[] };
  error?: { message?: string; details?: { message?: string } };
}

/**
 * One turn to a fleet bot: this message and the lines before it.
 *
 * A file's text travels inside the message. The device keeps the words and
 * the file's name, not its text, so a file is sent along with later questions
 * for as long as the page stays open, and not after a reload.
 */
export function fleetTransport(
  slug: string,
  hooks: { onAnswered?: (text: string) => void } = {},
  fetcher: typeof fetch = (...args) => fetch(...args)
): ChatTransport {
  const sentAs = new Map<string, string>();
  return async turn => {
    const { content } = outgoing(turn.text, turn.attachments);
    if (content !== turn.text) {
      sentAs.set(turn.text, content);
    }
    const before = turn.history
      .filter(m => m.content)
      .map(m => ({
        role: m.role,
        content: m.role === 'user' ? (sentAs.get(m.content) ?? m.content) : m.content,
      }));
    const res = await fetcher(API_ROUTES.AI_ASSISTANTS.FLEET_ASK(slug), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: turn.signal,
      body: JSON.stringify({
        messages: [...before, { role: 'user' as const, content }].slice(-FLEET_CONTEXT),
      }),
    });
    const json = (await res.json().catch(() => ({}))) as AskAnswer;
    if (!res.ok || !json.data) {
      throw new ChatTurnError(
        json.error?.details?.message || json.error?.message || COMPANION_COPY.room.sendFailed,
        { kind: 'failed' }
      );
    }
    hooks.onAnswered?.(json.data.text);
    return { content: json.data.text, replies: json.data.replies ?? [] };
  };
}

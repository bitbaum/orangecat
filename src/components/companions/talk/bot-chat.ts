/**
 * A bot's chat on the shared chat frame (chatkit's ChatApp), the same frame
 * the Cat's chat sits on: where its conversations live, and how one turn is
 * sent.
 *
 * Until 2026-12-26 a bot's chat had a frame of its own, built by hand from
 * the same parts. Whatever the shared frame learned (the list of chats, Stop,
 * Retry, a queued message, the Talk button) the Cat got and the bots did
 * not. With a store and a transport of their own the bots sit on that frame,
 * and the two chats cannot differ in what they can do.
 *
 * The server stores every turn itself (it runs the bot's hands and writes
 * what they did), so `append` writes nothing: the same contract as the Cat's
 * store (lib/chat/cat-conversation-store.ts).
 */

import type { Attachment, ConversationStore, StoredMessage } from '@bitbaum/chatkit';
import { ChatTurnError, type ChatTransport } from '@bitbaum/chatkit/react';
import { API_ROUTES } from '@/config/api-routes';
import { COMPANION_COPY } from '@/config/companions';
import { ROUTES } from '@/config/routes';
import type { PendingAction } from '@/components/ai-chat/usePendingActions';
import { outgoing, shownUserTurn } from './attachments';
import { visibleReply } from '@/services/companions/memory-lines';

interface Envelope<T> {
  success?: boolean;
  data?: T;
  error?: { code?: string; message?: string; details?: unknown };
}

interface ThreadRow {
  id: string;
  title: string | null;
  last_message_at: string | null;
  created_at: string;
}

interface StoredTurn {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  created_at: string;
}

/** A stored line as the thread shows it; a line for the model alone is left out. */
export function shownBotTurns(rows: readonly StoredTurn[]): StoredMessage[] {
  return rows
    .filter(m => m.role !== 'system')
    .map(m =>
      m.role === 'assistant'
        ? { id: m.id, role: 'assistant' as const, content: visibleReply(m.content) }
        : ({ id: m.id, role: 'user' as const, ...shownUserTurn(m.content) } as StoredMessage)
    );
}

async function read<T>(res: Response): Promise<T> {
  if (!res.ok) {
    throw new Error(`Bot conversations: ${res.status}`);
  }
  return ((await res.json()) as Envelope<T>).data as T;
}

export interface BotChatHooks {
  /** What the bot asked in this conversation and nobody answered yet, or null. */
  onWaiting?: (conversationId: string, action: PendingAction | null) => void;
  /** A turn was answered: the list outside shows a new last line. */
  onAnswered?: () => void;
  /** The model picked for this bot on this device, if any. */
  model?: () => string | null;
  /** Money as the person reads it (for the "you need … and have …" line). */
  amount?: (btc: number) => string;
}

export function botConversationStore(
  assistantId: string,
  hooks: BotChatHooks = {},
  fetcher: typeof fetch = fetch
): ConversationStore {
  const one = (id: string) => API_ROUTES.AI_ASSISTANTS.CONVERSATION(assistantId, id);
  const json = { 'Content-Type': 'application/json' };
  return {
    async list() {
      const rows = await read<ThreadRow[]>(
        await fetcher(API_ROUTES.AI_ASSISTANTS.CONVERSATIONS(assistantId))
      );
      return (rows ?? []).map(t => ({
        id: t.id,
        title: t.title ?? '',
        updatedAt: t.last_message_at ?? t.created_at,
      }));
    },

    async get(id) {
      const res = await fetcher(one(id));
      if (res.status === 404) {
        return null;
      }
      const detail = await read<{
        title?: string | null;
        messages?: StoredTurn[];
        waiting?: PendingAction | null;
      }>(res);
      const rows = detail?.messages ?? [];
      // Asked here and not answered: asked again when the chat is opened.
      hooks.onWaiting?.(id, detail?.waiting ?? null);
      return {
        id,
        title: detail?.title ?? '',
        updatedAt: rows[rows.length - 1]?.created_at ?? new Date().toISOString(),
        messages: shownBotTurns(rows),
      };
    },

    async create(init) {
      const row = await read<ThreadRow>(
        await fetcher(API_ROUTES.AI_ASSISTANTS.CONVERSATIONS(assistantId), {
          method: 'POST',
          headers: json,
          body: '{}',
        })
      );
      const title = init?.title ?? '';
      if (title) {
        // Named by what was asked first, as the Cat's chats are. A chat that
        // could not be named is still a chat.
        await fetcher(one(row.id), {
          method: 'PUT',
          headers: json,
          body: JSON.stringify({ title }),
        }).catch(() => undefined);
      }
      return { id: row.id, title, updatedAt: row.created_at ?? new Date().toISOString() };
    },

    // A typed turn is stored by the message route itself. A line said in a
    // live call is stored by nothing else: it is handed over here.
    async append(id, message) {
      if (!message.spoken) {
        return;
      }
      const res = await fetcher(API_ROUTES.AI_ASSISTANTS.SPOKEN(assistantId, id), {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ role: message.role, content: message.content }),
      });
      if (!res.ok) {
        throw new Error(`Spoken line: ${res.status}`);
      }
    },

    async rename(id, title) {
      await read(
        await fetcher(one(id), { method: 'PUT', headers: json, body: JSON.stringify({ title }) })
      );
    },

    async remove(id) {
      const res = await fetcher(one(id), { method: 'DELETE' });
      // Already gone is what was asked for.
      if (res.status !== 404) {
        await read(res);
      }
    },
  };
}

interface SentTurn {
  userMessage: StoredTurn;
  assistantMessage: StoredTurn;
  pendingAction?: PendingAction;
  /** Hands the bot ran on its own this turn; their lines are in the thread. */
  steps?: number;
}

const ownKey = { label: COMPANION_COPY.room.liftLimit, href: ROUTES.SETTINGS_AI };

/**
 * Why a turn got no answer, in the person's words and with the way on. The
 * server says what happened ("the day's free messages are spent", "nobody
 * could answer right now"); "Try again" alone was not true and led nowhere
 * (seen live 2026-10-31 and 2026-11-12).
 */
export function botTurnFailure(
  status: number,
  body: Envelope<unknown>,
  amount: (btc: number) => string = String
): ChatTurnError {
  const details = (body.error?.details ?? {}) as {
    currentBalance?: number;
    requiredAmount?: number;
    sharedPool?: boolean;
    message?: string;
  };
  if (status === 402) {
    const need = amount(details.requiredAmount ?? 0);
    const have = amount(details.currentBalance ?? 0);
    return new ChatTurnError(
      `${COMPANION_COPY.room.notEnoughCredits} You need ${need} and have ${have}.`,
      {
        kind: 'credits',
        retry: false,
        action: { label: COMPANION_COPY.room.topUp, href: ROUTES.SETTINGS_AI },
      }
    );
  }
  if (status === 429 && body.error?.message) {
    return new ChatTurnError(body.error.message, { kind: 'limit', retry: false, action: ownKey });
  }
  if (status === 502 && details.sharedPool && details.message) {
    return new ChatTurnError(details.message, { kind: 'pool', action: ownKey });
  }
  return new ChatTurnError(COMPANION_COPY.room.sendFailed, { kind: 'failed' });
}

/** One turn: the person's words and files to the bot, its answer back. */
export function botTransport(
  assistantId: string,
  hooks: BotChatHooks = {},
  fetcher: typeof fetch = fetch
): ChatTransport {
  return async turn => {
    const conversationId = turn.conversationId;
    if (!conversationId) {
      // A bot keeps what it is told; a chat that keeps nothing is not offered.
      throw new ChatTurnError(COMPANION_COPY.room.sendFailed, { kind: 'failed' });
    }
    const { content, images } = outgoing(turn.text.trim(), turn.attachments as Attachment[]);
    const model = hooks.model?.() ?? null;
    const res = await fetcher(
      API_ROUTES.AI_ASSISTANTS.CONVERSATION_MESSAGES(assistantId, conversationId),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, images, ...(model ? { model } : {}) }),
        signal: turn.signal,
      }
    );
    const body = (await res.json().catch(() => ({}))) as Envelope<SentTurn>;
    if (!res.ok || !body.data) {
      throw botTurnFailure(res.status, body, hooks.amount);
    }
    const sent = body.data;
    hooks.onWaiting?.(conversationId, sent.pendingAction ?? null);
    hooks.onAnswered?.();
    let said = [sent.assistantMessage.content ?? ''];
    if (sent.steps) {
      // The bot worked through steps of its own: each is a stored line. Read
      // them so the answer shows all of them in order; if that fails, its
      // last line alone is still true.
      try {
        const detail = await read<{ messages?: StoredTurn[] }>(
          await fetcher(API_ROUTES.AI_ASSISTANTS.CONVERSATION(assistantId, conversationId))
        );
        const rows = detail?.messages ?? [];
        const from = rows.findIndex(m => m.id === sent.userMessage.id);
        const lines = rows.slice(from + 1).filter(m => m.role === 'assistant');
        if (from >= 0 && lines.length > 0) {
          said = lines.map(m => m.content);
        }
      } catch {
        // The last line is shown.
      }
    }
    return { content: said.map(visibleReply).filter(Boolean).join('\n\n') };
  };
}

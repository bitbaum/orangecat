'use client';

/**
 * OrangeCat's backend, as the packaged Messenger speaks to it.
 *
 * The Messenger (`@bitbaum/chatkit/messenger`) owns the screen and its
 * behaviour; this file is everything it does not know: which routes hold the
 * conversations, how a file gets to storage, which realtime channels say that
 * something happened. Nothing here draws anything.
 *
 * Realtime is an improvement, never a dependency: every channel failure is
 * caught, and the Messenger reloads on its own when the tab comes back. A
 * dropped socket costs seconds, not messages.
 */

import {
  MessengerError,
  mentionMatcher,
  reviveConversation,
  reviveMessage,
  type MessengerAttachment,
  type MessengerCard,
  type MessengerEvent,
  type MessengerPerson,
  type MessengerTransport,
} from '@bitbaum/chatkit/messenger';
import { API_ROUTES } from '@/config/api-routes';
import { CAT_MENTION, CAT_USERNAME } from '@/config/cat-identity';
import { DATABASE_TABLES } from '@/config/database-tables';
import { apiErrorMessage } from '@/lib/api/errorMessage';
import supabase from '@/lib/supabase/browser';
import { fetchFollowList } from '@/services/social/followList';
import type { MentionSuggestion } from '@/domain/mentions/rank';
import { handleOf } from '@/services/companions/rooms/mentions';
import { logger } from '@/utils/logger';
import { namedBots } from './lib/named-bots';
import { newMessageSuggestions, recentPeople } from './lib/new-suggestions';
import {
  FILES_LINKING_WINDOW_MS,
  filesStillLinking,
  toMessengerAttachment,
  toMessengerConversation,
  toMessengerMessage,
} from './lib/messenger-mapping';
import { rankPeopleForPicker, type PickerPerson } from './people-picker';
import type { MessageAttachmentDto } from './server/attachments';
import type { Conversation, Message } from './types';

export interface MessengerTransportOptions {
  /** The signed-in user: the id their own messages carry. */
  userId: string;
  /** The identity the viewer is writing as, when it is not themselves (a
   *  group they administer). Read at send time. */
  senderActorId?: () => string | null;
  /** Something about what is unread may have changed (the nav's badge). */
  onUnreadMayHaveChanged?: () => void;
  /** A conversation as the server just described it: who is in it, and what
   *  a bot there charges the viewer. The screen says the price from this. */
  onConversation?: (conversation: Conversation) => void;
  /** The Cat's account, once known: offered first in "New", as an agent. */
  cat?: () => MessengerPerson | null;
  /** The bots this message calls in, picked from the @ menu (their companion ids). */
  calledBots?: (body: string) => string[];
  /** In the Workshop: which of the viewer's own names says it. Read at send time. */
  speakAs?: () => string | null;
}

const PAGE = 50;
/** Deliveries reported within this window go in one request. */
const DELIVERED_BATCH_MS = 1_500;
/** How long "is typing" lives without being renewed (the row's expires_at). */
const TYPING_TTL_MS = 8_000;
/** How a bot is named in the people list, so `open` can tell it from a person. */
export const BOT_PERSON_PREFIX = 'bot:';
/** While a bot is answering: how often "is typing" is renewed, and for how long. */
const BOT_TYPING_EVERY_MS = 4_000;
const BOT_TYPING_FOR_MS = 60_000;
/** After the Cat is tagged: when to look for its answer if no push arrives. */
const CAT_CHECKS_MS = [4_000, 9_000, 16_000, 30_000, 55_000];
/** A message whose files are still being linked: when to read it again. */
const FILES_RECHECK_MS = 1_500;

type Envelope<T> = { success?: boolean; data?: T; error?: unknown };

/** A request to this app's API. A refusal the server worded for the person
 *  (a rate limit, a quota) reaches them; anything else is the Messenger's. */
async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json', ...init.headers } : init?.headers,
  });
  const payload = (await response.json().catch(() => null)) as Envelope<T> | null;
  if (!response.ok || !payload?.data) {
    const worded = response.status >= 400 && response.status < 500 && response.status !== 404;
    const message = apiErrorMessage(payload, '');
    if (worded && message) {
      throw new MessengerError(message);
    }
    throw new Error(message || `Request failed (${response.status})`);
  }
  return payload.data;
}

/** Send bytes to a signed storage URL, reporting how far they have got. */
function putToStorage(
  url: string,
  file: Blob,
  name: string,
  control: { progress?: (fraction: number) => void; signal?: AbortSignal }
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const form = new FormData();
    // storage-api's signed-upload contract: the cache lifetime as a field,
    // then the file as the unnamed part. A file on a message never changes,
    // so it is cacheable for as long as a link to it works.
    form.append('cacheControl', '31536000');
    form.append('', file, name);
    request.open('PUT', url);
    request.setRequestHeader('x-upsert', 'false');
    request.upload.onprogress = event => {
      if (event.lengthComputable) {
        control.progress?.(event.loaded / event.total);
      }
    };
    request.onload = () =>
      request.status >= 200 && request.status < 300
        ? resolve()
        : reject(new Error(`Storage refused the upload (${request.status})`));
    request.onerror = () => reject(new Error('The upload did not reach storage'));
    request.onabort = () => reject(new Error('Upload cancelled'));
    control.signal?.addEventListener('abort', () => request.abort(), { once: true });
    request.send(form);
  });
}

/** The payment request a card was made for (set by the "Request money" action). */
export function paymentRequestIdOfCard(card: MessengerCard | undefined): string | undefined {
  const id = card?.data?.paymentRequestId;
  return typeof id === 'string' && id ? id : undefined;
}

type BotRow = { id: string; title?: string | null; avatar_url?: string | null };

async function listBots(query: string, signal?: AbortSignal): Promise<BotRow[]> {
  const response = await fetch(`${API_ROUTES.AI_ASSISTANTS.BASE}?${query}`, {
    credentials: 'same-origin',
    signal,
  });
  if (!response.ok) {
    return [];
  }
  const payload = (await response.json()) as { data?: BotRow[] };
  return Array.isArray(payload.data) ? payload.data : [];
}

const asPerson = (bot: BotRow): MessengerPerson => ({
  id: `${BOT_PERSON_PREFIX}${bot.id}`,
  name: bot.title?.trim() || 'Bot',
  avatarUrl: bot.avatar_url ?? null,
  kind: 'agent' as const,
});

/** The viewer's own bots: all of them, or those whose name matches. */
async function ownBots(
  userId: string,
  query: string,
  signal?: AbortSignal
): Promise<MessengerPerson[]> {
  const asked = query.trim().toLowerCase();
  const bots = await listBots(`limit=50&user_id=${encodeURIComponent(userId)}`, signal);
  return bots.filter(bot => (bot.title ?? '').toLowerCase().includes(asked)).map(asPerson);
}

/**
 * The bots the @ menu offers for what was typed: the viewer's own, then other
 * people's public ones (never someone else's private bot: the server would
 * refuse it anyway). The handle inserted is the bot's name without spaces,
 * which is how a bot is named in a message (lib/named-bots.ts).
 */
export async function mentionableBots(
  userId: string,
  query: string,
  signal: AbortSignal
): Promise<{ own: MentionSuggestion[]; shared: MentionSuggestion[] }> {
  const asked = query.trim().toLowerCase();
  const [own, shared] = await Promise.all([
    listBots(`limit=50&user_id=${encodeURIComponent(userId)}`, signal).catch(() => []),
    asked ? listBots(`limit=10&q=${encodeURIComponent(asked)}`, signal).catch(() => []) : [],
  ]);
  const mine = new Set(own.map(bot => bot.id));
  const row = (bot: BotRow, whose: 'own' | 'public'): MentionSuggestion | null => {
    const name = bot.title?.trim() || 'Bot';
    const username = handleOf(name);
    if (!username) {
      return null;
    }
    return {
      id: `${BOT_PERSON_PREFIX}${bot.id}`,
      username,
      name,
      avatarUrl: bot.avatar_url ?? null,
      isCat: false,
      isAnonymous: false,
      bot: { assistantId: bot.id, whose },
    };
  };
  const matches = (bot: BotRow) =>
    (bot.title ?? '').toLowerCase().replace(/\s+/g, '').includes(asked.replace(/\s+/g, ''));
  return {
    own: own
      .filter(matches)
      .slice(0, 4)
      .flatMap(bot => row(bot, 'own') ?? []),
    shared: shared
      .filter(bot => !mine.has(bot.id))
      .slice(0, 3)
      .flatMap(bot => row(bot, 'public') ?? []),
  };
}

/** Other people's public bots that match what was typed (ADR-0015, 5). */
async function publicBots(query: string, signal?: AbortSignal): Promise<MessengerPerson[]> {
  const bots = await listBots(`limit=10&q=${encodeURIComponent(query.trim())}`, signal);
  return bots.map(asPerson);
}

/** The people the viewer follows, newest follow first. */
async function followedPeople(userId: string): Promise<PickerPerson[]> {
  const rows = await fetchFollowList('following', userId);
  return rows.flatMap(row => (row.profile?.id ? [row.profile] : []));
}

/**
 * What a message and a conversation can have done to them besides being
 * read and written: pin, mute, forward, delete for me, receipts, edits.
 * Plain requests with no state of their own, kept out of the transport's
 * body (which holds the live connection) so that stays readable.
 */
function messageAndConversationExtras(
  onUnreadMayHaveChanged: () => void
): Pick<MessengerTransport, 'pin' | 'mute' | 'forward' | 'hide' | 'receipts' | 'edits'> {
  return {
    async pin(conversationId, pinned) {
      await api<{ pinned?: boolean }>(API_ROUTES.MESSAGES.SETTINGS(conversationId), {
        method: 'PATCH',
        body: JSON.stringify({ pinned }),
      });
    },

    async mute(conversationId, muted) {
      await api<{ muted?: boolean }>(API_ROUTES.MESSAGES.SETTINGS(conversationId), {
        method: 'PATCH',
        body: JSON.stringify({ muted }),
      });
      // The navigation's badge leaves muted conversations out.
      onUnreadMayHaveChanged();
    },

    async forward(message, conversationIds) {
      await api<{ ids: string[] }>(API_ROUTES.MESSAGES.FORWARD, {
        method: 'POST',
        body: JSON.stringify({ messageId: message.id, conversationIds }),
      });
    },

    async hide(message) {
      await api<{ hidden: boolean }>(API_ROUTES.MESSAGES.HIDE, {
        method: 'POST',
        body: JSON.stringify({ messageId: message.id }),
      });
    },

    async receipts(message, { signal }) {
      const data = await api<{
        receipts: Array<{ actorId: string; deliveredAt: string | null; readAt: string | null }>;
      }>(API_ROUTES.MESSAGES.RECEIPTS(message.id), { signal });
      return data.receipts.map(r => ({
        actorId: r.actorId,
        deliveredAt: r.deliveredAt ? new Date(r.deliveredAt) : null,
        readAt: r.readAt ? new Date(r.readAt) : null,
      }));
    },

    async edits(message, { signal }) {
      const data = await api<{ edits: Array<{ body: string; replacedAt: string }> }>(
        API_ROUTES.MESSAGES.EDITS(message.id),
        { signal }
      );
      return data.edits.map(e => ({ body: e.body, replacedAt: new Date(e.replacedAt) }));
    },
  };
}

export function createMessengerTransport(options: MessengerTransportOptions): MessengerTransport {
  const { userId } = options;
  const listeners = new Set<(event: MessengerEvent) => void>();
  const emit = (event: MessengerEvent) => listeners.forEach(on => on(event));
  const mentionsCat = mentionMatcher([CAT_MENTION]);
  const deliveredQueue = new Set<string>();
  let deliveredTimer: ReturnType<typeof setTimeout> | null = null;

  // The bots of each conversation (ADR-0015), so the thread can say a bot is
  // writing from the moment it is owed an answer: always when it is the only
  // other member, and when it is named where there are more voices. The Cat
  // is one of them only when it is the only other member: tagged in company
  // it has its own "is thinking".
  const botsOf = new Map<string, { direct: boolean; bots: Array<{ id: string; name: string }> }>();
  const learn = (conversation: Conversation) => {
    options.onConversation?.(conversation);
    const others = (conversation.participants ?? []).filter(
      p => p.user_id !== userId && p.is_active !== false
    );
    const direct = others.length === 1;
    const bots = others
      // Alone with the Cat every message is for it, as with a bot. In company
      // it answers when it is tagged, and the package shows it thinking.
      .filter(p => p.is_agent && (direct || p.username !== CAT_USERNAME))
      .map(p => ({ id: p.user_id, name: p.name || p.username }));
    if (bots.length === 0) {
      botsOf.delete(conversation.id);
    } else {
      botsOf.set(conversation.id, { direct, bots });
    }
  };
  /** The bots a message is owed an answer from: the server's own rule. */
  const owedBy = (conversationId: string, body: string) => {
    const here = botsOf.get(conversationId);
    if (!here || !body.trim()) {
      return [];
    }
    return here.direct ? here.bots : namedBots(body, here.bots);
  };
  const writing = new Map<string, ReturnType<typeof setInterval>>();
  const stopWriting = (conversationId: string, bot: string) => {
    const key = `${conversationId}:${bot}`;
    const timer = writing.get(key);
    if (!timer) {
      return;
    }
    clearInterval(timer);
    writing.delete(key);
    emit({ type: 'typing', conversationId, actorId: bot, typing: false });
  };
  const startWriting = (conversationId: string, bot: string) => {
    stopWriting(conversationId, bot);
    const until = Date.now() + BOT_TYPING_FOR_MS;
    const say = () => {
      if (Date.now() > until) {
        stopWriting(conversationId, bot);
        return;
      }
      emit({ type: 'typing', conversationId, actorId: bot, typing: true });
    };
    say();
    writing.set(`${conversationId}:${bot}`, setInterval(say, BOT_TYPING_EVERY_MS));
  };

  const loadPage = async (conversationId: string, before?: string, signal?: AbortSignal) => {
    const query = new URLSearchParams({ limit: String(PAGE) });
    if (before) {
      query.set('cursor', before);
    }
    const data = await api<{
      conversation: Conversation;
      messages: Message[];
      pagination: { hasMore: boolean; nextCursor: string | null };
    }>(`${API_ROUTES.MESSAGES.CONVERSATION(conversationId)}?${query}`, { signal });
    // The page comes with the conversation as it is now: who is in it, how
    // far each has read. The list learns it for free.
    if (data.conversation?.id) {
      learn(data.conversation);
      emit({
        type: 'conversation',
        conversation: reviveConversation(toMessengerConversation(data.conversation)),
      });
    }
    const now = Date.now();
    const rows = data.messages ?? [];
    return {
      messages: rows.map(m => reviveMessage(toMessengerMessage(m, userId))),
      linking: new Set(rows.filter(m => filesStillLinking(m, now)).map(m => m.id)),
      before: data.pagination?.hasMore ? data.pagination.nextCursor : null,
    };
  };

  /** Re-reads owed for messages whose files were not on them yet. */
  const relooks = new Map<string, number>();
  const MAX_RELOOKS = Math.ceil(FILES_LINKING_WINDOW_MS / FILES_RECHECK_MS);

  /** One message with its sender and files, as the API shapes it. */
  const pushLatest = async (conversationId: string) => {
    try {
      const page = await loadPage(conversationId);
      for (const message of page.messages) {
        // Not yet: drawn now it would be an empty row that nothing redraws.
        // The sender already holds it with its files from the send itself.
        if (page.linking.has(message.id)) {
          continue;
        }
        emit({ type: 'message', message });
      }
      if (page.linking.size > 0) {
        const tries = (relooks.get(conversationId) ?? 0) + 1;
        if (tries <= MAX_RELOOKS) {
          relooks.set(conversationId, tries);
          setTimeout(() => void pushLatest(conversationId), FILES_RECHECK_MS);
        }
      } else {
        relooks.delete(conversationId);
      }
      // A bot that has answered is no longer writing. Only the messages
      // after the viewer's own newest one count: an older answer of the same
      // bot must not end the wait for this one.
      const ownNewest = page.messages.map(m => m.authorId).lastIndexOf(userId);
      for (const message of page.messages.slice(ownNewest + 1)) {
        stopWriting(conversationId, message.authorId);
      }
    } catch {
      // The next push, or the tab coming back, brings it.
    }
  };

  const transport: MessengerTransport = {
    async conversations({ signal }) {
      const data = await api<{ conversations: Conversation[] }>(
        `${API_ROUTES.MESSAGES.BASE}?limit=100`,
        { signal }
      );
      (data.conversations ?? []).forEach(learn);
      return (data.conversations ?? []).map(c => reviveConversation(toMessengerConversation(c)));
    },

    async conversation(id, { signal }) {
      const data = await api<{ conversation: Conversation }>(
        API_ROUTES.MESSAGES.CONVERSATION_SUMMARY(id),
        { signal }
      );
      learn(data.conversation);
      return reviveConversation(toMessengerConversation(data.conversation));
    },

    async messages(conversationId, { before, signal }) {
      const page = await loadPage(conversationId, before, signal);
      return { messages: page.messages, before: page.before };
    },

    async send(conversationId, draft) {
      const called = options.calledBots?.(draft.body) ?? [];
      const data = await api<{ id: string; attachments?: MessageAttachmentDto[] }>(
        API_ROUTES.MESSAGES.CONVERSATION(conversationId),
        {
          method: 'POST',
          body: JSON.stringify({
            content: draft.body,
            clientId: draft.clientId,
            attachmentIds: draft.attachments.map(a => a.id),
            senderActorId: options.senderActorId?.() ?? undefined,
            replyToId: draft.replyTo?.id,
            paymentRequestId: paymentRequestIdOfCard(draft.card),
            callBotIds: called.length > 0 ? called : undefined,
            speakAs: options.speakAs?.() ?? undefined,
          }),
        }
      );
      const owed = owedBy(conversationId, draft.body);
      if (owed.length > 0 || called.length > 0) {
        // A push normally brings each answer; these looks are for when the
        // push does not arrive.
        owed.forEach(bot => startWriting(conversationId, bot.id));
        for (const delay of CAT_CHECKS_MS) {
          setTimeout(() => void pushLatest(conversationId), delay);
        }
      }
      if (mentionsCat(draft.body)) {
        // The Cat answers from a worker. A push normally brings its reply in
        // seconds; these looks are for the times the push does not arrive.
        for (const delay of CAT_CHECKS_MS) {
          setTimeout(() => void pushLatest(conversationId), delay);
        }
      }
      return {
        id: data.id,
        clientId: draft.clientId,
        threadId: conversationId,
        authorId: userId,
        body: draft.body,
        createdAt: new Date(),
        ...(draft.attachments.length > 0
          ? { attachments: data.attachments?.map(toMessengerAttachment) ?? [...draft.attachments] }
          : {}),
        ...(draft.replyTo ? { replyTo: draft.replyTo } : {}),
        ...(draft.card ? { card: draft.card } : {}),
      };
    },

    async search(conversationId, query, { signal }) {
      const data = await api<{ messages: Message[] }>(
        `${API_ROUTES.MESSAGES.CONVERSATION_SEARCH(conversationId)}?q=${encodeURIComponent(query)}`,
        { signal }
      );
      return (data.messages ?? []).map(m => reviveMessage(toMessengerMessage(m, userId)));
    },

    async react(message, emoji) {
      await api<{ saved: boolean }>(API_ROUTES.MESSAGES.REACTIONS, {
        method: 'PUT',
        body: JSON.stringify({ messageId: message.id, emoji }),
      });
    },

    async edit(message, body) {
      await api<{ message: unknown }>(API_ROUTES.MESSAGES.EDIT(message.id), {
        method: 'PATCH',
        body: JSON.stringify({ content: body }),
      });
      return { ...message, body, editedAt: new Date() };
    },

    async remove(message) {
      await api<{ deleted: number }>(API_ROUTES.MESSAGES.BULK_DELETE, {
        method: 'POST',
        body: JSON.stringify({ conversationId: message.threadId, ids: [message.id] }),
      });
    },

    ...messageAndConversationExtras(() => options.onUnreadMayHaveChanged?.()),

    markDelivered(conversationId) {
      // Batched: loading the list reports every conversation with something
      // new at once, and that is one request, not one per conversation.
      deliveredQueue.add(conversationId);
      if (!deliveredTimer) {
        deliveredTimer = setTimeout(() => {
          const ids = [...deliveredQueue];
          deliveredQueue.clear();
          deliveredTimer = null;
          void api<{ marked: number }>(API_ROUTES.MESSAGES.DELIVERED, {
            method: 'POST',
            body: JSON.stringify({ conversationIds: ids.slice(0, 100) }),
          }).catch(() => undefined);
        }, DELIVERED_BATCH_MS);
      }
      return Promise.resolve();
    },

    async markRead(conversationId) {
      await api<{ success: boolean }>(API_ROUTES.MESSAGES.CONVERSATION_READ(conversationId), {
        method: 'POST',
      });
      options.onUnreadMayHaveChanged?.();
    },

    typing(conversationId, typing) {
      const table = supabase.from(DATABASE_TABLES.TYPING_INDICATORS);
      const write = typing
        ? table.upsert(
            {
              conversation_id: conversationId,
              user_id: userId,
              started_at: new Date().toISOString(),
              // Readers select rows that have not expired, so a closed tab
              // stops "typing" by itself.
              expires_at: new Date(Date.now() + TYPING_TTL_MS).toISOString(),
            },
            { onConflict: 'conversation_id,user_id' }
          )
        : table.delete().eq('conversation_id', conversationId).eq('user_id', userId);
      // Fire-and-forget: nobody should wait on, or be told about, a missed "typing".
      void Promise.resolve(write).then(
        () => undefined,
        () => undefined
      );
    },

    async upload(file, about, control) {
      const started = await api<{
        attachment: MessageAttachmentDto;
        upload: { url: string };
        poster: { url: string } | null;
      }>(API_ROUTES.MESSAGES.ATTACHMENTS, {
        method: 'POST',
        signal: control.signal,
        body: JSON.stringify({
          conversationId: about.conversationId,
          name: about.name,
          mimeType: about.mimeType,
          bytes: about.bytes,
          width: about.width,
          height: about.height,
          durationMs: about.durationMs,
          poster: Boolean(about.poster),
        }),
      });
      await putToStorage(started.upload.url, file, about.name, control);
      if (about.poster && started.poster) {
        // A video without its still is still a video: never fail the upload
        // for the picture of it.
        await putToStorage(started.poster.url, about.poster, 'poster.jpg', {
          signal: control.signal,
        }).catch(error => {
          logger.warn('Could not upload a video still', { error }, 'Messaging');
        });
      }
      const attachment: MessengerAttachment = toMessengerAttachment(started.attachment);
      return about.poster && started.poster ? attachment : { ...attachment, posterUrl: undefined };
    },

    async usage() {
      return api<{ usedBytes: number }>(API_ROUTES.MESSAGES.ATTACHMENTS);
    },

    async people(query, { signal }) {
      const response = await fetch(
        `${API_ROUTES.PROFILES.BASE}?limit=20&search=${encodeURIComponent(query)}`,
        { credentials: 'same-origin', signal }
      );
      if (!response.ok) {
        throw new Error('Could not search people');
      }
      const payload = (await response.json()) as {
        data?: PickerPerson[] | { data?: PickerPerson[] };
      };
      const found = Array.isArray(payload.data) ? payload.data : (payload.data?.data ?? []);
      const cat = options.cat?.() ?? null;
      const people = rankPeopleForPicker(found, { searching: true, selfId: userId }).map(p =>
        // The Cat is found like anyone, and shown as what it is: an agent,
        // with its own face.
        p.id === cat?.id
          ? cat
          : {
              id: p.id,
              name: p.name?.trim() || p.username || 'Someone',
              handle: p.username ?? undefined,
              avatarUrl: p.avatar_url ?? null,
            }
      );
      // The viewer's own bots, beside the people: a bot is written to the
      // way a person is (ADR-0015). A list of bots that cannot be read is not
      // a reason to find nobody.
      const [own, shared] = await Promise.all([
        ownBots(userId, query, signal).catch(() => []),
        publicBots(query, signal).catch(() => []),
      ]);
      // The viewer's own bots first, then the people, then other people's
      // public bots; a bot that is in both lists is the viewer's own.
      const mine = new Set(own.map(bot => bot.id));
      return [...own, ...people, ...shared.filter(bot => !mine.has(bot.id))];
    },

    /**
     * Before anything is typed: the Cat, the viewer's own bots, the people
     * they wrote with last, then the people they follow. A list that cannot
     * be read is left out; it is never a reason to offer nobody.
     */
    async suggestions({ signal }) {
      const cat = options.cat?.() ?? null;
      const [bots, recent, followed] = await Promise.all([
        ownBots(userId, '', signal).catch(() => []),
        api<{ conversations: Conversation[] }>(`${API_ROUTES.MESSAGES.BASE}?limit=100`, { signal })
          .then(data => recentPeople(data.conversations ?? [], userId))
          .catch(() => []),
        followedPeople(userId),
      ]);
      return newMessageSuggestions({
        viewerId: userId,
        agents: cat ? [cat, ...bots] : bots,
        recent,
        followed,
      });
    },

    async open(personIds) {
      const data = await api<{ conversationId: string }>(API_ROUTES.MESSAGES.OPEN, {
        method: 'POST',
        body: JSON.stringify({
          participantIds: personIds.filter(id => !id.startsWith(BOT_PERSON_PREFIX)),
          assistantIds: personIds
            .filter(id => id.startsWith(BOT_PERSON_PREFIX))
            .map(id => id.slice(BOT_PERSON_PREFIX.length)),
        }),
      });
      return transport.conversation!(data.conversationId, {});
    },

    async leave(conversationIds) {
      await api<unknown>(API_ROUTES.MESSAGES.BULK_CONVERSATIONS, {
        method: 'POST',
        body: JSON.stringify({ ids: [...conversationIds], action: 'leave' }),
      });
      options.onUnreadMayHaveChanged?.();
    },

    subscribe(scope, on) {
      listeners.add(on);
      const channels: Array<ReturnType<typeof supabase.channel>> = [];
      const conversationId = scope.conversationId;

      try {
        // The viewer's own seats: a new conversation, or one whose newest
        // message changed, shows up as a change to conversations they are in.
        // RLS decides which rows this subscription can see.
        const list = supabase
          .channel(`messenger-list:${userId}`)
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: DATABASE_TABLES.CONVERSATIONS },
            payload => {
              const id = (payload.new as { id?: string } | null)?.id;
              if (!id) {
                return;
              }
              void transport.conversation!(id, {}).then(
                conversation => {
                  emit({ type: 'conversation', conversation });
                  options.onUnreadMayHaveChanged?.();
                },
                () => undefined
              );
            }
          )
          .subscribe(status => {
            if (status === 'SUBSCRIBED') {
              emit({ type: 'connection', state: 'online' });
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              emit({ type: 'connection', state: 'reconnecting' });
            }
          });
        channels.push(list);

        if (conversationId) {
          const filter = `conversation_id=eq.${conversationId}`;
          const thread = supabase
            .channel(`messenger-thread:${conversationId}`)
            .on(
              'postgres_changes',
              { event: 'INSERT', schema: 'public', table: DATABASE_TABLES.MESSAGES, filter },
              () => void pushLatest(conversationId)
            )
            .on(
              'postgres_changes',
              { event: 'UPDATE', schema: 'public', table: DATABASE_TABLES.MESSAGES, filter },
              payload => {
                const row = payload.new as {
                  id?: string;
                  is_deleted?: boolean;
                  sender_id?: string;
                  created_at?: string;
                  updated_at?: string;
                } | null;
                if (row?.id && row.is_deleted && row.sender_id && row.created_at) {
                  // Deleted for everyone: its place stays, saying so.
                  emit({
                    type: 'message',
                    message: {
                      id: row.id,
                      threadId: conversationId,
                      authorId: row.sender_id,
                      body: '',
                      createdAt: new Date(row.created_at),
                      deletedAt: new Date(row.updated_at ?? Date.now()),
                    },
                  });
                } else if (row?.id && row.is_deleted) {
                  emit({ type: 'message-removed', conversationId, messageId: row.id });
                } else {
                  void pushLatest(conversationId);
                }
              }
            )
            .on(
              'postgres_changes',
              {
                event: 'UPDATE',
                schema: 'public',
                table: DATABASE_TABLES.CONVERSATION_PARTICIPANTS,
                filter,
              },
              payload => {
                const row = payload.new as {
                  user_id?: string;
                  last_read_at?: string;
                  last_delivered_at?: string | null;
                } | null;
                if (row?.user_id && row.last_read_at) {
                  emit({
                    type: 'read',
                    conversationId,
                    actorId: row.user_id,
                    at: new Date(row.last_read_at),
                  });
                }
                if (row?.user_id && row.last_delivered_at) {
                  emit({
                    type: 'delivered',
                    conversationId,
                    actorId: row.user_id,
                    at: new Date(row.last_delivered_at),
                  });
                }
              }
            )
            .on(
              'postgres_changes',
              { event: '*', schema: 'public', table: DATABASE_TABLES.TYPING_INDICATORS, filter },
              payload => {
                const row = (payload.new ?? payload.old) as {
                  user_id?: string;
                  expires_at?: string;
                } | null;
                if (!row?.user_id || row.user_id === userId) {
                  return;
                }
                const typing =
                  payload.eventType !== 'DELETE' &&
                  (!row.expires_at || new Date(row.expires_at).getTime() > Date.now());
                emit({ type: 'typing', conversationId, actorId: row.user_id, typing });
              }
            )
            .subscribe();
          channels.push(thread);
        }
      } catch (error) {
        logger.warn('Messenger realtime unavailable', { error }, 'Messaging');
      }

      return () => {
        listeners.delete(on);
        for (const channel of channels) {
          void supabase.removeChannel(channel);
        }
      };
    },
  };

  return transport;
}

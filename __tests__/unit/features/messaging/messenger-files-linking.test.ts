import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A photo sent at 01:16 was drawn as an empty row with only a time and a
 * tick (owner's phone, 2026-11-15). The server writes the message, THEN links
 * its uploads; the realtime INSERT made the thread re-read in between, the
 * message came back without its files, and nothing ever re-read it. These pin
 * the rule (a message of files without them is not drawn yet) and the re-read.
 */

const realtime = vi.hoisted(() => {
  const handlers: Array<{ filter: Record<string, unknown>; fn: (p: unknown) => void }> = [];
  const channel = () => {
    const chain = {
      on: (_kind: string, filter: Record<string, unknown>, fn: (p: unknown) => void) => {
        handlers.push({ filter, fn });
        return chain;
      },
      subscribe: () => chain,
    };
    return chain;
  };
  return {
    handlers,
    client: {
      from: () => ({}),
      channel,
      removeChannel: vi.fn(),
    },
  };
});
vi.mock('@/lib/supabase/browser', () => ({ default: realtime.client }));
vi.mock('@/services/social/followList', () => ({ fetchFollowList: vi.fn(async () => []) }));

import { createMessengerTransport } from '@/features/messaging/messenger-transport';
import {
  FILES_LINKING_WINDOW_MS,
  filesStillLinking,
} from '@/features/messaging/lib/messenger-mapping';
import type { Message } from '@/features/messaging/types';

const NOW = Date.parse('2026-11-15T01:16:10Z');

const row = (over: Partial<Message> = {}): Message => ({
  id: 'm1',
  conversation_id: 'c1',
  sender_id: 'me',
  content: '',
  message_type: 'image',
  metadata: null,
  created_at: '2026-11-15T01:16:00Z',
  updated_at: '2026-11-15T01:16:00Z',
  is_deleted: false,
  edited_at: null,
  attachments: [],
  ...over,
});

const photo = {
  id: 'a1',
  kind: 'image' as const,
  name: 'forest.jpg',
  mime_type: 'image/jpeg',
  bytes: 1000,
  width: 1200,
  height: 900,
  duration_ms: null,
  url: '/api/messages/attachments/a1',
  poster_url: null,
};

describe('filesStillLinking', () => {
  it('holds a fresh message of files that has none yet', () => {
    expect(filesStillLinking(row(), NOW)).toBe(true);
    expect(filesStillLinking(row({ message_type: 'file' }), NOW)).toBe(true);
  });

  it('lets through a message that has its files, or carries none by type', () => {
    expect(filesStillLinking(row({ attachments: [photo] }), NOW)).toBe(false);
    expect(filesStillLinking(row({ message_type: 'text', content: 'hi' }), NOW)).toBe(false);
  });

  it('never hides a message for good: past the window it is shown as it is', () => {
    const later = Date.parse('2026-11-15T01:16:00Z') + FILES_LINKING_WINDOW_MS + 1;
    expect(filesStillLinking(row(), later)).toBe(false);
  });
});

const ok = (data: unknown) =>
  new Response(JSON.stringify({ success: true, data }), { status: 200 });
const page = (messages: Message[]) =>
  ok({ conversation: null, messages, pagination: { hasMore: false, nextCursor: null } });

describe('a pushed message whose files are still being linked', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    realtime.handlers.length = 0;
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('is not drawn empty, and is drawn with its picture once the files are on it', async () => {
    fetchMock
      .mockResolvedValueOnce(page([row()]))
      .mockResolvedValueOnce(page([row({ attachments: [photo] })]));
    const transport = createMessengerTransport({ userId: 'me' });
    const events: Array<{ type: string; message?: { id: string; attachments?: unknown[] } }> = [];
    transport.subscribe!({ conversationId: 'c1' }, event => events.push(event as never));

    const insert = realtime.handlers.find(
      h => h.filter.event === 'INSERT' && h.filter.table === 'messages'
    );
    expect(insert).toBeDefined();
    insert!.fn({ new: { id: 'm1' } });
    await vi.advanceTimersByTimeAsync(0);
    expect(events.filter(e => e.type === 'message')).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1_500);
    const drawn = events.filter(e => e.type === 'message');
    expect(drawn).toHaveLength(1);
    expect(drawn[0]!.message!.attachments).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

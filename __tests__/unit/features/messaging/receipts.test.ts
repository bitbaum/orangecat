/**
 * Delivered, read and when; a deleted message as a marker.
 */
import { firstAtOrAfter } from '@/features/messaging/server/receipts';
import {
  toMessengerMessage,
  toMessengerConversation,
} from '@/features/messaging/lib/messenger-mapping';
import type { Conversation, Message } from '@/features/messaging/types';

describe('a receipt time', () => {
  it('is the first mark at or after the message was sent', () => {
    const marks = ['2026-11-15T09:00:00Z', '2026-11-15T10:05:00Z', '2026-11-15T10:01:00Z'];
    expect(firstAtOrAfter(marks, '2026-11-15T10:00:00Z')).toBe('2026-11-15T10:01:00Z');
    expect(firstAtOrAfter(marks, '2026-11-15T11:00:00Z')).toBeNull();
  });
});

describe('a message deleted for everyone', () => {
  it('reaches the Messenger as its place and nothing of what it said', () => {
    const message = {
      id: 'm1',
      conversation_id: 'c1',
      sender_id: 'u1',
      content: 'gone',
      message_type: 'text',
      metadata: { reply_to: { id: 'm0', sender_id: 'u2', body: 'x' } },
      created_at: '2026-11-15T10:00:00Z',
      updated_at: '2026-11-15T11:00:00Z',
      is_deleted: true,
      edited_at: null,
      reactions: [{ emoji: '👍', user_ids: ['u2'] }],
    } as unknown as Message;
    const mapped = toMessengerMessage(message, 'u1');
    expect(mapped.body).toBe('');
    expect(mapped.deletedAt).toBe('2026-11-15T11:00:00Z');
    expect(mapped).not.toHaveProperty('reactions');
    expect(mapped).not.toHaveProperty('replyTo');
  });
});

describe('a participant', () => {
  it('carries when their device last received the conversation', () => {
    const conversation = {
      id: 'c1',
      created_at: '2026-11-01T00:00:00Z',
      participants: [
        {
          user_id: 'u2',
          username: 'maya',
          name: 'Maya',
          avatar_url: null,
          role: 'member',
          joined_at: '2026-11-01T00:00:00Z',
          last_read_at: '2026-11-15T09:00:00Z',
          last_delivered_at: '2026-11-15T10:00:00Z',
          is_active: true,
        },
      ],
      unread_count: 0,
    } as unknown as Conversation;
    expect(toMessengerConversation(conversation).participants[0].lastDeliveredAt).toBe(
      '2026-11-15T10:00:00Z'
    );
  });
});

describe('a forwarded copy', () => {
  it('is marked forwarded, and a browser cannot claim it', async () => {
    const { withoutServerKeys } = await import('@/features/messaging/server/extras');
    expect(withoutServerKeys({ forwarded: true, mood: 'x' })).toEqual({ mood: 'x' });
    const message = {
      id: 'm2',
      conversation_id: 'c2',
      sender_id: 'u1',
      content: 'look',
      metadata: { forwarded: true },
      created_at: '2026-11-15T10:00:00Z',
      is_deleted: false,
      edited_at: null,
    } as unknown as Message;
    expect(toMessengerMessage(message, 'u1').forwarded).toBe(true);
  });
});

describe('pin and mute', () => {
  it('are the viewer’s own, carried on the conversation', () => {
    const conversation = {
      id: 'c1',
      created_at: '2026-11-01T00:00:00Z',
      participants: [],
      unread_count: 2,
      pinned: true,
      muted: true,
    } as unknown as Conversation;
    const mapped = toMessengerConversation(conversation);
    expect(mapped.pinned).toBe(true);
    expect(mapped.muted).toBe(true);
  });
});

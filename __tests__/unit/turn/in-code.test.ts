import { beforeEach, describe, expect, it, vi } from 'vitest';

const send = vi.fn();
vi.mock('@/lib/email/client', () => ({
  isEmailConfigured: () => true,
  sendEmail: (m: unknown) => send(m),
}));
vi.mock('@/services/notifications/recipientEmail', () => ({
  resolveRecipientEmail: async () => ({ email: 'owner@example.com', displayName: 'Owner' }),
}));
const write = vi.fn();
vi.mock('@/services/planner/chat-write', () => ({
  writeCalendarFromChat: (...a: unknown[]) => write(...a),
}));
const read = vi.fn();
vi.mock('@/services/connectors/pre-read', () => ({
  preReadForTurn: (...a: unknown[]) => read(...a),
}));

import { afterModel, beforeModel } from '@/services/turn/in-code';

const supabase = {} as never;
const crp = [
  { role: 'user' as const, content: 'What does a high CRP mean?' },
  { role: 'assistant' as const, content: 'CRP is a blood test that rises with inflammation.' },
];
// A fleet bot: another product, so nothing private and no calendar write.
const fleet = { allowed: () => false, writeCalendar: false, botName: 'Diplodoctor' };

beforeEach(() => {
  send.mockReset();
  send.mockResolvedValue({ sent: true, id: 'm1' });
  write.mockReset();
  write.mockResolvedValue(null);
  read.mockReset();
  read.mockResolvedValue(null);
});

describe('one pipeline for every bot turn', () => {
  it('writes the calendar first, and then neither mails nor reads', async () => {
    write.mockResolvedValue({ block: 'B', evidence: ['E'], reply: 'Added.' });
    const got = await beforeModel(supabase, {
      userId: 'u1',
      message: 'dentist friday 9am',
      history: [],
    });
    expect(got).toEqual({
      block: 'B',
      evidence: ['E'],
      fallback: 'Added.',
      done: true,
      mailAfter: null,
    });
    expect(read).not.toHaveBeenCalled();
  });

  it('writes the calendar only where the bot may', async () => {
    await beforeModel(supabase, {
      userId: 'u1',
      message: 'dentist friday 9am',
      history: [],
      ...fleet,
    });
    await beforeModel(supabase, {
      userId: 'u1',
      message: 'dentist friday 9am',
      history: [],
      allowed: id => id === 'calendar_read',
    });
    expect(write).not.toHaveBeenCalled();
  });

  it('hands the bot’s reach to the reads, and their result to the model', async () => {
    read.mockResolvedValue({ block: 'R', evidence: ['x'], plain: 'Your week' });
    const got = await beforeModel(supabase, {
      userId: 'u1',
      message: 'my week',
      history: [],
      ...fleet,
      zone: 'Europe/Zurich',
    });
    const opts = read.mock.calls[0][3] as { allowed: (id: string) => boolean; zone: string };
    expect(opts.allowed('calendar_read')).toBe(false);
    expect(opts.zone).toBe('Europe/Zurich');
    expect(got).toMatchObject({ block: 'R', fallback: 'Your week', done: false });
  });
});

describe('a fleet bot asked to email its answer (Diplodoctor, 2026-11-15)', () => {
  it('sends the previous answer to the person’s own address, done before any bot is asked', async () => {
    const got = await beforeModel(supabase, {
      userId: 'u1',
      message: 'can you send an email to owner@example.com explaining this concept',
      history: crp,
      ...fleet,
    });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'owner@example.com',
        subject: 'What does a high CRP mean?',
        text: expect.stringContaining('Sent by Diplodoctor'),
      })
    );
    expect(got).toMatchObject({
      done: true,
      fallback: 'Sent to owner@example.com. Check your inbox.',
    });
  });

  it('does not mail someone else in the person’s name', async () => {
    const got = await beforeModel(supabase, {
      userId: 'u1',
      message: 'email this to ana@example.com',
      history: crp,
      ...fleet,
    });
    expect(send).not.toHaveBeenCalled();
    expect(got?.fallback).toMatch(/not to ana@example.com yet/);
  });

  it('has the bot write the content when the ask names its own topic, then mails it', async () => {
    const message = 'Email me a short summary of what CRP means.';
    const got = await beforeModel(supabase, { userId: 'u1', message, history: [], ...fleet });
    expect(got?.block).toMatch(/OrangeCat will email your answer/);
    expect(send).not.toHaveBeenCalled();
    const answer = await afterModel('u1', got, {
      answer: 'CRP rises with inflammation.',
      question: message,
      botName: 'Diplodoctor',
    });
    expect(answer).toBe(
      'CRP rises with inflammation.\n\nSent to owner@example.com. Check your inbox.'
    );
  });

  it('leaves every other message alone', async () => {
    expect(
      await beforeModel(supabase, { userId: 'u1', message: crp[0].content, history: [], ...fleet })
    ).toBeNull();
    expect(await afterModel('u1', null, { answer: 'a', question: 'q', botName: 'b' })).toBe('a');
  });
});

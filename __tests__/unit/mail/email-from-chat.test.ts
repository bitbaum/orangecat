import { beforeEach, describe, expect, it, vi } from 'vitest';

const send = vi.fn();
vi.mock('@/lib/email/client', () => ({
  isEmailConfigured: () => true,
  sendEmail: (m: unknown) => send(m),
}));
vi.mock('@/services/notifications/recipientEmail', () => ({
  resolveRecipientEmail: async () => ({ email: 'owner@example.com', displayName: 'Owner' }),
}));

import { answerWithEmail, catEmailStep, emailIntent } from '@/services/mail/email-from-chat';

beforeEach(() => {
  send.mockReset();
  send.mockResolvedValue({ sent: true, id: 'm1' });
});

describe('an ask to email something', () => {
  it('is heard in the words people use', () => {
    expect(
      emailIntent('can you send an em,ail to owner@example.com explaining this concept')
    ).toEqual({
      to: 'owner@example.com',
      about: 'previous',
    });
    expect(emailIntent('email me this')).toEqual({ to: 'self', about: 'previous' });
    expect(emailIntent('Schick mir das per Mail')).toEqual({ to: 'self', about: 'previous' });
    expect(emailIntent('Email me a short summary of what CRP means.')).toEqual({
      to: 'self',
      about: 'answer',
    });
  });

  it('is not heard in a message about email', () => {
    expect(emailIntent('What is a good email client?')).toBeNull();
    expect(emailIntent('How do I send money to Ana?')).toBeNull();
  });
});

const crp = [
  { role: 'user' as const, content: 'What does a high CRP mean?' },
  { role: 'assistant' as const, content: 'CRP is a blood test that rises with inflammation.' },
];

describe('a fleet bot asked to email its answer (Diplodoctor, 2026-11-15)', () => {
  it('sends the previous answer to the person’s own address, without asking the bot', async () => {
    const ask = vi.fn();
    const done = await answerWithEmail(
      'u1',
      'Diplodoctor',
      [
        ...crp,
        {
          role: 'user',
          content: 'can you send an email to owner@example.com explaining this concept',
        },
      ],
      ask
    );
    expect(ask).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'owner@example.com',
        subject: 'What does a high CRP mean?',
        text: expect.stringContaining('CRP is a blood test that rises with inflammation.'),
      })
    );
    expect(done).toEqual({ text: 'Sent to owner@example.com. Check your inbox.' });
  });

  it('does not mail someone else in the person’s name', async () => {
    const done = await answerWithEmail(
      'u1',
      'Diplodoctor',
      [...crp, { role: 'user', content: 'email this to ana@example.com' }],
      vi.fn()
    );
    expect(send).not.toHaveBeenCalled();
    expect(done?.text).toMatch(/not to ana@example.com yet/);
  });

  it('has the bot write the content when the ask names its own topic, then mails it', async () => {
    const ask = vi.fn(async () => 'CRP rises with inflammation.');
    const done = await answerWithEmail(
      'u1',
      'Diplodoctor',
      [{ role: 'user', content: 'Email me a short summary of what CRP means.' }],
      ask
    );
    expect(ask.mock.calls[0][0].at(-1).content).toMatch(/OrangeCat will email your answer/);
    expect(done?.text).toBe(
      'CRP rises with inflammation.\n\nSent to owner@example.com. Check your inbox.'
    );
  });

  it('leaves every other message alone', async () => {
    expect(await answerWithEmail('u1', 'Diplodoctor', crp.slice(0, 1), vi.fn())).toBeNull();
  });
});

describe('the Cat', () => {
  it('sends "email me that" before its model speaks, and tells the model it was done', async () => {
    const step = await catEmailStep('u1', 'email me that', [
      { role: 'system', content: 'x' },
      ...crp,
    ]);
    expect(step).toMatchObject({
      kind: 'done',
      reply: 'Sent to owner@example.com. Check your inbox.',
    });
    expect(step && 'block' in step ? step.block : '').toMatch(/Do not say you cannot send email/);
  });
});

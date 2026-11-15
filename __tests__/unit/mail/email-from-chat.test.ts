import { beforeEach, describe, expect, it, vi } from 'vitest';

const send = vi.fn();
vi.mock('@/lib/email/client', () => ({
  isEmailConfigured: () => true,
  sendEmail: (m: unknown) => send(m),
}));
vi.mock('@/services/notifications/recipientEmail', () => ({
  resolveRecipientEmail: async () => ({ email: 'owner@example.com', displayName: 'Owner' }),
}));

import { emailIntent, emailStep } from '@/services/mail/email-from-chat';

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

describe('the Cat', () => {
  it('sends "email me that" before its model speaks, and tells the model it was done', async () => {
    const step = await emailStep('u1', 'email me that', [{ role: 'system', content: 'x' }, ...crp]);
    expect(step).toMatchObject({
      kind: 'done',
      reply: 'Sent to owner@example.com. Check your inbox.',
    });
    expect(step && 'block' in step ? step.block : '').toMatch(/Do not say you cannot send email/);
  });
});

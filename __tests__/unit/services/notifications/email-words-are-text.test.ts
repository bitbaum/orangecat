/**
 * A notification email carries words people chose: a display name, a
 * listing's title, a note. In the HTML they are text. Someone who names
 * themselves a link, or a picture, gets those characters delivered as typed,
 * not a link sent from OrangeCat's address.
 */

import { NotificationDispatcher } from '@/services/notifications/dispatcher';
import { sendEmail } from '@/lib/email/client';
import type { Mock } from 'vitest';

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(), getAdminClient: vi.fn() }));
vi.mock('@/lib/email/client', () => ({
  isEmailConfigured: () => true,
  sendEmail: vi.fn(async () => ({ sent: true })),
}));
vi.mock('@/services/notifications/recipientEmail', () => ({
  resolveRecipientEmail: async () => ({ email: 'someone@example.org', displayName: 'Lena' }),
}));
vi.mock('@/services/push/tell', () => ({ tellNotification: vi.fn() }));

const send = (params: Record<string, unknown>) =>
  (
    NotificationDispatcher as unknown as {
      sendEmailNotification(p: Record<string, unknown>): Promise<void>;
    }
  ).sendEmailNotification({ userId: 'u1', type: 'payment', ...params });

const sent = () => (sendEmail as Mock).mock.calls[0][0] as { html: string; text: string };

beforeEach(() => {
  (sendEmail as Mock).mockClear();
});

describe('the notification email', () => {
  it('sends a name written as markup as the characters it was typed with', async () => {
    await send({
      title: '<a href="https://elsewhere.example">Open your wallet</a> sent you a note',
      message: 'From <img src=x onerror=alert(1)> & friends: "hello"',
    });

    const { html, text } = sent();
    expect(html).not.toContain('<a href="https://elsewhere.example"');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;a href=&quot;https://elsewhere.example&quot;&gt;Open your wallet');
    expect(html).toContain('From &lt;img src=x onerror=alert(1)&gt; &amp; friends');
    // The plain-text part is plain text already.
    expect(text).toContain('From <img src=x onerror=alert(1)> & friends: "hello"');
  });

  it('keeps the one link its own: the action address cannot close the attribute', async () => {
    await send({
      title: 'Ticket refunded',
      message: 'Electronic night: your ticket was refunded.',
      actionUrl: '/events/e1?x="><a href="https://elsewhere.example">here</a>',
    });

    const { html } = sent();
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).not.toContain('"><a href="https://elsewhere.example"');
    expect(html).toMatch(/<a href="[^"]+\/events\/e1\?x=&quot;&gt;&lt;a href=&quot;/);
  });

  it('leaves ordinary words as they are', async () => {
    await send({ title: 'Crew fee paid', message: 'Electronic night: your crew fee was sent.' });
    const { html } = sent();
    expect(html).toContain('>Crew fee paid</h1>');
    expect(html).toContain('>Electronic night: your crew fee was sent.</p>');
  });
});

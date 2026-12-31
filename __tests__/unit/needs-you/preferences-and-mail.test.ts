/**
 * The emails of the needs-you list go through the notification email service:
 * the person's own switches decide, only a registered address is written to,
 * and the words are escaped. This runs the real service with the provider and
 * the address lookup replaced.
 */
import { NotificationEmailService } from '@/services/notifications/emailService';
import { NOTIFICATION_CONFIG } from '@/config/notification-config';
import { NEEDS_YOU_EMAIL, emailTypeOf } from '@/config/needs-you';
import { needsYouTemplate } from '@/lib/email/templates/needs-you';
import { sendEmail } from '@/lib/email/client';
import { resolveRecipientEmail } from '@/services/notifications/recipientEmail';
import { MemoryDb } from './memory-db';

const state = vi.hoisted(() => ({ db: null as unknown }));

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => state.db }));
vi.mock('@/lib/email/client', () => ({ sendEmail: vi.fn(async () => ({ sent: true })) }));
vi.mock('@/services/notifications/recipientEmail', () => ({
  resolveRecipientEmail: vi.fn(async () => ({ email: 'seller@example.org', displayName: 'Sam' })),
}));

const USER = 'user-seller';
const line = {
  text: 'Anna says they paid CHF 20 for Sourdough loaf with Twint',
  detail: null,
  label: 'It arrived',
  href: '/requests',
};
const send = (type: string) =>
  new NotificationEmailService().sendNotificationEmail({
    userId: USER,
    type,
    data: { title: line.text, lines: [line], listUrl: '/dashboard#dashboard-needs-you' },
  });

let db: MemoryDb;
beforeEach(() => {
  db = new MemoryDb();
  state.db = db;
  vi.mocked(sendEmail).mockClear();
  vi.mocked(resolveRecipientEmail).mockClear();
});

describe('the person’s switches decide', () => {
  it('sends when the person never changed anything, with the link to the action', async () => {
    expect(await send(NEEDS_YOU_EMAIL.waiting)).toEqual({ sent: true });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const mail = vi.mocked(sendEmail).mock.calls[0][0] as {
      to: string;
      subject: string;
      html: string;
      text: string;
    };
    expect(mail.to).toBe('seller@example.org');
    expect(mail.subject).toBe(line.text);
    expect(mail.html).toContain('/requests"');
    expect(mail.text).toContain('It arrived: ');
    expect(mail.text).toContain('/settings/notifications');
  });

  it('sends nothing about money once "Payments & orders" is off', async () => {
    db.tables.notification_preferences = [{ user_id: USER, economic_emails: false }];
    expect((await send(NEEDS_YOU_EMAIL.waiting)).sent).toBe(false);
    expect(sendEmail).not.toHaveBeenCalled();
    // Reading the address is not even tried for somebody who said no.
    expect(resolveRecipientEmail).not.toHaveBeenCalled();
  });

  it('keeps a message under "Social" and a date under "Progress & digests"', async () => {
    db.tables.notification_preferences = [
      { user_id: USER, economic_emails: true, social_emails: false, progress_emails: false },
    ];
    expect((await send(NEEDS_YOU_EMAIL.reply)).sent).toBe(false);
    expect((await send(NEEDS_YOU_EMAIL.comingUp)).sent).toBe(false);
    expect((await send(NEEDS_YOU_EMAIL.waiting)).sent).toBe(true);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it('honours a switch for this one kind of email', async () => {
    db.tables.notification_preferences = [
      { user_id: USER, economic_emails: true, type_overrides: { needs_you: false } },
    ];
    expect((await send(NEEDS_YOU_EMAIL.waiting)).sent).toBe(false);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('writes to nobody without a registered address', async () => {
    vi.mocked(resolveRecipientEmail).mockResolvedValueOnce(null as never);
    expect((await send(NEEDS_YOU_EMAIL.waiting)).sent).toBe(false);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('stops at the cap when something goes wrong and many are asked for', async () => {
    const cap = NOTIFICATION_CONFIG[NEEDS_YOU_EMAIL.waiting].frequencyCap?.maxPerHour ?? 0;
    expect(cap).toBeGreaterThan(0);
    for (let i = 0; i < cap + 3; i += 1) {
      await send(NEEDS_YOU_EMAIL.waiting);
    }
    expect(sendEmail).toHaveBeenCalledTimes(cap);
  });
});

describe('the three emails', () => {
  it('can each be switched off, and none is transactional', () => {
    for (const type of Object.values(NEEDS_YOU_EMAIL)) {
      expect(NOTIFICATION_CONFIG[type]).toMatchObject({ emailEnabled: true, canOptOut: true });
      expect(NOTIFICATION_CONFIG[type].category).not.toBe('transactional');
    }
  });

  it('sorts every kind under the switch it belongs to', () => {
    expect(emailTypeOf('claim')).toBe('needs_you');
    expect(emailTypeOf('order')).toBe('needs_you');
    expect(emailTypeOf('booking_request')).toBe('needs_you');
    expect(emailTypeOf('message')).toBe('needs_reply');
    expect(emailTypeOf('event')).toBe('coming_up');
    expect(emailTypeOf('ticket')).toBe('coming_up');
    expect(emailTypeOf('booking')).toBe('coming_up');
  });

  it('escapes what people typed, and links every line when there are several', () => {
    const mail = needsYouTemplate({
      displayName: 'Sam <b>',
      title: 'Two things',
      lines: [
        {
          text: '<script>alert(1)</script> says they paid',
          detail: null,
          label: 'It arrived',
          href: '/requests',
        },
        {
          text: 'Reply to Ben',
          detail: 'since yesterday',
          label: 'Reply',
          href: '/messages?id=c-1',
        },
      ],
      again: false,
      comingUp: false,
      appUrl: 'https://example.org',
      listUrl: '/dashboard#dashboard-needs-you',
      unsubscribeUrl: 'https://example.org/settings/notifications',
    });
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
    expect(mail.html).toContain('href="https://example.org/requests"');
    expect(mail.html).toContain('href="https://example.org/messages?id=c-1"');
    expect(mail.html).toContain('https://example.org/dashboard#dashboard-needs-you');
    expect(mail.text).toContain('Reply: https://example.org/messages?id=c-1');
  });
});

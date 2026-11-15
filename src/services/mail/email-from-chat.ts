/**
 * "Email me this": a bot's answer sent to the person's own inbox, in code.
 *
 * The owner, 2026-11-15, in Diplodoctor: "can you send an email to <his own
 * address> explaining this concept" — "I'm not able to send emails." No bot
 * on OrangeCat had a hand for it. A model cannot be trusted to call one
 * either (the weakest on the chain never would), so, like the calendar
 * write, the person's own words decide and the sending happens here:
 * for every bot, OrangeCat's own and the fleet's, whatever model answers.
 *
 * Only to the person's own account address for now. Mail to anyone else
 * goes out in their name and needs their explicit yes first; until there
 * is a confirm step, that is said plainly instead of done.
 */
import { SITE_URL } from '@/config/brand';
import { isEmailConfigured, sendEmail } from '@/lib/email/client';
import { resolveRecipientEmail } from '@/services/notifications/recipientEmail';

export interface EmailIntent {
  /** 'self' = the person's own address (said as "me", or typed). */
  to: 'self' | string;
  /** What to send: the answer before this message, or the one about to be written. */
  about: 'previous' | 'answer';
}

const ADDRESS = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
/** An instruction to mail something, in English or German. */
const ASK =
  /\b(e-?mail|mail|send|schick|sende)\b[^.?!]{0,60}\b(me|myself|to\b|mir|an\b|per (e-?)?mail)|\b(e-?mail|mail)\b[^.?!]{0,20}@/i;
/** It points back at what was just said. */
const ABOVE =
  /\b(this|that|it|the above|your answer|the answer|this concept|the explanation|explaining this|explain this|das|dies|diese[ns]?|es)\b/i;
/** It names its own topic instead ("a summary of what CRP means"). */
const OWN_TOPIC =
  /\b(about|summary|summari[sz]e|explaining|on how|of what|über|zusammenfassung)\b\s+\w+/i;

/** What the message asks to have mailed, or null. Pure. */
export function emailIntent(message: string): EmailIntent | null {
  const text = message.slice(0, 400);
  if (!ASK.test(text)) {
    return null;
  }
  const address = ADDRESS.exec(text)?.[0] ?? null;
  const toSelf = /\b(me|myself|mir)\b/i.test(text);
  if (!address && !toSelf) {
    return null;
  }
  const pointsBack = ABOVE.test(text.replace(ADDRESS, ' '));
  const namesTopic = OWN_TOPIC.test(text.replace(ADDRESS, ' '));
  return {
    to: address ?? 'self',
    about: pointsBack && !(namesTopic && !/\b(this|that)\b/i.test(text)) ? 'previous' : 'answer',
  };
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export type EmailOutcome = { sent: true; to: string } | { sent: false; reason: string };

/**
 * Send `body` to the person's own address. Another address is refused with
 * a plain reason unless it is their own one. Never throws.
 */
export async function emailToSelf(
  userId: string,
  intent: EmailIntent,
  mail: { subject: string; body: string; botName: string }
): Promise<EmailOutcome> {
  try {
    if (!isEmailConfigured()) {
      return { sent: false, reason: 'Email is not set up on OrangeCat just now.' };
    }
    const own = await resolveRecipientEmail(userId);
    if (!own?.email) {
      return {
        sent: false,
        reason: 'Your account has no email address yet. Add one in Settings, then ask again.',
      };
    }
    if (intent.to !== 'self' && intent.to.toLowerCase() !== own.email.toLowerCase()) {
      return {
        sent: false,
        reason: `I can send this to your own address now, but not to ${intent.to} yet: mail to someone else goes out in your name, and that needs a confirm step OrangeCat does not have yet. Say "email it to me" and forward it.`,
      };
    }
    const footer = `Sent by ${mail.botName} on OrangeCat because you asked. ${SITE_URL.replace(/\/$/, '')}`;
    const result = await sendEmail({
      to: own.email,
      subject: mail.subject.slice(0, 140),
      text: `${mail.body}\n\n—\n${footer}`,
      html: `<div style="font-family:system-ui,sans-serif;line-height:1.5">${escapeHtml(mail.body)
        .split(/\n{2,}/)
        .map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`)
        .join('')}<hr><p style="color:#666;font-size:13px">${escapeHtml(footer)}</p></div>`,
    });
    return result.sent
      ? { sent: true, to: own.email }
      : { sent: false, reason: 'The email could not be sent just now. Try again in a moment.' };
  } catch {
    return { sent: false, reason: 'The email could not be sent just now. Try again in a moment.' };
  }
}

/** The subject: the question that was answered, or the bot's name. Pure. */
export function emailSubject(question: string | null | undefined, botName: string): string {
  const q = (question ?? '').replace(/\s+/g, ' ').trim();
  return q ? (q.length > 100 ? `${q.slice(0, 99)}…` : q) : `From ${botName}`;
}

/** The sentence the person sees after an attempt. Pure. */
export function emailReply(outcome: EmailOutcome): string {
  return outcome.sent ? `Sent to ${outcome.to}. Check your inbox.` : outcome.reason;
}

type Turn = { role: 'user' | 'assistant'; content: string };

/** What OrangeCat tells the bot when it is to write the content and OrangeCat mails it. */
export const WRITE_FOR_EMAIL_NOTE =
  '(OrangeCat will email your answer to this person itself. Write only the content to send; do not say you cannot send email.)';

/**
 * One bot turn with "email me this" handled in code, for any bot that is
 * reached as a list of turns. `ask` gets the turns (the last one annotated
 * when the bot is to write the content) and returns its answer text.
 * Returns null when the message is not such an ask: the caller goes on as
 * usual.
 */
export async function answerWithEmail(
  userId: string,
  botName: string,
  turns: readonly Turn[],
  ask: (turns: Turn[]) => Promise<string | null>
): Promise<{ text: string } | null> {
  const last = turns.at(-1);
  if (!last || last.role !== 'user') {
    return null;
  }
  const intent = emailIntent(last.content);
  if (!intent) {
    return null;
  }
  const before = turns.slice(0, -1);
  const lastAnswerAt = before.map(t => t.role).lastIndexOf('assistant');
  if (intent.about === 'previous' && lastAnswerAt >= 0) {
    const question = before
      .slice(0, lastAnswerAt)
      .reverse()
      .find(t => t.role === 'user');
    const outcome = await emailToSelf(userId, intent, {
      subject: emailSubject(question?.content, botName),
      body: before[lastAnswerAt].content,
      botName,
    });
    return { text: emailReply(outcome) };
  }
  const written = await ask([
    ...before,
    { role: 'user', content: `${last.content}\n\n${WRITE_FOR_EMAIL_NOTE}` },
  ]);
  if (!written) {
    return null;
  }
  const outcome = await emailToSelf(userId, intent, {
    subject: emailSubject(last.content, botName),
    body: written,
    botName,
  });
  return { text: `${written}\n\n${emailReply(outcome)}` };
}

export type CatEmailStep =
  | { kind: 'done'; block: string; evidence: string[]; reply: string }
  | { kind: 'write'; block: string; intent: EmailIntent };

/**
 * The Cat's version, before its model is asked: "email me that" is sent now
 * and the model is told it was (so it cannot say it is unable to); "email me
 * a summary of X" leaves the writing to the model and the mailing to the end
 * of the turn (`kind: 'write'`). Null when the message is not such an ask.
 */
export async function catEmailStep(
  userId: string,
  message: string,
  history: ReadonlyArray<{ role: string; content: unknown }>
): Promise<CatEmailStep | null> {
  const intent = emailIntent(message);
  if (!intent) {
    return null;
  }
  const turns = history.filter(
    (t): t is Turn => (t.role === 'user' || t.role === 'assistant') && typeof t.content === 'string'
  );
  const lastAnswerAt = turns.map(t => t.role).lastIndexOf('assistant');
  if (intent.about === 'previous' && lastAnswerAt >= 0) {
    const question = turns
      .slice(0, lastAnswerAt)
      .reverse()
      .find(t => t.role === 'user');
    const outcome = await emailToSelf(userId, intent, {
      subject: emailSubject(question?.content, 'the Cat'),
      body: turns[lastAnswerAt].content,
      botName: 'the Cat',
    });
    const reply = emailReply(outcome);
    return {
      kind: 'done',
      reply,
      evidence: [reply],
      block: [
        '## Done just now, for this message',
        outcome.sent
          ? `Your previous answer was emailed to their own address (${outcome.to}).`
          : `Your previous answer was NOT emailed: ${outcome.reason}`,
        'Say so in one short sentence. Do not say you cannot send email: OrangeCat sends it.',
      ].join('\n\n'),
    };
  }
  return {
    kind: 'write',
    intent,
    block: `## Email\n${WRITE_FOR_EMAIL_NOTE} It goes to their own address when you finish; end with nothing about sending.`,
  };
}

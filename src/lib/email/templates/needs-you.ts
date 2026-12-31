/**
 * What waits for a person, by mail: the same lines Home shows, each with the
 * link to where it is settled. The words come from the needs-you list
 * (src/domain/needs-you); this only renders them.
 */

import { NEEDS_YOU_COPY } from '@/config/needs-you';
import { ROUTES } from '@/config/routes';
import { escapeHtml, renderEmail } from './layout';

export interface NeedsYouMailLine {
  text: string;
  detail: string | null;
  label: string;
  /** A path on this site, or a whole address. */
  href: string;
}

export function needsYouTemplate(data: {
  displayName: string;
  /** The subject: the first line, and how many more. */
  title: string;
  lines: NeedsYouMailLine[];
  /** A reminder of something already told once. */
  again: boolean;
  /** Dates ahead, not people waiting. */
  comingUp: boolean;
  appUrl: string;
  listUrl: string;
  unsubscribeUrl: string;
}): { subject: string; html: string; text: string } {
  const whole = (href: string) => (href.startsWith('http') ? href : `${data.appUrl}${href}`);
  const copy = NEEDS_YOU_COPY.mail;
  const intro = data.comingUp
    ? copy.comingUpIntro
    : data.again
      ? copy.again
      : copy.intro(data.lines.length);
  const one = data.lines.length === 1 ? data.lines[0] : null;
  const rowsHtml = data.lines
    .map(
      line =>
        `<p><strong>${escapeHtml(line.text)}</strong>${
          line.detail ? `<br>${escapeHtml(line.detail)}` : ''
        }${
          one ? '' : `<br><a href="${escapeHtml(whole(line.href))}">${escapeHtml(line.label)}</a>`
        }</p>`
    )
    .join('');
  const rowsText = data.lines
    .map(line =>
      [
        `- ${line.text}`,
        line.detail ? `  ${line.detail}` : '',
        one ? '' : `  ${line.label}: ${whole(line.href)}`,
      ]
        .filter(Boolean)
        .join('\n')
    )
    .join('\n');
  const why = data.comingUp ? copy.whyComingUp : copy.why;
  return renderEmail(
    {
      subject: data.title,
      preheader: one?.detail ?? intro,
      heading: data.title,
      bodyHtml: `<p>Hi ${escapeHtml(data.displayName)},</p><p>${escapeHtml(intro)}</p>${rowsHtml}<p>${escapeHtml(why)}</p>`,
      bodyText: `Hi ${data.displayName},\n\n${intro}\n\n${rowsText}\n\n${why}`,
      ctaText: one ? one.label : copy.ctaAll,
      ctaUrl: whole(one ? one.href : data.listUrl),
    },
    data.unsubscribeUrl
  );
}

/** The email from what the notification email service hands over (untyped data), or null without lines. */
export function needsYouEmail(
  data: Record<string, unknown>,
  frame: { displayName: string; comingUp: boolean; appUrl: string; unsubscribeUrl: string }
): { subject: string; html: string; text: string } | null {
  const lines = mailLinesOf(data.lines);
  if (lines.length === 0) {
    return null;
  }
  return needsYouTemplate({
    ...frame,
    title: typeof data.title === 'string' && data.title ? data.title : lines[0].text,
    lines,
    again: data.again === true,
    listUrl: typeof data.listUrl === 'string' ? data.listUrl : ROUTES.DASHBOARD.HOME,
  });
}

function mailLinesOf(value: unknown): NeedsYouMailLine[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap(entry => {
    const line = entry as Partial<NeedsYouMailLine> | null;
    return line && typeof line.text === 'string' && typeof line.href === 'string'
      ? [
          {
            text: line.text,
            detail: typeof line.detail === 'string' ? line.detail : null,
            label: typeof line.label === 'string' ? line.label : NEEDS_YOU_COPY.mail.cta,
            href: line.href,
          },
        ]
      : [];
  });
}

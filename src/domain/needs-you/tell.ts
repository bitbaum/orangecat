/**
 * Telling a person outside the app that somebody waits for them.
 *
 * Which items are told, and when, is NEEDS_YOU_TELL and NEEDS_YOU_BEFORE in
 * the config. This file decides whether a step is due (`dueStep`, pure) and
 * sends it once:
 *
 *  - Each step of each item is written to needs_you_told BEFORE anything is
 *    sent. The table's primary key refuses a second row, so a step is never
 *    sent twice, also when two runs overlap. A crash in between loses one
 *    message and never doubles it.
 *  - Only what began to wait after telling was switched on (needs_you_start)
 *    is told. The backlog of release day stays on the list, unmailed.
 *  - The email goes through the notification email service: the person's
 *    preferences, the frequency cap and their registered address decide. One
 *    email per person per run, however many items came due.
 *  - Nobody without an account is written to: an item belongs to an account.
 *
 * No model is asked, and nothing is posted or paid.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import type { InAppNotificationType } from '@/config/notification-types';
import {
  NEEDS_YOU_BEFORE,
  NEEDS_YOU_COPY,
  NEEDS_YOU_TELL,
  emailTypeOf,
  type NeedsYouKind,
  type TellStep,
} from '@/config/needs-you';
import { ROUTES } from '@/config/routes';
import { NotificationService } from '@/lib/services/notifications';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { fromTable } from '@/lib/supabase/untyped';
import { NotificationEmailService } from '@/services/notifications/emailService';
import { logger } from '@/utils/logger';
import { needsYou } from './read';
import { tellingStartedAt } from './start';
import { peopleToLookAt } from './tell-candidates';
import type { NeedsYouItem } from './types';

const LOG_SOURCE = 'NeedsYouTell';

/** The kinds that are ever told outside the app. */
export const TOLD_KINDS: readonly NeedsYouKind[] = [
  ...(Object.keys(NEEDS_YOU_TELL) as NeedsYouKind[]),
  'event',
  'ticket',
  'booking',
];

const BEFORE_KINDS: ReadonlySet<NeedsYouKind> = new Set<NeedsYouKind>([
  'event',
  'ticket',
  'booking',
]);

export interface DueStep {
  step: TellStep;
  /** Also a row in the bell, and so a push. */
  bell: boolean;
  /** Also an email, when the person's preferences allow it. */
  mail: boolean;
}

/**
 * The step of `item` that is due at `now`, or null. Pure.
 *
 * `startedAt` is when telling was switched on. Something that was already
 * waiting then, or whose moment to be reminded had already passed, is not
 * told at all.
 */
export function dueStep(item: NeedsYouItem, now: Date, startedAt: Date): DueStep | null {
  const t = now.getTime();
  if (BEFORE_KINDS.has(item.kind)) {
    const at = item.at ? new Date(item.at).getTime() : NaN;
    if (!Number.isFinite(at) || at <= t) {
      return null;
    }
    const before = at - t;
    if (before <= NEEDS_YOU_BEFORE.soonMs) {
      return at - NEEDS_YOU_BEFORE.soonMs >= startedAt.getTime()
        ? { step: 'soon', bell: true, mail: false }
        : null;
    }
    if (before <= NEEDS_YOU_BEFORE.dayMs) {
      return at - NEEDS_YOU_BEFORE.dayMs >= startedAt.getTime()
        ? { step: 'day', bell: true, mail: true }
        : null;
    }
    return null;
  }
  const plan = NEEDS_YOU_TELL[item.kind];
  const since = new Date(item.since).getTime();
  if (!plan || !Number.isFinite(since) || since < startedAt.getTime()) {
    return null;
  }
  const waited = t - since;
  if (plan.again && waited >= plan.again.afterMs) {
    return { step: 'again', bell: plan.again.bell, mail: true };
  }
  if (waited >= plan.first.afterMs) {
    return { step: 'first', bell: plan.first.bell, mail: true };
  }
  return null;
}

/**
 * Take the step for this run. True when this run may send it; false when it
 * was already taken (by an earlier run or one running now) or could not be
 * recorded, and then nothing is sent.
 */
async function claimStep(
  admin: AnySupabaseClient,
  userId: string,
  itemKey: string,
  step: TellStep
): Promise<boolean> {
  const { error } = (await fromTable(admin, DATABASE_TABLES.NEEDS_YOU_TOLD).insert({
    user_id: userId,
    item_key: itemKey,
    step,
  })) as { error: { code?: string; message?: string } | null };
  if (error && error.code !== '23505') {
    logger.warn('could not record a told step', { userId, itemKey, step, error }, LOG_SOURCE);
  }
  return !error;
}

/** Which bell type a kind's row is: it decides the bell's filter, nothing else. */
const BELL_TYPE: Partial<Record<NeedsYouKind, InAppNotificationType>> = {
  claim: 'payment',
  order: 'payment',
  booking_request: 'booking_request',
  booking: 'booking_update',
  event: 'ticket',
  ticket: 'ticket',
};

interface Taken {
  item: NeedsYouItem;
  due: DueStep;
}

const wordsOf = ({ item, due }: Taken): string =>
  due.step === 'again' ? NEEDS_YOU_COPY.again(item.text) : item.text;

async function ringBell(
  notifications: NotificationService,
  userId: string,
  taken: Taken
): Promise<void> {
  const type = BELL_TYPE[taken.item.kind];
  if (!type) {
    return;
  }
  await notifications.createNotification({
    recipientUserId: userId,
    type,
    title: wordsOf(taken),
    message: taken.item.detail ?? taken.item.action.label,
    actionUrl: taken.item.action.href,
    // The key is how the bell knows this row already counts the item.
    metadata: { needs_key: taken.item.key, step: taken.due.step, kind: 'needs_you' },
  });
}

/** One email for everything that came due for this person in this run. */
async function mail(
  emails: NotificationEmailService,
  userId: string,
  type: string,
  taken: Taken[]
): Promise<boolean> {
  if (taken.length === 0) {
    return false;
  }
  const result = await emails.sendNotificationEmail({
    userId,
    type,
    data: {
      title: NEEDS_YOU_COPY.mail.subject(wordsOf(taken[0]), taken.length - 1),
      again: taken.every(t => t.due.step === 'again'),
      lines: taken.map(t => ({
        text: t.item.text,
        detail: t.item.detail ?? null,
        label: t.item.action.label,
        href: t.item.action.href,
      })),
      listUrl: `${ROUTES.DASHBOARD.HOME}#dashboard-needs-you`,
    },
  });
  return result.sent;
}

export interface TellResult {
  /** People looked at. */
  people: number;
  /** Steps taken in this run (each is recorded, whatever happened after). */
  steps: number;
  emails: number;
  bells: number;
  /** People not reached before the time ran out; the next run takes them. */
  deferred: number;
  /** Why nothing was done, when nothing was. */
  note?: string;
}

/** How long one run may take: the timer's request gives up at two minutes. */
export const TELL_RUN_BUDGET_MS = 50_000;
/** People per run. The rest are taken by the next run, ten minutes later. */
export const TELL_RUN_PEOPLE = 200;

/** Tell one person what came due. Never throws: a failure is logged and the run goes on. */
export async function tellOne(
  admin: AnySupabaseClient,
  userId: string,
  now: Date,
  startedAt: Date,
  services: { notifications: NotificationService; emails: NotificationEmailService }
): Promise<{ steps: number; emails: number; bells: number }> {
  const done = { steps: 0, emails: 0, bells: 0 };
  try {
    const items = await needsYou(admin, userId, { kinds: TOLD_KINDS, now });
    const taken: Taken[] = [];
    for (const item of items) {
      const due = dueStep(item, now, startedAt);
      if (due && (await claimStep(admin, userId, item.key, due.step))) {
        taken.push({ item, due });
      }
    }
    done.steps = taken.length;
    for (const one of taken.filter(t => t.due.bell)) {
      await ringBell(services.notifications, userId, one);
      done.bells += 1;
    }
    // One email per kind of switch the person has, however many items came due.
    const byType = new Map<string, Taken[]>();
    for (const one of taken.filter(t => t.due.mail)) {
      const type = emailTypeOf(one.item.kind);
      byType.set(type, [...(byType.get(type) ?? []), one]);
    }
    for (const [type, lines] of byType) {
      if (await mail(services.emails, userId, type, lines)) {
        done.emails += 1;
      }
    }
  } catch (error) {
    logger.error('telling one person failed', { userId, error }, LOG_SOURCE);
  }
  return done;
}

/** One run of the timer. `admin` is the service-role client. */
export async function runNeedsYouTelling(
  admin: AnySupabaseClient,
  now: Date = new Date(),
  budgetMs: number = TELL_RUN_BUDGET_MS
): Promise<TellResult> {
  const result: TellResult = { people: 0, steps: 0, emails: 0, bells: 0, deferred: 0 };
  const startedAt = await tellingStartedAt(admin);
  if (!startedAt) {
    // Without the moment telling began, the backlog cannot be told from news.
    return { ...result, note: 'telling has no start: nothing is sent' };
  }
  const deadline = Date.now() + budgetMs;
  const people = await peopleToLookAt(admin, now, startedAt, TELL_RUN_PEOPLE);
  const services = {
    notifications: new NotificationService(admin),
    emails: new NotificationEmailService(),
  };
  for (let i = 0; i < people.length; i += 1) {
    if (Date.now() >= deadline) {
      result.deferred = people.length - i;
      break;
    }
    const done = await tellOne(admin, people[i], now, startedAt, services);
    result.people += 1;
    result.steps += done.steps;
    result.emails += done.emails;
    result.bells += done.bells;
  }
  return result;
}

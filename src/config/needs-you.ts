/**
 * "Needs you": the one list of what waits for a person, and its words.
 *
 * What belongs on it, in which order, and how long before a person is told
 * outside the app. The list itself is read by src/domain/needs-you, from
 * stored data only: nothing here or there asks a model.
 */

/** Everything that can be on the list. The order of this list is the order on the page. */
export const NEEDS_YOU_KINDS = [
  // Somebody else is waiting, or money is.
  'claim',
  'order',
  'booking_request',
  'message',
  'question',
  // It has a time.
  'event',
  'ticket',
  'booking',
  // Yours, when you get to it.
  'source',
  'match',
  'draft',
  // The Cat's offers that bring money. Each only opens a page or a draft.
  'no_way_to_pay',
  'no_picture',
  'quiet',
  'backers',
  'event_over',
] as const;

export type NeedsYouKind = (typeof NEEDS_YOU_KINDS)[number];

/** waiting: somebody waits for this person. soon: it has a time. yours: nobody else is held up. offer: an idea. */
export type NeedsYouGroup = 'waiting' | 'soon' | 'yours' | 'offer';

export const NEEDS_YOU_GROUP: Record<NeedsYouKind, NeedsYouGroup> = {
  claim: 'waiting',
  order: 'waiting',
  booking_request: 'waiting',
  message: 'waiting',
  question: 'waiting',
  event: 'soon',
  ticket: 'soon',
  booking: 'soon',
  source: 'yours',
  match: 'yours',
  draft: 'yours',
  no_way_to_pay: 'offer',
  no_picture: 'offer',
  quiet: 'offer',
  backers: 'offer',
  event_over: 'offer',
};

/**
 * Counted on the bell: money or a buyer is waiting and nothing else counts it.
 * Messages have their own number beside the bell, and the Cat's questions
 * have theirs on the Cat.
 */
export const NEEDS_YOU_BELL_KINDS: ReadonlySet<NeedsYouKind> = new Set<NeedsYouKind>([
  'claim',
  'order',
  'booking_request',
]);

/** More than this is not a list anybody works through. */
export const NEEDS_YOU_MAX = 30;
/** Rows read per source: one seller with forty claims still gets a page that loads. */
export const NEEDS_YOU_PER_KIND = 20;
/** Offers shown at once: past two, ideas become wallpaper. */
export const NEEDS_YOU_OFFERS_SHOWN = 2;

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export const NEEDS_YOU_TIMES = {
  /** An event or a booking is on the list this long before it starts. */
  soonAheadMs: 2 * DAY,
  /** A draft nobody touched for this long is raised (the same wait as the Cat's suggestion had). */
  draftUntouchedMs: 3 * DAY,
  /** A draft untouched for longer than this was put away: it is not raised any more. */
  draftPutAwayMs: 30 * DAY,
  /** A match that old is not news any more. */
  matchFreshMs: 30 * DAY,
  /** Live this long with nothing coming in: offer to send its link to someone. */
  quietAfterMs: 3 * DAY,
  /** Backers heard nothing for this long. */
  backersQuietMs: 7 * DAY,
  /** An event that ended longer ago than this is no longer raised. */
  eventOverForMs: 30 * DAY,
  /** The morning message names a waiting thing for this long; after that it is on Home only. */
  morningForMs: 3 * DAY,
  /** A project's source is read again at most this often (no model is asked). */
  sourceRereadMs: DAY,
} as const;

/**
 * Telling outside the app: an email, and a push where the person switched it
 * on. One row per kind that is told at all. `first` and `again` are counted
 * from the moment the item began to wait; `bell` says whether that step also
 * writes a row for the bell (and so a push). A claim, a message and a booking
 * request already rang the bell when they happened, so their first step is
 * the email alone.
 *
 * Every step is sent once per item (the ledger, needs_you_told), and after
 * `again` nothing more is sent about that item.
 */
export interface TellPlan {
  first: { afterMs: number; bell: boolean };
  again: { afterMs: number; bell: boolean } | null;
}

export const NEEDS_YOU_TELL: Partial<Record<NeedsYouKind, TellPlan>> = {
  claim: { first: { afterMs: 0, bell: false }, again: { afterMs: DAY, bell: true } },
  message: { first: { afterMs: 3 * HOUR, bell: false }, again: { afterMs: 2 * DAY, bell: false } },
  // The request itself was mailed when it was made: one reminder, a day later.
  booking_request: { first: { afterMs: DAY, bell: true }, again: null },
  // The sale was mailed when it was paid.
  order: { first: { afterMs: 2 * DAY, bell: true }, again: { afterMs: 5 * DAY, bell: true } },
};

/** Before an event or a booking: the day before by email, bell and push; shortly before, bell and push only. */
export const NEEDS_YOU_BEFORE = {
  dayMs: DAY,
  soonMs: 2 * HOUR,
} as const;

export type TellStep = 'first' | 'again' | 'day' | 'soon';

/**
 * The email types of this list in NOTIFICATION_CONFIG. Each sits under the
 * switch a person already has: money under "Payments & orders", a message
 * under "Social", a date under "Progress & digests".
 */
export const NEEDS_YOU_EMAIL = {
  waiting: 'needs_you',
  reply: 'needs_reply',
  comingUp: 'coming_up',
} as const;

/** Which email a kind is told by. */
export function emailTypeOf(kind: NeedsYouKind): string {
  if (kind === 'message') {
    return NEEDS_YOU_EMAIL.reply;
  }
  return kind === 'event' || kind === 'ticket' || kind === 'booking'
    ? NEEDS_YOU_EMAIL.comingUp
    : NEEDS_YOU_EMAIL.waiting;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export const NEEDS_YOU_COPY = {
  title: 'Needs you',
  /** One calm line when nothing waits. */
  empty: 'Nothing is waiting for you.',
  more: (n: number) => `${n} more`,
  loadFailed: 'What waits for you could not be read.',
  /** The tag on an offer, so an idea is not read as a duty. */
  fromCat: 'Your Cat suggests',
  retry: 'Try again',
  /**
   * The header line on Home. It counts what the list shows, in the list's own
   * two groups: what waits for the person, and the Cat's suggestions. "1 thing
   * needs you" above three rows, two of them suggestions, read as a miscount
   * (seen 2026-12-31).
   */
  headline: (n: number, suggestions = 0) =>
    `${n} ${plural(n, 'thing needs', 'things need')} you` +
    (suggestions > 0
      ? `, and your Cat has ${suggestions} ${plural(suggestions, 'suggestion', 'suggestions')}`
      : ''),
  /** For a screen reader: the second group of the list. */
  suggestions: 'Suggestions from your Cat',
  /** In the bell's panel. */
  bellRow: (n: number) => `${n} ${plural(n, 'thing is', 'things are')} waiting for you`,
  bellOpen: 'Open the list',

  // ── What each thing is ──
  claim: (who: string, amount: string, forWhat: string | null, app: string | null) =>
    `${who} says they paid ${amount}${forWhat ? ` for ${forWhat}` : ''}${app ? ` with ${app}` : ''}`,
  claimSomeone: 'Someone',
  claimABuyer: 'A buyer',
  claimASupporter: 'A supporter',
  order: (title: string, who: string | null) => `${who ?? 'A buyer'} paid for ${title}`,
  orderDetail: 'Not marked as sent yet',
  bookingRequest: (who: string | null, when: string) =>
    `${who ?? 'Someone'} asked to book you for ${when}`,
  message: (who: string) => `Reply to ${who}`,
  questionFrom: (bot: string | null) => (bot ? `${bot} asks` : 'Your Cat asks'),
  eventHost: (title: string, when: string) => `${title} starts ${when}`,
  eventHostDetail: (seats: number) =>
    seats > 0 ? `${seats} on the door list` : 'Nobody on the door list yet',
  ticket: (title: string, when: string) => `${title} starts ${when}`,
  ticketDetail: 'You have a ticket',
  booking: (who: string | null, when: string) => `Booking${who ? ` with ${who}` : ''} ${when}`,
  source: (title: string) => `${title}: its source has changed since you confirmed the page`,
  draft: (title: string, others: number) =>
    others > 0
      ? `${title} and ${others} more ${plural(others, 'draft', 'drafts')} are not published`
      : `${title} is still a draft`,
  noWayToPay: (title: string, others: number) =>
    others > 0
      ? `${title} and ${others} more are live, and nobody can pay you yet`
      : `${title} is live, and nobody can pay you yet`,
  noPicture: (title: string, others: number) =>
    others > 0 ? `${title} and ${others} more have no picture` : `${title} has no picture`,
  quiet: (title: string, days: number) =>
    `${title} has been live for ${days} ${plural(days, 'day', 'days')} and nothing has come in`,
  quietDetail: 'Send its link to someone who would want it',
  backers: (title: string) => `The backers of ${title} have had no news for a week`,
  eventOver: (title: string) => `${title} is over and still open`,

  // ── The one action ──
  act: {
    arrived: 'It arrived',
    notYet: 'Not yet',
    seeOrder: 'See the order',
    answer: 'Answer',
    reply: 'Reply',
    doorList: 'Open the event',
    ticket: 'Your ticket',
    booking: 'Open the booking',
    source: 'Update from source',
    match: 'Look',
    draft: 'Open the draft',
    addWay: 'Add a way to be paid',
    addPicture: 'Add a picture',
    share: 'Open its page',
    draftUpdate: 'Draft an update',
    wrapUp: 'Wrap it up',
  },
  /** The sentence handed to the Cat; the Cat drafts and asks before anything goes out. */
  askCat: {
    backers: (title: string) =>
      `Draft a short update for the backers of "${title}". Show it to me before you post anything.`,
    eventOver: (title: string) =>
      `"${title}" is over. Mark it as finished and draft a thank-you for the guests. Ask me before anything is sent or posted.`,
  },
  done: {
    arrived: 'Marked as arrived.',
    notYet: 'We told them. They can report it again.',
    failed: 'Could not record that. Try again.',
  },

  // ── Told outside the app ──
  mail: {
    subject: (first: string, more: number) => (more > 0 ? `${first} (+${more} more)` : first),
    intro: (n: number) => (n === 1 ? 'This is waiting for you:' : 'These are waiting for you:'),
    again: 'Still waiting:',
    cta: 'Open it',
    ctaAll: 'Open the list',
    comingUpIntro: 'Coming up:',
    why: 'You get this because somebody is waiting for you. You can switch it off in your notification settings.',
    whyComingUp:
      'You get this because it is in your calendar here. You can switch it off in your notification settings.',
  },
  again: (text: string) => `Still waiting: ${text}`,
  /** The morning message's lines. */
  morning: (text: string) => `Waiting for you: ${text}`,
} as const;

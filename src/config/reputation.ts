/**
 * Reputation — Single Source of Truth (ADR-0010)
 *
 * Which products can record a deal, which questions a deal review asks, and the
 * shape a review must have before it reaches `deal_reviews`.
 *
 * Why there are no stars: a five-point scale drifts until everyone sits at 4.8
 * and the number stops meaning anything. A yes/no question asked of every
 * customer ("would you deal with them again?") keeps its meaning at any volume,
 * and "96% of 41 customers" is a fact a reader can weigh.
 *
 * The database enforces the parts that must never be bypassed: one review per
 * side, only by a party, only while the window is open, never edited, answers
 * are booleans. This file decides WHICH booleans, because that is product
 * judgement and changes more often than a migration should.
 */

import { z } from 'zod';

// ==================== DEAL SOURCES ====================

/**
 * Where a deal can come from, as `product.kind`. OrangeCat is the identity
 * root (ADR-0009), so every product's deals land in one `deals` table keyed by
 * OrangeCat actor ids, and one track record follows a person everywhere.
 *
 * `orangecat.order` is written by a database trigger when an order settles.
 * The others are written by their product through the service role.
 */
export const DEAL_SOURCES = [
  { value: 'orangecat.order', product: 'orangecat', label: 'Order on OrangeCat' },
  { value: 'evig.it_hilfe', product: 'evig', label: 'Technician job on evig' },
  { value: 'loki.crew_assignment', product: 'loki', label: 'Paid assignment via Loki' },
] as const;

export type DealSource = (typeof DEAL_SOURCES)[number]['value'];

export const DEAL_SOURCE_VALUES = DEAL_SOURCES.map(s => s.value) as [DealSource, ...DealSource[]];

// ==================== REVIEW QUESTIONS ====================

/**
 * Which side of the deal the reviewer was on. The database derives it from the
 * deal; nobody chooses it.
 */
export const REVIEWER_ROLES = ['customer', 'provider'] as const;
export type ReviewerRole = (typeof REVIEWER_ROLES)[number];

/**
 * The one question every reviewer answers, on both sides. It is what the public
 * track record aggregates, so it must exist in every question set.
 */
export const HEADLINE_QUESTION = 'would_deal_again' as const;

/**
 * Questions per side. `required: false` means the reviewer may leave it out —
 * "did it arrive on time?" has no answer for a deal with no deadline, and a
 * forced answer to a question that does not apply is noise in the record.
 */
export const REVIEW_QUESTIONS = {
  customer: [
    { id: HEADLINE_QUESTION, label: 'Would you deal with them again?', required: true },
    { id: 'as_described', label: 'Was it what they said it would be?', required: false },
    { id: 'on_time', label: 'Did it arrive or happen when they said?', required: false },
    { id: 'communicated', label: 'Did they answer when you needed them?', required: false },
  ],
  provider: [
    { id: HEADLINE_QUESTION, label: 'Would you deal with them again?', required: true },
    { id: 'clear_request', label: 'Were they clear about what they wanted?', required: false },
    { id: 'communicated', label: 'Did they answer when you needed them?', required: false },
  ],
} as const satisfies Record<
  ReviewerRole,
  readonly { id: string; label: string; required: boolean }[]
>;

export const DEAL_REVIEW_LIMITS = {
  MAX_BODY_LENGTH: 5000,
  MAX_REPLY_LENGTH: 2000,
  MAX_REPORT_REASON_LENGTH: 1000,
  /** Public reviews shown on a profile. The database caps it at 20. */
  PUBLIC_REVIEWS_SHOWN: 5,
} as const;

/** The seller's one reply to a public review, and a report about one. */
export const dealReviewReplySchema = z.object({
  body: z.string().trim().min(1).max(DEAL_REVIEW_LIMITS.MAX_REPLY_LENGTH),
});

export const dealReviewReportSchema = z.object({
  reason: z.string().trim().min(1).max(DEAL_REVIEW_LIMITS.MAX_REPORT_REASON_LENGTH),
});

/**
 * The answers a reviewer on `role` may send: only that side's question ids,
 * booleans only, every required question present. Unknown ids are rejected
 * rather than stripped, so a stale client fails loudly instead of losing input.
 */
export function reviewAnswersSchema(role: ReviewerRole) {
  const shape = Object.fromEntries(
    REVIEW_QUESTIONS[role].map(q => [q.id, q.required ? z.boolean() : z.boolean().optional()])
  );
  return z.strictObject(shape);
}

/**
 * A deal review as a person submits it. `role` is what the client believes its
 * side to be; the database derives the real one from the deal and refuses a
 * reviewer who is not a party, so a wrong belief fails rather than misfiles.
 */
export function dealReviewInputSchema(role: ReviewerRole) {
  return z.object({
    deal_id: z.uuid(),
    answers: reviewAnswersSchema(role),
    body: z.string().trim().min(1).max(DEAL_REVIEW_LIMITS.MAX_BODY_LENGTH).optional(),
    /** Put my name on the public review. Default: shown as a verified buyer. */
    show_name: z.boolean().optional(),
  });
}

export type DealReviewInput = z.infer<ReturnType<typeof dealReviewInputSchema>>;

// ==================== COPY ====================

export const DEALS_PAGE = {
  title: 'Your deals',
  lede: 'Everything you bought or sold here, and what each side said about the other. Reviews stay hidden until both of you have written, or the window closes, so neither of you can answer the other.',
  empty:
    'When something you buy or sell is paid, it shows up here and you can review the other side.',
} as const;

/** What each side of a deal is called, from the reader's point of view. */
export const DEAL_ROLE_LABEL: Record<ReviewerRole, string> = {
  customer: 'You bought',
  provider: 'You sold',
};

export const DEAL_STATUS_LABEL = {
  settled: 'Paid',
  completed: 'Completed',
  refunded: 'Refunded',
  cancelled: 'Cancelled',
} as const;

// ==================== NUDGES ====================

/** The notification type every review prompt is sent under. */
export const DEAL_REVIEW_NOTIFICATION_TYPE = 'deal_review';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * When the review-nudges cron asks a side that has not reviewed yet. At most
 * one of each kind per side per deal (deal_review_nudges records them), and
 * the two windows never overlap, so nobody is asked twice in one run.
 *
 *   ask        from 3 days after the deal settled (time for the thing to
 *              arrive) until the last call takes over
 *   last_call  in the final 5 days before the window closes
 */
export const REVIEW_NUDGES = {
  ask: { afterSettledMs: 3 * DAY_MS },
  last_call: { beforeCloseMs: 5 * DAY_MS },
} as const;

export type ReviewNudgeKind = keyof typeof REVIEW_NUDGES;

/** What each nudge says. `who` is the other side's display name. */
export const REVIEW_NUDGE_COPY: Record<
  ReviewNudgeKind,
  (p: { who: string; title: string; role: ReviewerRole }) => { title: string; message: string }
> = {
  ask: ({ who, title, role }) => ({
    title: `How did it go with ${who}?`,
    message: `${role === 'customer' ? 'You bought' : 'You sold'} "${title}". Would you deal with them again? Your answer stays hidden until ${who} has reviewed too.`,
  }),
  last_call: ({ who, title }) => ({
    title: `Last days to review ${who}`,
    message: `The review window for "${title}" closes in a few days. After that, neither of you can add one.`,
  }),
};

/** When several of one person's deals are due in the same run: one message, not many. */
export const REVIEW_NUDGE_BATCH_COPY = (count: number) => ({
  title: `${count} of your deals are waiting for a review`,
  message: `Tell others whether you would deal with them again. Each review stays hidden until the other side has reviewed too.`,
});

/** Sent to the other side the moment one side reviews. Says THAT, never WHAT. */
export const COUNTERPART_REVIEWED_COPY = ({ who, title }: { who: string; title: string }) => ({
  title: `${who} reviewed your deal`,
  message: `${who} has reviewed "${title}". Their review stays hidden until you write yours, or until the window closes.`,
});

/**
 * The label for one question id, whichever side asked it, or null for an id we
 * never asked. Never fall back to the id itself: a key is text the reviewer
 * chose, and printing it would publish words moderation cannot hide.
 */
export function questionLabel(id: string): string | null {
  for (const role of REVIEWER_ROLES) {
    const q = REVIEW_QUESTIONS[role].find(x => x.id === id);
    if (q) {
      return q.label;
    }
  }
  return null;
}

/** A seller's record as shown beside the way to pay (domain/reputation/seller-trust.ts). */
export interface SellerTrust {
  username: string | null;
  deals: number;
  customers: number;
  /** Of the public reviews that answer the headline question, how many said yes. */
  again: { yes: number; of: number };
  /** People who follow the viewer and are followed back. Zero when under three. */
  known: number;
  /** People the viewer follows who signed a public review. */
  named: Array<{ name: string; again: boolean }>;
}

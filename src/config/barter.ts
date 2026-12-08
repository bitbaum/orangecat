/**
 * Barter — two people trade what they have, with no money between them.
 *
 * A maker builds a website for a winery; the winery pays one bottle a month
 * for three years. OrangeCat records the agreement once both sides accept it,
 * and then tracks each thing owed like a payment: due, delivered (the giver
 * says so), confirmed (the receiver says so).
 *
 * Why it is a contract and not an entity: the admission test in
 * entity-registry.ts asks what an entity holds in a wallet and why it is
 * better for holding one. A barter holds nothing — no money moves, by
 * definition — so it is a `contract_type` on public.contracts, the table that
 * already models an agreement between two actors. The schedule of what is
 * owed is public.contract_deliveries (migration 20261208120000).
 *
 * This file is the one place for barter's words, limits and the terms shape.
 * The API validates against `barterTermsSchema`; the form, the list and the
 * detail page read `BARTER_COPY`.
 */

import { z } from 'zod';

export const BARTER_CONTRACT_TYPE = 'barter' as const;

/** How often one side delivers. "once" is a single delivery on the start date. */
export const BARTER_CADENCES = ['once', 'week', 'month'] as const;
export type BarterCadence = (typeof BARTER_CADENCES)[number];

/** Ten years of monthly deliveries; enough for any real agreement, few enough to list. */
export const BARTER_MAX_TIMES = 120;
export const BARTER_WHAT_MAX_LENGTH = 200;
export const BARTER_TITLE_MAX_LENGTH = 120;
export const BARTER_NOTE_MAX_LENGTH = 1000;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2027-01-31.');

/** One side of the trade: what they give, how often, how many times, from when. */
export const barterSideSchema = z
  .object({
    gives: z.string().trim().min(2, 'Say what is given.').max(BARTER_WHAT_MAX_LENGTH),
    every: z.enum(BARTER_CADENCES),
    times: z.number().int().min(1).max(BARTER_MAX_TIMES),
    starts_on: isoDate,
  })
  .refine(side => side.every !== 'once' || side.times === 1, {
    message: 'A one-off is delivered once.',
    path: ['times'],
  });
export type BarterSide = z.infer<typeof barterSideSchema>;

/**
 * The terms as stored in contracts.terms. `a` is the person who proposed it
 * (party A), `b` the person asked (party B).
 */
export const barterTermsSchema = z.object({
  title: z.string().trim().min(2).max(BARTER_TITLE_MAX_LENGTH),
  a: barterSideSchema,
  b: barterSideSchema,
  note: z.string().trim().max(BARTER_NOTE_MAX_LENGTH).optional(),
});
export type BarterTerms = z.infer<typeof barterTermsSchema>;

/** What POST /api/barter takes: the terms, and who they are proposed to. */
export const createBarterSchema = barterTermsSchema.extend({
  with_username: z.string().trim().min(1).max(64),
});
export type CreateBarterInput = z.infer<typeof createBarterSchema>;

export const BARTER_RESPONSES = ['accept', 'decline', 'cancel'] as const;
export type BarterResponse = (typeof BARTER_RESPONSES)[number];
export const barterRespondSchema = z.object({ action: z.enum(BARTER_RESPONSES) });

export const DELIVERY_ACTIONS = ['deliver', 'confirm'] as const;
export type DeliveryAction = (typeof DELIVERY_ACTIONS)[number];
export const deliveryActionSchema = z.object({ action: z.enum(DELIVERY_ACTIONS) });

export type DeliveryStatus = 'due' | 'delivered' | 'confirmed';

export const BARTER_COPY = {
  title: 'Barter',
  subtitle: 'Trade what you make for what they make. No money in between.',
  newTitle: 'Propose a barter',
  newCta: 'Propose a barter',
  empty: {
    title: 'No barters yet',
    body: 'Build a website for a winery and be paid in wine. Both of you agree to the terms; OrangeCat keeps the tally of what was delivered.',
  },
  form: {
    with: 'With',
    withPlaceholder: '@username',
    title: 'What is the trade?',
    titlePlaceholder: 'A website for a bottle of wine a month',
    youGive: 'You give',
    theyGive: 'They give',
    givesPlaceholderYou: 'A website for the winery',
    givesPlaceholderThem: 'One bottle of wine',
    every: 'How often',
    times: 'How many times',
    startsOn: 'First one due',
    note: 'Anything else agreed (optional)',
    submit: 'Send the proposal',
    sending: 'Sending…',
  },
  cadence: {
    once: 'Once',
    week: 'Every week',
    month: 'Every month',
  } satisfies Record<BarterCadence, string>,
  status: {
    proposed: 'Waiting for an answer',
    active: 'Agreed',
    completed: 'Done: everything delivered',
    cancelled: 'Called off',
    draft: 'Draft',
    terminated: 'Ended',
  } as Record<string, string>,
  delivery: {
    due: 'Due',
    delivered: 'Delivered, waiting for confirmation',
    confirmed: 'Confirmed by both',
  } satisfies Record<DeliveryStatus, string>,
  actions: {
    accept: 'Agree to it',
    decline: 'Decline',
    cancel: 'Withdraw',
    deliver: 'Mark delivered',
    confirm: 'Confirm received',
  },
  sides: {
    you: 'You give',
    them: (name: string) => `${name} gives`,
  },
  progress: (done: number, total: number) => `${done} of ${total} confirmed`,
  proposedToYou: (name: string) => `${name} proposed this barter to you.`,
  proposedByYou: (name: string) => `Waiting for ${name} to agree.`,
  notify: {
    proposed: (name: string, title: string) => `${name} proposed a barter: ${title}`,
    accepted: (name: string, title: string) => `${name} agreed to your barter: ${title}`,
    delivered: (name: string, what: string) =>
      `${name} delivered: ${what}. Confirm you received it.`,
  },
} as const;

/**
 * Heidi's plans, sold here: Plus and Max, for 30 days or a year.
 *
 * Heidi's own plans page sends a signed-in person to `/heidi-pass/<plan>` with
 * the number of the order it made for them. The plan starts there by itself
 * when it is paid (src/services/plans). The prices are Heidi's: they are read
 * from it (`HEIDI_PRICES_URL`), and the ones here only stand in for a first
 * visit while Heidi cannot be reached.
 */
export const HEIDI_URL = 'https://fragheidi.ch';
export const HEIDI_PRICES_URL = `${HEIDI_URL}/api/pay/orangecat/plans`;
export const HEIDI_RECEIPT_URL = `${HEIDI_URL}/api/pay/orangecat/receipt`;

export const HEIDI_PLANS = ['plus-month', 'plus-year', 'max-month', 'max-year'] as const;
export type HeidiPlan = (typeof HEIDI_PLANS)[number];

const PLAN_SET = new Set<string>(HEIDI_PLANS);
export const isHeidiPlan = (value: string): value is HeidiPlan => PLAN_SET.has(value);

/** The marker tags of a Heidi plan; parseHeidiPass is their exact inverse. */
export function heidiPassTags(plan: HeidiPlan, days: number): [string, string] {
  return [`heidi-plan:${plan}`, `heidi-days:${days}`];
}

export function parseHeidiPass(tags: unknown): { plan: HeidiPlan; days: number } | null {
  if (!Array.isArray(tags)) {
    return null;
  }
  let plan: HeidiPlan | null = null;
  let days = 0;
  for (const tag of tags) {
    const [, name, value] = /^heidi-(plan|days):([a-z0-9-]+)$/.exec(String(tag).trim()) ?? [];
    if (name === 'plan' && isHeidiPlan(value)) {
      plan = value;
    }
    if (name === 'days' && /^\d{1,4}$/.test(value)) {
      days = Number(value);
    }
  }
  return plan && days > 0 ? { plan, days } : null;
}

export interface HeidiPass {
  plan: HeidiPlan;
  title: string;
  description: string;
  days: number;
  /** In CHF; replaced by Heidi's own price. */
  price: number;
}

const ONCE = 'Paid once. It does not renew by itself.';
const PLUS = 'More answers from Heidi, and dictation whenever you like.';
const MAX = 'Everything in Plus, with the most answers and the strongest model Heidi has.';

export const HEIDI_PASSES: readonly HeidiPass[] = [
  {
    plan: 'plus-month',
    title: 'Heidi Plus, 30 days',
    description: `${PLUS} ${ONCE}`,
    days: 30,
    price: 9,
  },
  {
    plan: 'plus-year',
    title: 'Heidi Plus, 1 year',
    description: `${PLUS} ${ONCE}`,
    days: 365,
    price: 79,
  },
  {
    plan: 'max-month',
    title: 'Heidi Max, 30 days',
    description: `${MAX} ${ONCE}`,
    days: 30,
    price: 15,
  },
  {
    plan: 'max-year',
    title: 'Heidi Max, 1 year',
    description: `${MAX} ${ONCE}`,
    days: 365,
    price: 129,
  },
];

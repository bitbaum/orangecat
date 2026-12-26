/**
 * Products that are a plan in another of our apps: paid here, started there.
 *
 * What makes a product one is its tags and its seller, always read together
 * (`planOf`): these plans are sold by one account.
 */
import { HEIDI_URL, parseHeidiPass } from './heidi-passes';
import { parseLokiPass } from './loki-passes';

/**
 * The account that sells our plans; its wallet and its other ways to be paid
 * receive the money. The account's id, not its handle: a handle can be given
 * up and taken by somebody else.
 */
export const PLAN_SELLER_USER_ID = 'cec88bc9-557f-452b-92f1-e093092fecd6';

export type PlanApp = 'heidi' | 'loki';

export interface PlanProduct {
  app: PlanApp;
  plan: string;
  days: number;
}

export function planOf(tags: unknown, sellerUserId: string | null | undefined): PlanProduct | null {
  if (sellerUserId !== PLAN_SELLER_USER_ID) {
    return null;
  }
  const heidi = parseHeidiPass(tags);
  if (heidi) {
    return { app: 'heidi', ...heidi };
  }
  const loki = parseLokiPass(tags);
  return loki ? { app: 'loki', plan: loki.plan, days: loki.periodDays } : null;
}

/**
 * Where a purchase of this plan has to begin, when it has to begin somewhere:
 * Heidi ties a payment to a person by an order it makes itself. Loki knows its
 * buyers by their account here.
 */
export const planStart = (product: PlanProduct): string | null =>
  product.app === 'heidi' ? `/heidi-pass/${product.plan}` : null;

/** The order somebody came with, kept while they pay. Theirs to read: it is in the address they came by. */
export const PLAN_ORDER_COOKIE = 'plan_order';
export const PLAN_ORDER_COOKIE_DAYS = 7;

export interface PlanOrder {
  app: 'heidi';
  plan: string;
  order: string;
  productId: string;
}

export const isPlanOrderId = (value: string | null | undefined): value is string =>
  /^[\w-]{8,100}$/.test(value ?? '');

export const planOrderCookieValue = (order: PlanOrder): string =>
  [order.app, order.plan, order.order, order.productId].join('.');

/** The order in a `Cookie` header or in `document.cookie`. */
export function planOrderIn(cookies: string | null | undefined): PlanOrder | null {
  const raw = (cookies ?? '')
    .split(';')
    .map(part => part.trim())
    .find(part => part.startsWith(`${PLAN_ORDER_COOKIE}=`))
    ?.slice(PLAN_ORDER_COOKIE.length + 1);
  const [app, plan, order, productId, ...rest] = (raw ?? '').split('.');
  if (app !== 'heidi' || !plan || !isPlanOrderId(order) || !productId || rest.length > 0) {
    return null;
  }
  return { app, plan, order, productId };
}

/** Where the buyer sees their plan start. */
export const planOrderHref = (order: PlanOrder): string =>
  `${HEIDI_URL}/pass/checkout/${encodeURIComponent(order.order)}`;

export const PLAN_COPY = {
  startTitle: 'Choose this plan in Heidi',
  startBody: 'Sign in to Heidi first, so the plan starts for your account. Then you pay here.',
  startAction: 'Open Heidi',
  startsByItself: 'Your plan starts in Heidi by itself once this is paid.',
  open: 'Open Heidi',
  refusal: 'Choose this plan in Heidi first, so it starts for your account.',
} as const;

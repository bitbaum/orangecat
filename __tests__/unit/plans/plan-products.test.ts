/**
 * Which products are a plan of another of our apps, and how a buyer's order
 * gets from that app's button to the payment.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HEIDI_PASSES, heidiPassTags, parseHeidiPass } from '@/config/heidi-passes';
import { LOKI_PASSES } from '@/config/loki-passes';
import {
  PLAN_SELLER_USER_ID,
  planOf,
  planOrderHref,
  planOrderIn,
  planStart,
} from '@/config/plan-products';

const productId = vi.hoisted(() => vi.fn());
vi.mock('@/services/plans/heidi', () => ({ heidiPassProductId: productId }));
import { GET } from '@/app/heidi-pass/[plan]/route';

const PRODUCT = '11111111-1111-4111-8111-111111111111';
const open = (path: string) =>
  GET(new Request(`https://orangecat.ch/heidi-pass/${path}`), {
    params: Promise.resolve({ plan: path.split('?')[0] }),
  });

describe('a plan is its tags and its seller', () => {
  it('reads back what the catalogue writes', () => {
    for (const { plan, days } of HEIDI_PASSES) {
      expect(parseHeidiPass(heidiPassTags(plan, days))).toEqual({ plan, days });
      expect(planOf(heidiPassTags(plan, days), PLAN_SELLER_USER_ID)).toEqual({
        app: 'heidi',
        plan,
        days,
      });
    }
    expect(planOf(LOKI_PASSES[0].tags, PLAN_SELLER_USER_ID)?.app).toBe('loki');
  });

  it('is an ordinary product on another account', () => {
    const stranger = '22222222-2222-4222-8222-222222222222';
    for (const tags of [heidiPassTags('max-year', 365), LOKI_PASSES[2].tags]) {
      expect(planOf(tags, stranger)).toBeNull();
      expect(planOf(tags, null)).toBeNull();
    }
  });

  it('is nothing when the tags do not say a plan and its days', () => {
    for (const tags of [
      null,
      [],
      ['heidi-plan:plus-month'],
      ['heidi-days:30'],
      ['heidi-plan:gold', 'heidi-days:30'],
      ['heidi-plan:plus-month', 'heidi-days:0'],
    ]) {
      expect(planOf(tags, PLAN_SELLER_USER_ID)).toBeNull();
    }
  });

  it('begins in Heidi for a Heidi plan, and here for a Loki one', () => {
    expect(planStart({ app: 'heidi', plan: 'plus-month', days: 30 })).toBe(
      '/heidi-pass/plus-month'
    );
    expect(planStart({ app: 'loki', plan: 'pro', days: 30 })).toBeNull();
  });
});

describe('/heidi-pass/<plan>', () => {
  beforeEach(() => productId.mockReset().mockResolvedValue(PRODUCT));

  it('keeps the order and leads to the product', async () => {
    const res = await open('plus-month?order=hp_abcDEF123-_x');
    expect(res.headers.get('location')).toBe(`/products/${PRODUCT}`);
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toContain('Secure');
    const order = planOrderIn(`theme=dark; ${cookie.split(';')[0]}; other=1`);
    expect(order).toEqual({
      app: 'heidi',
      plan: 'plus-month',
      order: 'hp_abcDEF123-_x',
      productId: PRODUCT,
    });
    expect(planOrderHref(order!)).toBe('https://fragheidi.ch/pass/checkout/hp_abcDEF123-_x');
  });

  it('sends a visitor without an order to choose the plan in Heidi', async () => {
    for (const path of ['max-year', 'max-year?order=', 'max-year?order=a;b=c.d']) {
      const res = await open(path);
      expect(res.headers.get('location')).toBe('https://fragheidi.ch/plans?review=max-year');
      expect(res.headers.get('set-cookie')).toBeNull();
    }
    expect(productId).not.toHaveBeenCalled();
  });

  it('never makes a product for a plan that is not one', async () => {
    expect((await open('gold?order=hp_abcDEF123')).headers.get('location')).toBe(
      'https://fragheidi.ch/plans'
    );
    expect(productId).not.toHaveBeenCalled();
  });
});

it('a cookie that is not an order is none', () => {
  for (const raw of [
    null,
    '',
    'plan_order=',
    'plan_order=heidi.plus-month',
    'plan_order=evil.a.hp_abcDEF123.p',
    'plan_order=heidi.a.short.p',
    'plan_order=heidi.a.hp_abcDEF123.p.q',
  ]) {
    expect(planOrderIn(raw)).toBeNull();
  }
});

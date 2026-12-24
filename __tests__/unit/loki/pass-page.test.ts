/**
 * Where Loki's plan buttons lead. The button used to open a page that did not
 * exist; the rule here is that it always opens one that does.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const productId = vi.hoisted(() => vi.fn());
vi.mock('@/services/loki/passes', () => ({ lokiPassProductId: productId }));

import { GET } from '@/app/loki-pass/[plan]/route';

const open = (plan: string) =>
  GET(new NextRequest(`https://orangecat.ch/loki-pass/${plan}`), {
    params: Promise.resolve({ plan }),
  });

describe('/loki-pass/<plan>', () => {
  beforeEach(() => productId.mockReset());

  it('leads to the product of that plan', async () => {
    productId.mockResolvedValue('11111111-1111-4111-8111-111111111111');
    const res = await open('personal');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/products/11111111-1111-4111-8111-111111111111');
  });

  it('goes back to the prices when the plan is not for sale', async () => {
    productId.mockResolvedValue(null);
    expect((await open('pro')).headers.get('location')).toBe('https://loki.orangecat.ch/pricing');
  });

  it('never looks up a plan that is not one', async () => {
    expect((await open('enterprise')).headers.get('location')).toBe(
      'https://loki.orangecat.ch/pricing'
    );
    expect(productId).not.toHaveBeenCalled();
  });
});

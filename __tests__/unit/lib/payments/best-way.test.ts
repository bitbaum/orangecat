/** Which way to pay is open first: what they used last, what is at home there, then the fewest steps. */
import { BITCOIN_WAY, bestWay } from '@/lib/payments/best-way';
import type { PublicPaymentMethod } from '@/domain/payments/paymentMethodsService';

const row = (
  method: PublicPaymentMethod['method'],
  over: Partial<PublicPaymentMethod> = {}
): PublicPaymentMethod => ({
  id: method,
  method,
  handle: 'x',
  label: null,
  visibility: 'public',
  ...over,
});

describe('bestWay', () => {
  it('is what this device paid with last, wherever it is', () => {
    const ways = [row('paypal'), row('twint'), row('zcash')];
    expect(bestWay(true, ways, { last: 'zcash', zone: 'Europe/Zurich' })).toBe('zcash');
    expect(bestWay(true, ways, { last: BITCOIN_WAY })).toBe(BITCOIN_WAY);
  });

  it('is the local way for somebody new', () => {
    const ways = [row('paypal'), row('twint'), row('pix')];
    expect(bestWay(true, ways, { zone: 'Europe/Zurich' })).toBe('twint');
    expect(bestWay(true, ways, { zone: 'America/Sao_Paulo' })).toBe('pix');
    expect(bestWay(true, ways, { zone: 'Asia/Tokyo' })).toBe('paypal');
  });

  it('puts a way that must be asked for after every way that can be paid now', () => {
    const asked = row('twint', { handle: null, visibility: 'on_request' });
    expect(bestWay(false, [asked, row('cash')], { zone: 'Europe/Zurich' })).toBe('cash');
    expect(bestWay(false, [asked])).toBe('twint');
  });

  it('is a code to scan before a number to copy, and nothing when there is nothing', () => {
    expect(bestWay(false, [row('pix'), row('bank', { holder: { name: 'Anna' } })])).toBe('bank');
    expect(bestWay(true, [])).toBe(BITCOIN_WAY);
    expect(bestWay(false, [])).toBeNull();
  });
});

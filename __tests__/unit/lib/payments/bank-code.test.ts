/**
 * What a banking app reads. The Swiss lines are those of the SIX Implementation
 * Guidelines QR-bill 2.4, table 7: 31 lines, one per element, empty ones kept.
 */
import { bankCode } from '@/lib/payments/bank-code';

const SWISS = 'CH9300762011623852957';
const GERMAN = 'DE89370400440532013000';
const holder = {
  name: 'Anna Muster',
  street: 'Bahnhofstrasse 12a',
  postalCode: '8001',
  town: 'Zürich',
};
const chf = (value: number) => ({ value, currency: 'CHF' });

describe('a Swiss account', () => {
  it('writes every line in its place', () => {
    const code = bankCode({ iban: SWISS, holder, amount: chf(20), message: 'Test\npizza 🍕' });
    expect(code?.swiss).toBe(true);
    expect(code?.data.split('\n')).toEqual([
      ...['SPC', '0200', '1', SWISS],
      ...['S', 'Anna Muster', 'Bahnhofstrasse', '12a', '8001', 'Zürich', 'CH'],
      ...['', '', '', '', '', '', ''],
      ...['20.00', 'CHF'],
      ...['', '', '', '', '', '', ''],
      ...['NON', '', 'Test pizza', 'EPD'],
    ]);
    expect(code?.data.split('\n')).toHaveLength(31);
  });

  it('leaves the amount open rather than writing one in another currency', () => {
    const code = bankCode({
      iban: SWISS,
      holder,
      amount: { value: 20, currency: 'USD' },
      message: 'x',
    });
    expect(code?.amount).toBeNull();
    expect(code?.data.split('\n').slice(18, 20)).toEqual(['', 'CHF']);
  });

  it('makes none without the address, and none for an account that needs a reference', () => {
    expect(
      bankCode({ iban: SWISS, holder: { name: 'Anna' }, amount: null, message: '' })
    ).toBeNull();
    expect(bankCode({ iban: SWISS, holder: null, amount: null, message: '' })).toBeNull();
    const qrIban = 'CH6431961000004421557';
    expect(bankCode({ iban: qrIban, holder, amount: chf(20), message: '' })).toBeNull();
  });
});

describe('any other account', () => {
  it('needs the name only, and carries euros', () => {
    const code = bankCode({
      iban: GERMAN,
      holder: { name: 'Ben' },
      amount: { value: 7.5, currency: 'EUR' },
      message: 'Roof',
    });
    expect(code).toMatchObject({ swiss: false });
    expect(code?.data.split('\n')).toEqual([
      ...['BCD', '002', '1', 'SCT', '', 'Ben', GERMAN, 'EUR7.50', '', '', 'Roof'],
    ]);
    expect(bankCode({ iban: GERMAN, holder, amount: chf(5), message: '' })?.amount).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { asksBtcPrice, btcPriceText } from '@/services/connectors/btc-price';

describe('the bitcoin price, from the rate source (dogfooded 2026-11-15)', () => {
  it('hears the ask', () => {
    expect(asksBtcPrice('What is the current price of bitcoin in CHF right now?')).toBe(true);
    expect(asksBtcPrice('btc kurs?')).toBe(true);
    expect(asksBtcPrice('how much is 1 bitcoin')).toBe(true);
    expect(asksBtcPrice('Wie viel ist ein Bitcoin wert?')).toBe(true);
    expect(asksBtcPrice('Send 0.001 BTC to Ana')).toBe(false);
    expect(asksBtcPrice('What is Bitcoin?')).toBe(false);
  });

  it('says the numbers, the source and how old they are', () => {
    const now = new Date('2026-11-15T11:00:00Z');
    expect(
      btcPriceText({ CHF: 54795.4, USD: 61002, EUR: 58500 }, now.getTime() - 3 * 60_000, now)
    ).toBe(
      '1 BTC = 54,795 CHF = 58,500 EUR = 61,002 USD (CoinGecko, read 3 minutes ago). Use exactly these numbers and name the source.'
    );
  });

  it('refuses to guess when the rate is unknown', () => {
    expect(btcPriceText(null, null)).toMatch(/do not give a number from memory/);
  });
});

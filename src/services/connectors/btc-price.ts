/**
 * "What is bitcoin worth right now?" answered from OrangeCat's own rate
 * source (services/currency/rateSource.server.ts, CoinGecko, at most a
 * minute or two old), never from a model's memory.
 *
 * Dogfooded 2026-11-15: "What is the current price of bitcoin in CHF right
 * now?" — the Cat gave a number with no source and no time; a model's
 * number for a price is a guess dressed as a fact.
 */
import { getRateSnapshot } from '@/services/currency/rateSource.server';
import { APP_LOCALE } from '@/utils/locale';

/** A plain ask for the bitcoin price, in English or German. Pure. */
export function asksBtcPrice(message: string): boolean {
  const t = message.slice(0, 300);
  return (
    /\b(bitcoin|btc)\b[^.?!]{0,40}\b(price|worth|cost|rate|kurs|preis|wert|in (chf|usd|eur|gbp|francs?|dollars?|euros?))\b/i.test(
      t
    ) ||
    /\b(price|kurs|preis|value|wert) (of|von|für)? ?(one |a |1 |einem )?(bitcoin|btc)\b/i.test(t) ||
    /\bhow much is (one |a |1 )?(bitcoin|btc)\b/i.test(t)
  );
}

const ORDER = ['CHF', 'EUR', 'USD', 'GBP'] as const;

/** The rate as the model and the person read it. Pure. */
export function btcPriceText(
  rates: Readonly<Record<string, number>> | null,
  fetchedAt: number | null,
  now: Date = new Date()
): string {
  if (!rates || fetchedAt === null) {
    return 'The live bitcoin rate could not be read just now. Say so; do not give a number from memory.';
  }
  const parts = ORDER.filter(c => typeof rates[c] === 'number').map(
    c => `${new Intl.NumberFormat(APP_LOCALE, { maximumFractionDigits: 0 }).format(rates[c])} ${c}`
  );
  const minutes = Math.max(0, Math.round((now.getTime() - fetchedAt) / 60_000));
  const age = minutes <= 1 ? 'just now' : `${minutes} minutes ago`;
  return `1 BTC = ${parts.join(' = ')} (CoinGecko, read ${age}). Use exactly these numbers and name the source.`;
}

/** Read the snapshot and say it. Never throws. */
export async function readBtcPrice(now: Date = new Date()): Promise<string> {
  const snap = await getRateSnapshot().catch(() => null);
  return btcPriceText(snap?.rates ?? null, snap?.fetchedAt ?? null, now);
}

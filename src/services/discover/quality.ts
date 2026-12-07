/**
 * The minimum a listing needs to be shown on Discover: it must not be an
 * obvious test. The database filters (config/public-directory.ts) catch the
 * shapes audits use ("TEST …", "E2E: …"), but only in capitals, so "Test
 * Loan", "Test Wallet" and "API test product" sat among the first cards a
 * visitor saw (journey review 2026-12-07, V3).
 *
 * The rule is about the title only. It never looks at a price: a free or a
 * one-sat listing is a real thing someone made.
 */

/** A title that opens with a test marker as its own word: "Test Loan", "API test 3", "Audit …". */
const STARTS_WITH_TEST_MARKER = /^(test|api\s+test|audit|e2e|qa\s+test)\b/i;

/** A title made of nothing but markers, numbers and punctuation: "Testing 123", "asdf", "demo". */
const ONLY_TEST_MARKERS =
  /^(?:(?:test(?:ing)?|demo|sample|dummy|asdf|qwerty|xxx|foo|bar|lorem|ipsum|\d+)\b|[^\p{L}\p{N}\s])(?:[\s]*(?:(?:test(?:ing)?|demo|sample|dummy|asdf|qwerty|xxx|foo|bar|lorem|ipsum|\d+)\b|[^\p{L}\p{N}\s]))*$/iu;

/** True for a title that says it is a test. Pure; the one rule Discover applies. */
export function isTestListingTitle(title: string | null | undefined): boolean {
  const t = (title ?? '').trim();
  if (!t) {
    return false;
  }
  return STARTS_WITH_TEST_MARKER.test(t) || ONLY_TEST_MARKERS.test(t);
}

/** The hits a visitor should see: test listings left out. */
export function withoutTestListings<T extends { title: string }>(hits: T[]): T[] {
  return hits.filter(hit => !isTestListingTitle(hit.title));
}

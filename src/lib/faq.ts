import { readFileSync } from 'fs';
import path from 'path';
import { parseFaq, parseFrontmatter, type FaqSection } from '@bitbaum/bip-kit';
import {
  CAT_BEYOND_FREE_COPY,
  CAT_CREDITS_MARKUP_LABEL,
  CAT_FREE_DAILY_LIMIT,
  CAT_ROUTES_COPY,
} from '@/config/cat-plans';
import { CAT_ACTIONS } from '@/config/cat-actions';
import { PAYMENT_METHODS, PAYMENT_METHOD_IDS } from '@/config/payment-methods';
import { ENTITY_VISIBILITY_SUMMARY } from '@/config/public-visibility';

const FAQ_PATH = path.join(process.cwd(), 'content/faq.md');

/**
 * What the Cat does at once, by name, from the actions themselves.
 *
 * The FAQ used to say the Cat "waits for your confirmation before executing"
 * anything. It never did for the actions marked `requiresConfirmation: false`
 * (30 of them on 2026-12-26, accepting a booking and saving a wallet address
 * among them), so the sentence is now made from that list and cannot outlive it.
 */
export const CAT_ACTS_WITHOUT_ASKING = Object.values(CAT_ACTIONS)
  .filter(action => action.enabled && !action.requiresConfirmation)
  .map(action => action.name.toLowerCase())
  .join(', ');

/** The ways to be paid a page can list beside Bitcoin, by name. */
export const LISTED_RAILS_IN_WORDS = PAYMENT_METHOD_IDS.filter(id => id !== 'other')
  .map(id => PAYMENT_METHODS[id].name)
  .join(', ');

/** The `{{NAME}}` placeholders content/faq.md may use. */
const FAQ_VALUES: Record<string, string> = {
  CAT_FREE_DAILY_LIMIT: String(CAT_FREE_DAILY_LIMIT),
  CAT_CREDITS_MARKUP_LABEL,
  CAT_BEYOND_FREE: CAT_BEYOND_FREE_COPY,
  CAT_ROUTES: CAT_ROUTES_COPY,
  ENTITY_VISIBILITY_SUMMARY,
  CAT_ACTS_WITHOUT_ASKING,
  LISTED_RAILS: LISTED_RAILS_IN_WORDS,
};

/** Fills `{{NAME}}` from FAQ_VALUES; an unknown name throws, so a typo fails the build. */
export function fillFaqPlaceholders(markdown: string): string {
  return markdown.replace(/\{\{(\w+)\}\}/g, (match, name: string) => {
    if (!(name in FAQ_VALUES)) {
      throw new Error(`content/faq.md: unknown placeholder ${match}`);
    }
    return FAQ_VALUES[name];
  });
}

/** The questions at /faq, read once at build time (the page is static). */
export function getFaqSections(): FaqSection[] {
  const { body } = parseFrontmatter(readFileSync(FAQ_PATH, 'utf8'));
  return parseFaq(fillFaqPlaceholders(body));
}

/**
 * The primary CTA is the single most-read sentence on a public entity page —
 * it is the label on the button a stranger presses to part with money.
 *
 * Only one word is banned there: "crypto". It is a category we are not in —
 * this is Bitcoin. "donate", "charity", "gift" and "tip" used to be banned too,
 * to keep the site from reading as a crowdfunding site; the owner lifted that
 * on 2026-12-07 ("I'm not a fan of banning words"). Giving with no strings
 * attached is one end of what OrangeCat is for, and it may be called what
 * people call it. "Back" stays the preferred button verb by choice, not by rule.
 */

import { ENTITY_PRIMARY_CTA } from '@/config/entity-cta';

const BANNED = ['crypto'];

describe('entity primary CTA terminology', () => {
  it.each(Object.entries(ENTITY_PRIMARY_CTA))('%s: "%s" avoids banned wording', (_type, label) => {
    const words = label
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter(Boolean);
    for (const banned of BANNED) {
      expect(words).not.toContain(banned);
    }
  });

  it('gives every entity a verb, not a shrug', () => {
    // "View" is the registry fallback for entities with no transaction. A real
    // economic entity landing on it means someone added a type and never chose
    // its verb — the page then asks the visitor to do nothing in particular.
    for (const [type, label] of Object.entries(ENTITY_PRIMARY_CTA)) {
      expect(label.trim().length).toBeGreaterThan(2);
      expect(`${type}:${label}`).not.toMatch(/:(TODO|TBD)/i);
    }
  });
});

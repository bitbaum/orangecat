/**
 * Where people can be paid in francs, no sentence says "only Bitcoin", and no
 * sentence names a way that is not in the list a page can really show.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_PROMISE_HOW } from '@/config/brand';
import { CAPABILITY_MAP_PAGE } from '@/config/capability-map';
import { OTHER_WAYS_LINE } from '@/config/pay-destination';
import { OTHER_WAYS_IN_WORDS, PAYMENT_METHODS } from '@/config/payment-methods';
import { PROBLEMS_SECTION } from '@/config/problems-we-solve';
import { eventDefaultGuidance } from '@/lib/entity-guidance/event-guidance';
import { causeConfig } from '@/config/entity-configs/cause-config';
import { productConfig } from '@/config/entity-configs/product-config';
import { projectConfig } from '@/config/entity-configs/project-config';

const ONLY_BITCOIN =
  /(all|every\w*) (payments?|transactions?|funding)[^.]*bitcoin|(paid|pay|settled?|settles) in bitcoin|bitcoin payment details/i;

/** Every sentence of a form and its side panel, without the pictures. */
function formWords(config: { fieldGroups: unknown; defaultGuidance: unknown }): string {
  return JSON.stringify([config.fieldGroups, config.defaultGuidance], (key, value) =>
    key === 'icon' || key === 'customComponent' ? undefined : value
  );
}

describe('money words', () => {
  it('the home page names the ways besides Bitcoin, from the live list', () => {
    expect(APP_PROMISE_HOW).toContain(OTHER_WAYS_IN_WORDS);
    expect(OTHER_WAYS_IN_WORDS).toContain(PAYMENT_METHODS.twint.name);
    expect(OTHER_WAYS_IN_WORDS).toContain(PAYMENT_METHODS.paypal.name);
  });

  it('the brand file imports packages only, so plain Node can load it (generate:brand)', () => {
    const source = readFileSync(join(process.cwd(), 'src/config/brand.ts'), 'utf8');
    const from = [...source.matchAll(/^import .* from '([^']+)';/gm)].map(match => match[1]);
    expect(from.length).toBeGreaterThan(0);
    for (const name of from) {
      expect(name).not.toMatch(/^(\.|@\/)/);
    }
  });

  it('the public pages do not say everything is paid in Bitcoin', () => {
    expect(CAPABILITY_MAP_PAGE.lede).not.toMatch(ONLY_BITCOIN);
    expect(PROBLEMS_SECTION.subtitle).not.toMatch(ONLY_BITCOIN);
  });

  it('forms for things that can be paid other ways do not either', () => {
    for (const config of [productConfig, projectConfig, causeConfig]) {
      expect(formWords(config), config.name).not.toMatch(ONLY_BITCOIN);
    }
  });

  it('an event is described in words anybody knows', () => {
    expect(eventDefaultGuidance.description).not.toMatch(/ticketing|RSVP|Bitcoin-powered/);
  });

  it('where a wallet is asked for, the other ways are one sentence away', () => {
    expect(OTHER_WAYS_LINE).toContain(OTHER_WAYS_IN_WORDS);
    expect(OTHER_WAYS_LINE).toContain('Receive');
  });
});

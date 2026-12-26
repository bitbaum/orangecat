/**
 * What the public pages say about the product is held to the code that does it.
 *
 * 2026-12-26: a reading of the public copy against the code found sentences
 * that had been true once. The FAQ said the Cat waits for a yes before every
 * action (30 actions never did), that every amount is stored in BTC (a goal is
 * stored in its own currency), that projects have milestones to define (the
 * form has none) and that Twint cannot be used (a page can list it); /pricing
 * said OrangeCat does not mark up inference beside a plan priced at cost plus
 * a margin. Each is now written from the code, and this file fails when the
 * two part again.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { blocksToText } from '@bitbaum/bip-kit';
import { CAT_ACTIONS, CAT_SPENDING_ACTION_IDS } from '@/config/cat-actions';
import { AUTONOMY_LEVELS, allowedLevelsForRisk } from '@/config/cat-autonomy';
import { CAT_CREDITS_MARKUP_LABEL, getCatPlan } from '@/config/cat-plans';
import { PAYMENT_METHOD_IDS } from '@/config/payment-methods';
import { getFaqSections } from '@/lib/faq';
import { projectSchema } from '@/lib/validation/projects';

const ROOT = join(__dirname, '../../..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

const faq = getFaqSections()
  .flatMap(section => section.items)
  .map(item => `${item.question}\n${blocksToText(item.blocks)}`)
  .join('\n\n');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return sources(path);
    }
    return /\.(ts|tsx|md)$/.test(name) ? [path] : [];
  });
}

describe('public copy matches the code', () => {
  it('names every action the Cat takes without asking, and never claims it always asks', () => {
    const unasked = Object.values(CAT_ACTIONS).filter(a => a.enabled && !a.requiresConfirmation);
    expect(unasked.length).toBeGreaterThan(0);
    for (const action of unasked) {
      expect(faq).toContain(action.name.toLowerCase());
    }
    expect(faq).not.toMatch(/waits for your confirmation before executing/i);
  });

  it('says money can never be set to automatic only while that is so', () => {
    expect(faq).toContain('can never be set to automatic');
    for (const id of CAT_SPENDING_ACTION_IDS) {
      const action = CAT_ACTIONS[id];
      expect(action?.requiresConfirmation).toBe(true);
      expect(allowedLevelsForRisk(action.riskLevel)).not.toContain('auto');
    }
    // The three levels the FAQ and /docs name are the levels there are.
    expect([...AUTONOMY_LEVELS]).toEqual(['off', 'ask', 'auto']);
    const docs = read('src/app/(public)/docs/page.tsx');
    expect(docs).not.toMatch(/waits for your confirmation\s+before executing/);
  });

  it('does not say amounts are stored in BTC while a goal keeps its own currency', () => {
    expect(Object.keys(projectSchema.shape)).toContain('currency');
    expect(faq).not.toMatch(/stored in BTC/i);
    expect(faq).toContain('stored in the currency it was entered in');
  });

  it('does not tell people to define milestones while a project has no such field', () => {
    const fields = Object.keys(projectSchema.shape);
    if (!fields.some(name => /milestone/i.test(name))) {
      expect(faq).not.toMatch(/define milestones|milestone-based/i);
    }
  });

  it('does not say Twint cannot be used while a page can list it', () => {
    expect(PAYMENT_METHOD_IDS).toContain('twint');
    expect(faq).not.toMatch(/Twint[^.]*not available now/i);
  });

  it('states the Cat Credits margin on /pricing from the number that sets it', () => {
    const page = read('src/app/(public)/pricing/page.tsx');
    // "Adds nothing" is said of your own key only; the managed route has a
    // margin, and the plan card states it from the number that sets it.
    expect(page).not.toMatch(/mark up inference|doesn(&apos;|')t mark up/i);
    expect(CAT_CREDITS_MARKUP_LABEL).toMatch(/\d+%/);
    expect(getCatPlan('credits').priceCopy).toContain(CAT_CREDITS_MARKUP_LABEL);
  });

  it('every link to a roadmap step leads to a step that exists', () => {
    const roadmap = read('ROADMAP.md');
    const ids = new Set([...roadmap.matchAll(/\{#([a-z0-9-]+)\}/g)].map(m => m[1]));
    const files = [
      ...sources(join(ROOT, 'content')),
      ...sources(join(ROOT, 'src/app/(public)')),
      ...sources(join(ROOT, 'src/config')),
    ];
    const dangling: string[] = [];
    let links = 0;
    for (const file of files) {
      for (const match of readFileSync(file, 'utf8').matchAll(/#step-([a-z0-9-]+)/g)) {
        links += 1;
        if (!ids.has(match[1])) {
          dangling.push(`${file.slice(ROOT.length + 1)}: #step-${match[1]}`);
        }
      }
    }
    expect(links).toBeGreaterThan(0);
    expect(dangling).toEqual([]);
  });
});

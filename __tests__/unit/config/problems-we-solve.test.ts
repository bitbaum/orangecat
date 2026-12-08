/**
 * The homepage's "What it solves" section links each problem to an entity
 * type. These checks keep that link real: every type is in the registry, ids
 * are unique, and each scale has something to show.
 */

import { describe, it, expect } from 'vitest';
import { ENTITY_REGISTRY, ENTITY_TYPES } from '@/config/entity-registry';
import { PROBLEM_SCALES, problemAction, problemDoer } from '@/config/problems-we-solve';

const allItems = PROBLEM_SCALES.flatMap(scale => scale.items);

describe('problems we solve', () => {
  it('covers a single person, society, and the person who wants to help', () => {
    expect(PROBLEM_SCALES.map(s => s.id)).toEqual(['people', 'society', 'helping']);
    for (const scale of PROBLEM_SCALES) {
      expect(scale.items.length).toBeGreaterThan(0);
    }
  });

  it('gives the helper the whole spectrum: a gift, a loan and an investment', () => {
    const helping = PROBLEM_SCALES.find(s => s.id === 'helping')!;
    const types = helping.items.map(i => i.entityType);
    for (const t of ['cause', 'loan', 'investment'] as const) expect(types).toContain(t);
  });

  it('sends a helper to listings to back, never to a form to fill in', () => {
    const helping = PROBLEM_SCALES.find(s => s.id === 'helping')!;
    for (const item of helping.items) {
      const action = problemAction(item);
      expect(action, item.id).not.toBeNull();
      expect(action!.href).toMatch(/^\/discover\?type=[a-z_]+$/);
    }
    // The asker's side still opens the form to make one.
    expect(problemAction(PROBLEM_SCALES[0].items[0])).toBeNull();
  });

  it('has unique ids', () => {
    const ids = allItems.map(i => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(allItems.map(i => [i.id, i] as const))(
    '%s points at a registered entity or a feature capability that starts somewhere',
    (_id, item) => {
      if (item.entityType) {
        expect(ENTITY_TYPES).toContain(item.entityType);
        expect(ENTITY_REGISTRY[item.entityType].plain.verb.length).toBeGreaterThan(0);
      }
      const doer = problemDoer(item);
      expect(doer.startHref.startsWith('/')).toBe(true);
      expect(doer.verb.length).toBeGreaterThan(0);
    }
  );

  it('offers exchange beside gift, loan and investment: barter answers a problem', () => {
    expect(allItems.some(i => i.feature === 'barter')).toBe(true);
  });

  it('does not claim roadmap features as live', () => {
    const text = allItems
      .map(i => `${i.problem} ${i.solution}`)
      .join(' ')
      .toLowerCase();
    for (const unshipped of ['encrypted', 'twint', 'paypal', 'venmo']) {
      expect(text).not.toContain(unshipped);
    }
  });
});

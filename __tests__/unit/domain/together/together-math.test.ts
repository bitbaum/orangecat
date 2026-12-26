/** Fund together: the arithmetic people see, and what counts as a kept promise. */

import {
  mostOnePerson,
  promiseState,
  roundState,
  suggestedSums,
  suggestedTarget,
} from '@/lib/together';

const now = new Date('2026-12-26T12:00:00Z');
const dates = (over = {}) => ({
  closes_at: '2027-01-20T00:00:00Z',
  reached_at: null,
  cancelled_at: null,
  ...over,
});

describe('where a round stands', () => {
  it('follows from its dates', () => {
    expect(roundState(dates(), now)).toBe('open');
    expect(roundState(dates({ closes_at: '2026-12-26T11:59:59Z' }), now)).toBe('missed');
    expect(roundState(dates({ cancelled_at: '2026-12-25T00:00:00Z' }), now)).toBe('stopped');
  });

  it('stays reached after its day has passed', () => {
    const round = dates({ closes_at: '2026-12-20T00:00:00Z', reached_at: '2026-12-19T00:00:00Z' });
    expect(roundState(round, now)).toBe('reached');
  });
});

describe('the sums offered', () => {
  it('are figures people say, and never more than one person may promise', () => {
    expect(suggestedSums(1100)).toEqual([50, 100, 200]);
    for (const target of [0.02, 7, 90, 1100, 43_000]) {
      const sums = suggestedSums(target);
      expect(Math.min(...sums)).toBeGreaterThan(0);
      expect(Math.max(...sums)).toBeLessThanOrEqual(mostOnePerson(target));
    }
  });

  it('ask for a little more than the goal', () => {
    expect(suggestedTarget(1000)).toBe(1100);
    expect(suggestedTarget(950)).toBe(1100);
    expect(suggestedTarget(0.01)).toBe(0.011);
  });
});

describe('whether a promise was kept', () => {
  const state = (over = {}) =>
    promiseState({ round: 'reached', withdrawn: false, amount: 50, paid: 0, reported: 0, ...over });

  it('is read from what arrived', () => {
    expect(state()).toBe('unpaid');
    expect(state({ paid: 10 })).toBe('unpaid');
    expect(state({ reported: 50 })).toBe('reported');
    expect(state({ paid: 50 })).toBe('paid');
  });

  it('allows for a rate that moved, not for half the money', () => {
    expect(state({ paid: 48 })).toBe('paid');
    expect(state({ paid: 25 })).toBe('unpaid');
  });

  it('counts a payment made after all', () => {
    expect(state({ withdrawn: true })).toBe('out');
    expect(state({ withdrawn: true, paid: 50 })).toBe('paid');
  });

  it('asks for nothing before the amount is reached', () => {
    expect(state({ round: 'open' })).toBe('in');
    expect(state({ round: 'missed' })).toBe('in');
  });
});

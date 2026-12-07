import { describe, expect, it } from 'vitest';
import type { LinkedDevelopment, LinkedGoal } from '@bitbaum/bip-kit';
import { roadProgress, targetLabel } from '@/components/roadmap/journey-progress';

type Journey = LinkedDevelopment['journey'];

function goal(phase: LinkedGoal['phase'], done: number, countable: number): LinkedGoal {
  return {
    id: null,
    anchor: `goal-${phase}-${done}-${countable}`,
    title: 'A goal',
    status: null,
    phase,
    targetDate: null,
    source: null,
    steps: [],
    done,
    countable,
    percent: null,
    nextStep: null,
    deliveredIn: [],
    firstDate: null,
    lastDate: null,
  };
}

function journey(goals: LinkedGoal[]): Journey {
  const on = (p: LinkedGoal['phase']) => goals.filter(g => g.phase === p);
  return {
    shipped: on('shipped'),
    now: on('now'),
    next: on('next'),
    later: on('later'),
    stepsDone: 0,
    stepsTotal: 0,
    percentShipped: 0,
  };
}

describe('roadProgress', () => {
  it('agrees with the steps: 1 of 4 steps done is 25%, not 0%', () => {
    const p = roadProgress(journey([goal('now', 1, 2), goal('next', 0, 2), goal('later', 0, 0)]));
    expect(p).toEqual({ percent: 25, done: 1, total: 4, unit: 'steps' });
  });

  it("counts a shipped goal's steps as done", () => {
    const p = roadProgress(journey([goal('shipped', 1, 3), goal('now', 1, 1)]));
    expect(p).toEqual({ percent: 100, done: 4, total: 4, unit: 'steps' });
  });

  it('never rounds an unfinished road up to 100%', () => {
    expect(roadProgress(journey([goal('now', 199, 200)])).percent).toBe(99);
  });

  it('falls back to whole goals when no step has a checkbox', () => {
    const p = roadProgress(journey([goal('shipped', 0, 0), goal('now', 0, 0)]));
    expect(p).toEqual({ percent: 50, done: 1, total: 2, unit: 'goals' });
  });

  it('is 0 of 0 for an empty road', () => {
    expect(roadProgress(journey([]))).toEqual({ percent: 0, done: 0, total: 0, unit: 'goals' });
  });
});

describe('targetLabel', () => {
  const today = '2026-12-07';

  it('states a past target on an unshipped goal as overdue', () => {
    expect(targetLabel('2026-09-29', 'now', today)).toBe('target was 2026-09-29 · overdue');
  });

  it('keeps a future target as a target', () => {
    expect(targetLabel('2027-01-15', 'next', today)).toBe('target 2027-01-15');
  });

  it('does not call a shipped goal overdue', () => {
    expect(targetLabel('2026-09-29', 'shipped', today)).toBe('target 2026-09-29');
  });

  it('is null without a date', () => {
    expect(targetLabel(null, 'now', today)).toBeNull();
  });
});

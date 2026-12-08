/**
 * The dates a person agrees to are the dates on the schedule: a month later is
 * the same day of the month (clamped at its end), a week is seven days, and a
 * one-off is one delivery however many times were typed.
 */
import { describe, expect, it } from 'vitest';
import { planDeliveries } from '@/domain/barter/schedule';
import { barterSideSchema, createBarterSchema } from '@/config/barter';

describe('barter schedule', () => {
  it('pays a bottle a month for three years: 36 deliveries, one per month', () => {
    const plan = planDeliveries({
      gives: 'One bottle of wine',
      every: 'month',
      times: 36,
      starts_on: '2027-01-15',
    });
    expect(plan).toHaveLength(36);
    expect(plan[0]).toEqual({ seq: 1, what: 'One bottle of wine', due_on: '2027-01-15' });
    expect(plan[1].due_on).toBe('2027-02-15');
    expect(plan[35].due_on).toBe('2029-12-15');
  });

  it('keeps the end of the month at the end of the month', () => {
    const plan = planDeliveries({ gives: 'x', every: 'month', times: 3, starts_on: '2027-01-31' });
    expect(plan.map(d => d.due_on)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
  });

  it('steps a week at a time', () => {
    const plan = planDeliveries({ gives: 'x', every: 'week', times: 2, starts_on: '2027-03-01' });
    expect(plan.map(d => d.due_on)).toEqual(['2027-03-01', '2027-03-08']);
  });

  it('delivers a one-off once', () => {
    expect(
      planDeliveries({ gives: 'A website', every: 'once', times: 1, starts_on: '2027-01-01' })
    ).toHaveLength(1);
    expect(
      barterSideSchema.safeParse({
        gives: 'A website',
        every: 'once',
        times: 5,
        starts_on: '2027-01-01',
      }).success
    ).toBe(false);
  });

  it('accepts the winery example as a whole proposal', () => {
    const parsed = createBarterSchema.safeParse({
      with_username: '@winery',
      title: 'A website for wine',
      a: { gives: 'A website for the winery', every: 'once', times: 1, starts_on: '2027-01-01' },
      b: { gives: 'One bottle of wine', every: 'month', times: 36, starts_on: '2027-02-01' },
    });
    expect(parsed.success).toBe(true);
  });
});

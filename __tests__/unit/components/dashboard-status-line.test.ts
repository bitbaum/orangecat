import { describe, expect, it } from 'vitest';
import {
  DASHBOARD_DOOR_LINE,
  dashboardStatusLine,
} from '@/components/dashboard/sections/DashboardHeader';

// The line under the dashboard greeting answers "does anything need me?" with
// the number of the "Needs you" list below it.
describe('dashboardStatusLine', () => {
  it('is empty when nothing waits: the list says so itself, once', () => {
    expect(dashboardStatusLine(0)).toBe('');
  });
  it('does not guess before the list has answered', () => {
    expect(dashboardStatusLine(undefined)).toBe('');
  });
  it('counts what waits', () => {
    expect(dashboardStatusLine(1)).toBe('1 thing needs you');
    expect(dashboardStatusLine(3)).toBe('3 things need you');
  });
  // Seen on 2026-12-31: "1 thing needs you" above three rows, two of them the
  // Cat's suggestions. The line names both groups of the list it counts.
  it('names the suggestions in the same list as what they are', () => {
    expect(dashboardStatusLine(1, false, 2)).toBe(
      '1 thing needs you, and your Cat has 2 suggestions'
    );
    expect(dashboardStatusLine(3, false, 1)).toBe(
      '3 things need you, and your Cat has 1 suggestion'
    );
  });
  it('stays empty with suggestions alone: nothing needs the person', () => {
    expect(dashboardStatusLine(0, false, 2)).toBe('');
  });
  it('explains the door to an account that has nothing yet', () => {
    expect(dashboardStatusLine(0, true)).toBe(DASHBOARD_DOOR_LINE);
    expect(dashboardStatusLine(2, true)).toBe('2 things need you');
  });
});

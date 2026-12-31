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
  it('explains the door to an account that has nothing yet', () => {
    expect(dashboardStatusLine(0, true)).toBe(DASHBOARD_DOOR_LINE);
    expect(dashboardStatusLine(2, true)).toBe('2 things need you');
  });
});

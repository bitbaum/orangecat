import { describe, expect, it } from 'vitest';
import { describePageForCat, PAGE_STARTERS_MAX } from '@/config/cat-page-context';
import { getCreateSuggestionHref } from '@/config/cat-create-suggestions';
import { ROUTES } from '@/config/routes';
import { catStarters } from '@/components/ai-chat/ModernChatPanel/components/EmptyState';

const PAGES = [
  ROUTES.DASHBOARD.CALENDAR,
  ROUTES.DASHBOARD.BOOKINGS,
  ROUTES.DASHBOARD.TASKS,
  ROUTES.DASHBOARD.STORE,
  ROUTES.DASHBOARD.SERVICES,
  ROUTES.DASHBOARD.EVENTS,
  ROUTES.DASHBOARD.ORDERS,
  ROUTES.DASHBOARD.FINANCES,
  ROUTES.RECEIVE,
  ROUTES.SEND,
  ROUTES.REQUESTS,
  '/discover',
  '/timeline',
  '/settings',
  '/projects/abc123',
  '/events/abc123',
  '/profiles/satoshi',
];

describe('the Cat opens differently on each page', () => {
  it.each(PAGES)('%s names itself and offers its own questions', path => {
    const page = describePageForCat(path);
    expect(page?.label).toBeTruthy();
    const starters = page?.starters ?? [];
    expect(starters.length).toBe(PAGE_STARTERS_MAX);
    for (const s of starters) {
      // Short enough for one button on a phone, and a message, not a link.
      expect(s.length).toBeLessThanOrEqual(60);
      expect(getCreateSuggestionHref(s)).toBeFalsy();
    }
  });

  it('the calendar is the calendar, not "your dashboard"', () => {
    expect(describePageForCat(ROUTES.DASHBOARD.CALENDAR)?.label).toBe('your calendar');
    expect(describePageForCat(ROUTES.DASHBOARD.BOOKINGS)?.label).toBe('your bookings');
  });

  it('no two pages offer the same three', () => {
    const sets = PAGES.map(p => (describePageForCat(p)?.starters ?? []).join('|'));
    // The three money pages share one set on purpose.
    expect(new Set(sets).size).toBe(PAGES.length - 2);
  });

  it('a create form is not asked about as if it were the thing', () => {
    expect(describePageForCat('/projects/create')?.starters).toBeUndefined();
  });

  it("the page's questions lead, then the person's own, without repeats", () => {
    const page = describePageForCat(ROUTES.DASHBOARD.CALENDAR)?.starters ?? [];
    const out = catStarters(
      null,
      ['What is on this week?', 'Mine one', 'Mine two', 'Mine three'],
      page
    );
    expect(out.slice(0, 3)).toEqual([...page]);
    expect(out).toEqual([...page, 'Mine one']);
    // Off any known page, nothing changes.
    expect(catStarters(null, ['A', 'B', 'C'])).toEqual(['A', 'B', 'C']);
  });
});

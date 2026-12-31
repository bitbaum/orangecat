// @vitest-environment jsdom
/**
 * Home, 2026-12-31: the heading said "1 thing needs you" above three rows,
 * one that waited and two of the Cat's suggestions. The line and the list
 * now say the same thing: what waits and what is suggested are counted by
 * name and drawn as two groups, and together they are the rows shown.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { dashboardStatusLine } from '@/components/dashboard/sections/DashboardHeader';
import { DashboardNeedsYou } from '@/components/dashboard/sections/DashboardNeedsYou';
import { NEEDS_YOU_COPY, NEEDS_YOU_GROUP, type NeedsYouKind } from '@/config/needs-you';
import type { NeedsYouItem } from '@/domain/needs-you/types';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const item = (kind: NeedsYouKind, text: string): NeedsYouItem => ({
  key: `${kind}:1`,
  kind,
  group: NEEDS_YOU_GROUP[kind],
  text,
  since: '2026-12-31T10:00:00.000Z',
  action: { label: 'Open', href: '/somewhere' },
});

const ITEMS = [
  item('source', 'Tlonix: its source has changed since you confirmed the page'),
  item('no_way_to_pay', 'Tlonix is live, and nobody can pay you yet'),
  item('no_picture', 'Tlonix has no picture'),
];

const show = (items: NeedsYouItem[]) =>
  render(
    <DashboardNeedsYou
      items={items}
      failed={false}
      onRetry={() => undefined}
      onSettled={() => undefined}
      cards={0}
    />
  );

describe('the count on Home and the rows under it', () => {
  it('draws what waits and what the Cat suggests as two groups', () => {
    show(ITEMS);
    const waiting = screen.getByRole('list', { name: NEEDS_YOU_COPY.title });
    const suggested = screen.getByRole('list', { name: NEEDS_YOU_COPY.suggestions });
    expect(within(waiting).getAllByRole('listitem')).toHaveLength(1);
    expect(within(suggested).getAllByRole('listitem')).toHaveLength(2);
    // Each suggestion says whose idea it is; what waits does not.
    expect(within(suggested).getAllByText(new RegExp(NEEDS_YOU_COPY.fromCat))).toHaveLength(2);
    expect(within(waiting).queryByText(new RegExp(NEEDS_YOU_COPY.fromCat))).toBeNull();
  });

  it('counts each group in the line, and the two numbers are the rows shown', () => {
    show(ITEMS);
    const waiting = ITEMS.filter(i => i.group !== 'offer').length;
    const suggestions = ITEMS.filter(i => i.group === 'offer').length;
    const line = dashboardStatusLine(waiting, false, suggestions);
    expect(line).toBe('1 thing needs you, and your Cat has 2 suggestions');
    const [said, alsoSaid] = (line.match(/\d+/g) ?? []).map(Number);
    expect(said + alsoSaid).toBe(screen.getAllByRole('listitem').length);
  });

  it('says that nothing waits above suggestions alone', () => {
    show(ITEMS.slice(1));
    expect(screen.getByText(NEEDS_YOU_COPY.empty)).toBeTruthy();
    expect(screen.queryByRole('list', { name: NEEDS_YOU_COPY.title })).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
});

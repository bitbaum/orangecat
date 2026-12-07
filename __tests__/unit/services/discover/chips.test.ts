/**
 * Journey review 2026-12-07, V3: 14 kind chips, most with one item. Kinds
 * with at least two get a chip; the rest wait behind one "More".
 */
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: () => ({}) }));

import { splitChipTypes } from '@/services/discover/chips';

describe('splitChipTypes', () => {
  it('shows kinds with two or more, and puts the single ones behind More', () => {
    const { shown, more } = splitChipTypes(
      { project: 5, product: 2, loan: 1, event: 1, research: 1 },
      null
    );
    expect(shown).toEqual(['project', 'product']);
    expect(more.sort()).toEqual(['event', 'loan', 'research']);
  });

  it('keeps the kind the page is on in the row, whatever its count', () => {
    const { shown, more } = splitChipTypes({ project: 5, loan: 1, event: 1, research: 1 }, 'loan');
    expect(shown).toContain('loan');
    expect(more).not.toContain('loan');
  });

  it('does not hide a single kind behind More', () => {
    const { shown, more } = splitChipTypes({ project: 5, loan: 1 }, null);
    expect(shown).toEqual(expect.arrayContaining(['project', 'loan']));
    expect(more).toEqual([]);
  });

  it('leaves out kinds with nothing', () => {
    const { shown, more } = splitChipTypes({ project: 3, loan: 0 }, null);
    expect([...shown, ...more]).toEqual(['project']);
  });
});

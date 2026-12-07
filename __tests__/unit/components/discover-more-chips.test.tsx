// @vitest-environment jsdom
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: () => ({}) }));

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DiscoverChips } from '@/components/discover/DiscoverChips';

afterEach(cleanup);

it('keeps single-item kinds behind one More chip that opens in place', () => {
  render(
    <DiscoverChips
      counts={{ project: 5, product: 2, loan: 1, event: 1 }}
      active={null}
      q=""
      total={9}
    />
  );
  const more = screen.getByRole('button', { name: 'More kinds' });
  expect(more).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('link', { name: /Loans/ })).toBeNull();

  fireEvent.click(more);
  expect(screen.getByRole('button', { name: 'Fewer kinds' })).toHaveAttribute(
    'aria-expanded',
    'true'
  );
  expect(screen.getByRole('link', { name: /Loans/ })).toBeVisible();
  expect(screen.getByRole('link', { name: /Events/ })).toBeVisible();
});

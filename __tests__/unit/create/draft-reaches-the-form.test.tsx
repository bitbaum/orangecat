// @vitest-environment jsdom
/**
 * "Open full form" on the Cat's draft card keeps the draft. The form copies its
 * starting values once, on its first render; the draft used to arrive one
 * render later and was deleted on the way.
 */
import { StrictMode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';

const search = new URLSearchParams();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/dashboard/store/create',
  useSearchParams: () => search,
}));
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'me' }, isLoading: false, hydrated: true }),
}));
vi.mock('@/hooks/useUserCurrency', () => ({ useUserCurrency: () => 'CHF' }));
vi.mock('@/components/create/AIPrefillBar', () => ({ AIPrefillBar: () => null }));

import { EntityCreateEditPage } from '@/components/create/EntityCreateEditPage';
import { productConfig } from '@/config/entity-configs/product-config';
import { STORAGE_KEYS } from '@/config/storage-keys';
import type { EntityConfig } from '@/components/create/types';

const KEY = STORAGE_KEYS.ENTITY_PREFILL('product');

it('fills the title, and only then lets go of the draft', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ success: true, data: [] })))
  );
  localStorage.setItem(KEY, JSON.stringify({ title: 'Walnut lamp', price: 60 }));
  render(
    <StrictMode>
      <EntityCreateEditPage
        entityType="product"
        config={productConfig as unknown as EntityConfig<Record<string, unknown>>}
      />
    </StrictMode>
  );
  expect(await screen.findByDisplayValue('Walnut lamp')).toBeInTheDocument();
  await waitFor(() => expect(localStorage.getItem(KEY)).toBeNull());
  expect(screen.getByDisplayValue('Walnut lamp')).toBeInTheDocument();
  vi.unstubAllGlobals();
});

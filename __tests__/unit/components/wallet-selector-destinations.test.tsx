// @vitest-environment jsdom
/**
 * "Pay into" on edit (journey review 2026-12-07, O5 + O6): each place money
 * lands is one card, and the funding visibility control sits here as well as on
 * the public page's owner bar.
 */

import { cleanup, render, screen } from '@testing-library/react';

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ profile: { id: '11111111-1111-4111-8111-111111111111' } }),
}));

import { WalletSelectorField } from '@/components/create/wallet-selector/WalletSelectorField';
import { LINKED_WALLET_FIELD } from '@/components/create/wallet-selector/wallet-display';

const fetchMock = global.fetch as ReturnType<typeof vi.fn>;

const wallet = (id: string, label: string, over: Record<string, unknown> = {}) => ({
  id,
  label,
  category: 'general',
  address_or_xpub: null,
  lightning_address: 'orangecat@coinos.io',
  is_primary: false,
  created_at: '2026-01-01T00:00:00Z',
  ...over,
});

const WALLETS = [
  wallet('a', 'Coinos platform'),
  wallet('b', 'Coinos receive', { is_primary: true, created_at: '2026-02-01T00:00:00Z' }),
];

function serve(wallets: unknown[]) {
  fetchMock.mockImplementation((url: string) =>
    Promise.resolve({
      ok: true,
      json: () =>
        Promise.resolve({ success: true, data: url.includes('profile_id=') ? wallets : [] }),
    })
  );
}

describe('WalletSelectorField destinations', () => {
  afterEach(() => {
    // Unmount first: a mounted picker's late effect must not meet a reset mock.
    cleanup();
    fetchMock.mockReset();
  });

  it('shows two rows with one Lightning address as one card', async () => {
    serve(WALLETS);
    render(<WalletSelectorField formData={{}} onFieldChange={() => undefined} />);
    expect(await screen.findByText('Coinos receive')).toBeTruthy();
    expect(screen.queryByText('Coinos platform')).toBeNull();
    expect(screen.queryByText(/Same address as/)).toBeNull();
  });

  it('on edit, the saved link keeps its card selected and offers funding visibility', async () => {
    serve(WALLETS);
    render(
      <WalletSelectorField
        formData={{
          id: 'p1',
          _wallet_id: 'a',
          [LINKED_WALLET_FIELD]: { walletId: 'a', visibility: 'total' },
        }}
        onFieldChange={() => undefined}
        entity={{ type: 'project', id: '22222222-2222-4222-8222-222222222222' }}
      />
    );
    const card = await screen.findByRole('button', { name: /Coinos receive/ });
    expect(card.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Funding visibility')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Show total/ }).getAttribute('aria-pressed')).toBe(
      'true'
    );
  });

  it('on create there is nothing saved to set visibility on', async () => {
    serve(WALLETS);
    render(<WalletSelectorField formData={{}} onFieldChange={() => undefined} />);
    await screen.findByText('Coinos receive');
    expect(screen.queryByText('Funding visibility')).toBeNull();
  });
});

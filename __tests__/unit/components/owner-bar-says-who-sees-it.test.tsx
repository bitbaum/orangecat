// @vitest-environment jsdom
/** The bar over someone's own page tells the truth about who else can open it. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PublicEntityOwnerBar } from '@/components/public/PublicEntityOwnerBar';
import type { EntityType } from '@/config/entity-registry';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

const fetchMock = vi.fn();
beforeEach(() => {
  refresh.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const bar = (type: EntityType, name: string, row: Record<string, unknown>) =>
  render(
    <PublicEntityOwnerBar
      row={row}
      entityName={name}
      editHref="/x"
      fundingLink={null}
      entityType={type}
      entityId="id-1"
      entityTitle="T"
    />
  );
const button = (name: string) => screen.queryByRole('button', { name });

it('an open investment that is not public is not called live, and can be opened', async () => {
  const { container } = bar('investment', 'Investment', { status: 'open', is_public: false });
  expect(container.textContent).toContain('This investment is open. Other people cannot see it.');
  expect(container.textContent).not.toContain('live');
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ data: { id: 'id-1', status: 'open', is_public: true } }),
  });
  fireEvent.click(button('Let other people see it')!);
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ status: 'active', open: true });
});

it('a wishlist, which has no status word, reads as a draft and can be published', () => {
  const { container } = bar('wishlist', 'Wishlist', { is_active: false, visibility: 'unlisted' });
  expect(container.textContent).toContain('This wishlist is a draft. Other people cannot see it.');
  expect(button('Publish')).toBeTruthy();
});

it('says a link is enough for an unlisted wishlist, and is live only for everyone', () => {
  expect(
    bar('wishlist', 'Wishlist', { is_active: true, visibility: 'unlisted' }).container.textContent
  ).toContain('Anyone with the link can see this wishlist.');
  cleanup();
  const live = bar('product', 'Product', { status: 'active' });
  expect(live.container.textContent).toContain('This is your live product as others see it.');
  expect(button('Publish')).toBeNull();
});

it('shows the reason when publishing is refused', async () => {
  bar('product', 'Product', { status: 'draft' });
  fetchMock.mockResolvedValue({
    ok: false,
    json: async () => ({ error: { message: 'This product is sold. It stays as it is.' } }),
  });
  fireEvent.click(button('Publish')!);
  expect(await screen.findByText('This product is sold. It stays as it is.')).toBeTruthy();
  expect(refresh).not.toHaveBeenCalled();
});

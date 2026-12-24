// @vitest-environment jsdom
/** The screen after creating says who can open the thing, and shares only what opens. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { EntityType } from '@/config/entity-registry';

const push = vi.fn();
const toastError = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/hooks/useSellerPaymentMethods', () => ({
  useSellerPaymentMethods: () => ({ hasWallet: true, otherWays: 0 }),
}));
vi.mock('@/components/share/ShareLinkCard', () => ({
  ShareLinkCard: ({ path }: { path: string }) => <div data-testid="share">{path}</div>,
}));
vi.mock('@/lib/analytics', () => ({ entityEvents: { published: vi.fn() } }));
vi.mock('sonner', () => ({ toast: { error: (m: string) => toastError(m), success: vi.fn() } }));

import { EntityCreationSuccess } from '@/components/create/EntityCreationSuccess';

const show = (entityType: EntityType, record: Record<string, unknown>) =>
  render(
    <EntityCreationSuccess
      entityType={entityType}
      entityId="id-1"
      entityTitle="Lamp"
      entityTypeName="Thing"
      dashboardUrl="/dashboard/things"
      record={record}
    />
  );
const answer = (status: number, body: unknown) => {
  const fetcher = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
};
const sent = (fetcher: ReturnType<typeof answer>) => {
  const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  return { url, method: init.method, body: JSON.parse(String(init.body)) };
};
const share = () => screen.queryByTestId('share')?.textContent ?? null;

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

it('a draft is saved as a draft; publishing shows the public address', async () => {
  const fetcher = answer(200, { data: { id: 'id-1', status: 'active' } });
  show('product', { status: 'draft' });
  expect(screen.getByText(/is saved as a/)).toBeInTheDocument();
  expect(screen.getByText('Keep as draft')).toBeInTheDocument();
  expect(share()).toBeNull();

  fireEvent.click(screen.getByText('Publish now'));
  expect(await screen.findByText('It’s live.')).toBeInTheDocument();
  expect(share()).toBe('/products/id-1');
  expect(screen.getByRole('link', { name: 'View it' })).toHaveAttribute('href', '/products/id-1');
  expect(sent(fetcher)).toEqual({
    url: '/api/entities/product/id-1/status',
    method: 'PATCH',
    body: { status: 'active' },
  });
});

it('believes the row that came back, not the click', async () => {
  answer(200, { data: { id: 'id-1', status: 'active', is_public: false } });
  show('loan', { status: 'draft', is_public: false });
  fireEvent.click(screen.getByText('Publish now'));
  expect(await screen.findByText('Only you can see it.')).toBeInTheDocument();
  expect(share()).toBeNull();
});

it('a refused publish stays a draft and says why', async () => {
  answer(400, { error: { message: 'Add a price first.' } });
  show('product', { status: 'draft' });
  fireEvent.click(screen.getByText('Publish now'));
  await waitFor(() => expect(toastError).toHaveBeenCalledWith('Add a price first.'));
  expect(screen.getByText('Publish now')).toBeInTheDocument();
  expect(share()).toBeNull();
});

it('a new bot is ready for its owner, and becomes public only when asked', async () => {
  const fetcher = answer(200, { data: { id: 'id-1', status: 'active', is_public: true } });
  show('ai_assistant', { status: 'active', is_public: false });
  expect(screen.getByText('Lamp is ready.')).toBeInTheDocument();
  expect(screen.getByText('Only you can see it.')).toBeInTheDocument();
  expect(share()).toBeNull();
  expect(screen.getByRole('link', { name: 'Talk to Lamp' })).toHaveAttribute(
    'href',
    '/companions/talk?with=id-1'
  );
  expect(screen.getByRole('link', { name: 'Hand it a to-do' })).toHaveAttribute(
    'href',
    '/dashboard/tasks'
  );

  fireEvent.click(screen.getByText('Let other people talk to it'));
  await waitFor(() => expect(share()).toBe('/ai-assistants/id-1'));
  expect(sent(fetcher).body).toEqual({ status: 'active', open: true });
});

it('a private wishlist offers the link; an unlisted one has it', async () => {
  answer(200, { data: { id: 'id-1', is_active: true, visibility: 'unlisted' } });
  show('wishlist', { is_active: true, visibility: 'private' });
  expect(share()).toBeNull();
  fireEvent.click(screen.getByText('Let anyone with the link see it'));
  expect(await screen.findByText('It’s ready.')).toBeInTheDocument();
  expect(screen.getByText(/Anyone with the link can see/)).toBeInTheDocument();
  expect(share()).toBe('/wishlists/id-1');
});

it('a private group is for its members, and gives no link that would 404', () => {
  show('group', { is_public: false, slug: 'choir' });
  expect(screen.getByText('Only its members can see it.')).toBeInTheDocument();
  expect(share()).toBeNull();
});

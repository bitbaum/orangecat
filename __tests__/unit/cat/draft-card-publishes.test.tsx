// @vitest-environment jsdom
/** The Cat's draft card says what the stored row says, and "Open full form" keeps the draft. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const push = vi.fn();
const search = new URLSearchParams();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/',
  useSearchParams: () => search,
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/hooks/useUserCurrency', () => ({ useUserCurrency: () => 'CHF' }));
vi.mock('@/hooks/useSellerPaymentMethods', () => ({
  useSellerPaymentMethods: () => ({ hasWallet: true, otherWays: 0, payable: true }),
}));
vi.mock('@/components/share/ShareLinkCard', () => ({
  ShareLinkCard: ({ path }: { path: string }) => <div data-testid="share">{path}</div>,
}));
vi.mock('@/lib/analytics', () => ({ entityEvents: { published: vi.fn() } }));

import { PrefilledFormCard } from '@/components/ai-chat/ModernChatPanel/components/PrefilledFormCard';
import type { PrefillProposal } from '@/components/ai-chat/ModernChatPanel/types';
import { STORAGE_KEYS } from '@/config/storage-keys';

const show = (entityType: string, data: Record<string, unknown>) =>
  render(
    <PrefilledFormCard
      proposal={{ entityType, sourceDescription: 'x', data } as unknown as PrefillProposal}
    />
  );
type Call = { url: string; method?: string; body: Record<string, unknown> };
/** Answers in order; records what was asked. */
const server = (...answers: [number, unknown][]) => {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push({ url, method: init.method, body: JSON.parse(String(init.body)) });
      const [status, body] = answers[calls.length - 1];
      return new Response(JSON.stringify(body), { status });
    })
  );
  return calls;
};
const share = () => screen.queryByTestId('share')?.textContent ?? null;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

it('publishes a loan through the status endpoint and shares the page that opens', async () => {
  const calls = server(
    [201, { success: true, data: { id: 'l1', status: 'draft', is_public: false } }],
    [200, { data: { id: 'l1', status: 'active', is_public: true } }]
  );
  show('loan', { title: 'Van loan' });
  fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
  await waitFor(() => expect(share()).toBe('/loans/l1'));
  expect(calls.map(c => [c.method, c.url])).toEqual([
    ['POST', '/api/loans'],
    ['PATCH', '/api/entities/loan/l1/status'],
  ]);
});

it('says the draft is saved and why it was not published', async () => {
  server(
    [201, { success: true, data: { id: 'p1', status: 'draft' } }],
    [400, { error: { message: 'Add a price first.' } }]
  );
  show('product', { title: 'Lamp', price: 5 });
  fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
  expect(await screen.findByText('Draft saved: Lamp')).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent('Add a price first.');
  expect(share()).toBeNull();
  expect(screen.queryByText(/published/)).toBeNull();
});

it('a bot is saved for its owner in one step, and is not called published', async () => {
  const calls = server([
    201,
    { success: true, data: { id: 'b1', status: 'active', is_public: false } },
  ]);
  show('ai_assistant', { title: 'Virtual tutor' });
  expect(screen.queryByText('Save draft')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText(/Only you can see it/)).toBeInTheDocument();
  expect(calls).toHaveLength(1);
  expect(share()).toBeNull();
});

it('hands the form the same values it would have saved', async () => {
  show('service', { title: 'Haircut', price: 60 });
  fireEvent.click(screen.getByText(/Open full form/));
  await waitFor(() => expect(push).toHaveBeenCalled());
  const draft = JSON.parse(localStorage.getItem(STORAGE_KEYS.ENTITY_PREFILL('service'))!);
  expect(draft).toMatchObject({ title: 'Haircut', fixed_price: 60 });
  expect(draft).not.toHaveProperty('price');
});

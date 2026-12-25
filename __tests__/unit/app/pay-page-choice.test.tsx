// @vitest-environment jsdom
/**
 * The payer chooses how to pay (walked on orangecat.ch with two accounts,
 * 2026-12-25): Bitcoin was the page and Twint a line under it. Now every way
 * is offered as an equal and none is chosen for them.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { PayPageClient } from '@/app/(public)/pay/[username]/PayPageClient';
import { PAY_COPY } from '@/config/pay';
import { PAYMENT_FLOW_COPY } from '@/config/payment-flow';

const flowAmounts: number[] = [];
vi.mock('@/components/payment/PayFlow', () => ({
  PayFlow: (p: { initialAmountBtc: number; onAmountChange: (n: number) => void }) => {
    flowAmounts.push(p.initialAmountBtc);
    return <button onClick={() => p.onAmountChange(0.5)}>bitcoin flow</button>;
  },
}));
vi.mock('@/components/money/AmountField', () => ({ AmountField: () => <div>amount</div> }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'ben' }, hydrated: true }) }));
vi.mock('@/hooks/useUserCurrency', () => ({ useUserCurrency: () => 'CHF' }));
vi.mock('@/hooks/useCurrencyConversion', () => ({
  useCurrencyConversion: () => ({
    convertFromBTC: (btc: number) => btc * 100_000,
    convertToBTC: (n: number) => n / 100_000,
  }),
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('amount=0.0001&request=r1'),
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/pay/anna',
}));

const twint = {
  id: 'm1',
  method: 'twint' as const,
  handle: '+41790000000',
  label: null,
  visibility: 'on_request' as const,
};
const base = { username: 'anna', recipientName: 'Anna', recipientId: 'anna', methods: [twint] };
const asked = { id: 'r1', claimedWith: null };

beforeEach(() => {
  flowAmounts.length = 0;
});

describe('paying someone who takes several ways', () => {
  it('asks how, and picks nothing itself', () => {
    render(<PayPageClient {...base} canReceive />);
    const ways = screen.getAllByRole('radio') as HTMLInputElement[];
    expect(ways).toHaveLength(2);
    expect(ways.some(w => w.checked)).toBe(false);
    expect(screen.queryByText('bitcoin flow')).toBeNull();
  });

  it('typing an amount does not restart the Bitcoin form', () => {
    render(<PayPageClient {...base} canReceive />);
    fireEvent.click(screen.getByRole('radio', { name: /Bitcoin/ }));
    fireEvent.click(screen.getByText('bitcoin flow'));
    expect(new Set(flowAmounts)).toEqual(new Set([0.0001]));
  });

  it('anyone can say they paid, once there is an amount', () => {
    const { unmount } = render(<PayPageClient {...base} canReceive payerRequest={asked} />);
    fireEvent.click(screen.getByRole('radio', { name: /Twint/ }));
    expect(screen.getByRole('button', { name: PAYMENT_FLOW_COPY.iPaid })).toBeTruthy();
    unmount();
    render(<PayPageClient {...base} canReceive />);
    fireEvent.click(screen.getByRole('radio', { name: /Twint/ }));
    const paid = screen.getByRole('button', { name: PAYMENT_FLOW_COPY.iPaid });
    // The link carries an amount, so there is one.
    expect((paid as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('paying someone who takes one way', () => {
  it('needs no question', () => {
    render(<PayPageClient {...base} canReceive={false} />);
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByText('+41790000000')).toBeTruthy();
  });
});

it('does not offer to pay again what was already reported', () => {
  render(<PayPageClient {...base} canReceive payerRequest={{ id: 'r1', claimedWith: 'Twint' }} />);
  expect(screen.getByText(PAY_COPY.requestClaimedBody('Anna', 'Twint'))).toBeTruthy();
  expect(screen.queryAllByRole('radio')).toHaveLength(0);
});

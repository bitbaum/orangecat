// @vitest-environment jsdom
/**
 * The payer chooses how to pay (walked on orangecat.ch with two accounts,
 * 2026-12-25): Bitcoin was the page and Twint a line under it. One way is open
 * so that paying takes a tap, and with two or three ways each is named beside
 * it: "1 other way" never told a payer without Bitcoin that it was Twint.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { PayPageClient } from '@/app/(public)/pay/[username]/PayPageClient';
import { PAY_COPY } from '@/config/pay';
import { PAYMENT_FLOW_COPY } from '@/config/payment-flow';
import { PAYMENT_METHODS_COPY } from '@/config/payment-methods';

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

const chooseTwint = () => fireEvent.click(screen.getByRole('button', { name: 'Twint' }));

beforeEach(() => {
  window.localStorage.clear();
  flowAmounts.length = 0;
});

describe('paying someone who takes several ways', () => {
  it('opens the way with the fewest steps, and names the other beside it', () => {
    render(<PayPageClient {...base} canReceive />);
    expect(screen.getByText('bitcoin flow')).toBeTruthy();
    // Both by name, with no list to open first.
    expect(screen.queryByRole('button', { name: PAYMENT_METHODS_COPY.otherWays(1) })).toBeNull();
    expect(screen.getByRole('button', { name: 'Bitcoin' }).getAttribute('aria-pressed')).toBe(
      'true'
    );
    chooseTwint();
    expect(screen.queryByText('bitcoin flow')).toBeNull();
    expect(screen.getByText('+41790000000')).toBeTruthy();
  });

  it('typing an amount does not restart the Bitcoin form', () => {
    render(<PayPageClient {...base} canReceive />);
    fireEvent.click(screen.getByText('bitcoin flow'));
    expect(new Set(flowAmounts)).toEqual(new Set([0.0001]));
  });

  it('anyone can say they paid, once there is an amount', () => {
    const { unmount } = render(<PayPageClient {...base} canReceive payerRequest={asked} />);
    chooseTwint();
    expect(screen.getByRole('button', { name: PAYMENT_FLOW_COPY.iPaid })).toBeTruthy();
    unmount();
    // Twint was used just now on this device, so it is what opens.
    render(<PayPageClient {...base} canReceive />);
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

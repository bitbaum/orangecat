/** @vitest-environment jsdom */
/** What people read and can tap: savings turns, and each step of a deal that went wrong. */

import { render, screen } from '@testing-library/react';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('@/hooks/useDisplayDate', () => ({
  useDisplayDate: () => ({ formatDate: (d: string) => d.slice(0, 10) }),
}));

import { DealProblem } from '@/components/deals/DealProblem';
import { GatheringCircle } from '@/components/savings/GatheringCircle';
import { SavingsTurns } from '@/components/savings/SavingsTurns';
import type { DealProblemView } from '@/config/deal-problems';
import type { SavingsPaymentState, SavingsView } from '@/config/savings';

const person = (name: string) => ({ userId: name, name, username: name });
const [ana, ben, cleo] = ['Ana', 'Ben', 'Cleo'].map(person);
const turn = (n: number, to: typeof ana, state: SavingsPaymentState) => ({
  turn: n,
  on: `2027-0${n}-01`,
  to,
  payments: [ana, ben, cleo].filter(p => p !== to).map(p => ({ person: p, state })),
});
const circle: SavingsView = {
  id: 'c',
  amount: 100,
  currency: 'CHF',
  every: 'month',
  state: 'running',
  mine: false,
  joined: true,
  people: [ana, ben, cleo],
  turns: [turn(1, ana, 'late'), turn(2, ben, 'waiting'), turn(3, cleo, 'waiting')],
  now: 1,
};
const noop = async () => undefined;

describe('a savings circle', () => {
  it('says whom to pay now, and nothing about turns that are not on yet', () => {
    render(<SavingsTurns circle={circle} myId="Ben" onStep={noop} busy={false} />);
    expect(screen.getByText(/^Pay Ana/)).toBeInTheDocument();
    expect(screen.queryByText(/^Pay Cleo/)).toBeNull();
    expect(screen.getByRole('button', { name: 'I have paid' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Received/ })).toBeNull();
  });

  it('lets the one whose turn it is confirm each payment', () => {
    render(<SavingsTurns circle={circle} myId="Ana" onStep={noop} busy={false} />);
    expect(screen.getAllByRole('button', { name: 'Received' })).toHaveLength(2);
    expect(screen.queryByText(/^Pay /)).toBeNull();
  });

  it('says what can go wrong before anybody joins', () => {
    const open = { ...circle, state: 'gathering' as const, joined: false, turns: [], now: null };
    render(<GatheringCircle circle={open} onStep={noop} busy={false} />);
    expect(screen.getByText(/cannot get the money back/)).toBeInTheDocument();
  });
});

describe('a deal that went wrong', () => {
  const view: DealProblemView = {
    id: 'x',
    dealTitle: 'A bike',
    me: 'provider',
    openedBy: 'customer',
    people: { customer: person('Kai'), provider: person('Mira') },
    stories: { customer: 'It never came.', provider: null },
    helper: null,
    decision: null,
    sortedAt: null,
    can: ['answer', 'name'],
  };

  it('shows the other side’s words and room to answer', () => {
    render(<DealProblem view={view} />);
    expect(screen.getByText('It never came.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send my side' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'It is sorted' })).toBeNull();
  });

  it('asks the person both chose, and shows no story before their yes', () => {
    const helper = {
      ...person('Lea'),
      namedBy: 'customer' as const,
      agreed: true,
      accepted: false,
    };
    const asked = { ...view, me: 'helper' as const, helper, can: ['accept' as const] };
    render(<DealProblem view={{ ...asked, stories: { customer: null, provider: null } }} />);
    expect(screen.getByRole('button', { name: 'Yes, I will decide' })).toBeInTheDocument();
    expect(screen.queryByText(/What Kai wrote/)).toBeNull();
  });
});

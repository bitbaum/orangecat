// @vitest-environment jsdom
/**
 * The pay block on a project's page is for one account: the payee the server
 * resolved. With nobody to pay there is no block, so a page that says it
 * cannot receive funds does not show a pay form beside that sentence.
 */

import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import { ProjectPayBlock } from '@/components/project/ProjectPayBlock';

const seen = vi.hoisted(() => ({ payment: [] as Array<Record<string, unknown>> }));

vi.mock('@/components/payment', () => ({
  PublicEntityPaymentSection: (props: Record<string, unknown>) => {
    seen.payment.push(props);
    return <div data-testid="pay-form" />;
  },
}));
vi.mock('@/components/together/TogetherSection', () => ({
  TogetherSection: ({
    project,
    children,
  }: {
    project: { payeeId: string | null };
    children: ReactNode;
  }) => (
    <div data-testid="together" data-payee={project.payeeId ?? ''}>
      {children}
    </div>
  ),
}));

const project = {
  id: 'p1',
  title: 'A shop',
  status: 'active',
  goal_amount: null,
  currency: 'CHF',
  // Whoever set the page up. Nothing in the pay block may read it.
  user_id: 'user-helper',
};
const base = {
  project,
  recipientName: 'Maria',
  sellerReceive: null,
  otherMethods: [{ id: 'twint-1', kind: 'twint', label: 'Twint' }] as never,
  together: null,
  isOwner: false,
  onShare: () => undefined,
};

beforeEach(() => {
  seen.payment.length = 0;
});

describe('the pay block of a project', () => {
  it('is not there when nobody can be paid', () => {
    const { container } = render(<ProjectPayBlock {...base} payeeUserId={null} />);

    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByTestId('pay-form')).toBeNull();
    expect(seen.payment).toEqual([]);
  });

  it('is for the resolved payee, not for whoever created the row', () => {
    render(<ProjectPayBlock {...base} payeeUserId="user-owner" />);

    expect(screen.getByTestId('pay-form')).toBeInTheDocument();
    expect(screen.getByTestId('together').dataset.payee).toBe('user-owner');
    expect(seen.payment[0]).toMatchObject({
      entityType: 'project',
      entityId: 'p1',
      sellerUserId: 'user-owner',
      sellerProfileId: 'user-owner',
    });
    expect(JSON.stringify(seen.payment[0])).not.toContain('user-helper');
  });
});

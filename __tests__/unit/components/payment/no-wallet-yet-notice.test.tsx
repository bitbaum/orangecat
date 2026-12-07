// @vitest-environment jsdom
/**
 * Public detail pages said "user_2240577766b2 hasn't connected a wallet yet."
 * (a wishlist, 2026-12-07): the owner's minted handle printed as a name. The
 * page now passes `chosenName(owner.name, owner.username)` as the payee, and a
 * null there reads as "The owner".
 */
import { cleanup, render, screen } from '@testing-library/react';
import { NoWalletYetNotice } from '@/components/payment/NoWalletYetNotice';
import { chosenName } from '@/utils/byline';

function noticeFor(name: string | null, username: string | null) {
  render(<NoWalletYetNotice payee={chosenName(name, username) ?? undefined} />);
}

describe('NoWalletYetNotice names the owner only by a name they chose', () => {
  afterEach(cleanup);

  it('uses the display name', () => {
    noticeFor('Mira Keller', 'user_2240577766b2');
    expect(screen.getByText("Mira Keller hasn't connected a wallet yet.")).toBeInTheDocument();
  });

  it('uses a handle the owner chose when there is no display name', () => {
    noticeFor(null, 'mira');
    expect(screen.getByText("mira hasn't connected a wallet yet.")).toBeInTheDocument();
  });

  it('says "The owner" when the only name is a minted handle', () => {
    noticeFor(null, 'user_2240577766b2');
    expect(screen.getByText("The owner hasn't connected a wallet yet.")).toBeInTheDocument();
    expect(screen.queryByText(/user_2240577766b2/)).toBeNull();
  });

  it('says "The owner" when the minted handle was copied into the name too', () => {
    noticeFor('user_2240577766b2', 'user_2240577766b2');
    expect(screen.getByText("The owner hasn't connected a wallet yet.")).toBeInTheDocument();
  });
});

describe('chosenName', () => {
  it('is null when there is nothing but a minted handle', () => {
    expect(chosenName('  ', 'user_df091395b2ca')).toBeNull();
    expect(chosenName(null, null)).toBeNull();
  });
});

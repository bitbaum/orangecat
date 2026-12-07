// @vitest-environment jsdom
/**
 * Asked where money sent to his Lightning address lands, the owner of four
 * wallets could not tell from the wallets page. Each card now says it.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PaymentsLandHere } from '@/components/wallets/WalletManager/components/PaymentsLandHere';
import { pickOnchainWallet } from '@/domain/payments/walletResolutionService';

const ZPUB =
  'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';
const ADDRESS = 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh';

describe('PaymentsLandHere', () => {
  it('names the Lightning address that pays into this wallet', () => {
    render(<PaymentsLandHere lightningAddress="cato@orangecat.ch" />);
    expect(screen.getByText('Payments to cato@orangecat.ch land here.')).toBeTruthy();
  });

  it('says a key hands each payer a fresh address', () => {
    render(<PaymentsLandHere onchain isKey />);
    expect(screen.getByText(/each at a fresh address from this key/)).toBeTruthy();
  });

  it('says nothing on a wallet that receives neither', () => {
    const { container } = render(<PaymentsLandHere />);
    expect(container.textContent).toBe('');
  });
});

describe('pickOnchainWallet', () => {
  it('prefers a key over a plain address that comes first', () => {
    const picked = pickOnchainWallet([
      { id: 'addr', address_or_xpub: ADDRESS, wallet_type: 'address' },
      { id: 'key', address_or_xpub: ZPUB, wallet_type: 'xpub' },
    ]);
    expect(picked?.id).toBe('key');
  });

  it('falls back to any wallet with an on-chain destination', () => {
    const picked = pickOnchainWallet([
      { id: 'ln', address_or_xpub: null, wallet_type: 'lightning' },
      { id: 'addr', address_or_xpub: ADDRESS, wallet_type: 'address' },
    ]);
    expect(picked?.id).toBe('addr');
  });

  it('finds none when nothing is on-chain', () => {
    expect(
      pickOnchainWallet([{ id: 'ln', address_or_xpub: null, wallet_type: 'lightning' }])
    ).toBeUndefined();
  });
});

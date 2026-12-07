/**
 * What a supporter and an owner are told when one wallet serves several pages.
 */
import { describe, it, expect } from 'vitest';
import { SHARED_WALLET_PICKER_COPY, sharedWalletSentence } from '@/config/cause-ledger';

describe('sharedWalletSentence', () => {
  it('says nothing for a wallet that receives for this alone', () => {
    expect(
      sharedWalletSentence({ otherEntities: 0, alsoPersonal: false }, 'Cat shelter')
    ).toBeNull();
  });

  it('names who else the wallet receives for', () => {
    const s = sharedWalletSentence({ otherEntities: 4, alsoPersonal: true }, 'Cat shelter');
    expect(s).toContain('4 other pages and its owner personally');
    expect(s).toContain('Payments made for Cat shelter are recorded apart');
  });
});

describe('SHARED_WALLET_PICKER_COPY', () => {
  it('points a plain-address owner to a separate account from the same backup phrase', () => {
    expect(SHARED_WALLET_PICKER_COPY.address(2)).toMatch(/same backup phrase/);
  });

  it('tells a key owner sharing is fine and traceable', () => {
    expect(SHARED_WALLET_PICKER_COPY.key(1)).toMatch(/1 other page\b.*what was spent/);
  });
});

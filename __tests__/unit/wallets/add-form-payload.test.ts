/**
 * The add-wallet form sends all three handle fields and leaves the unused ones
 * empty. The schema refused an empty connection field, so every wallet added
 * through the form that was not a connection failed with "Invalid input".
 * Found by saving the form in a browser; API calls that omitted the field
 * passed the whole time.
 */
import { describe, it, expect } from 'vitest';
import { walletCreateSchema } from '@/lib/validation/finance';

const PROFILE = '11111111-1111-4111-8111-111111111111';
const form = (handles: Record<string, string>) => ({
  profile_id: PROFILE,
  label: 'Main',
  category: 'general',
  address_or_xpub: '',
  lightning_address: '',
  nwc_connection_uri: '',
  ...handles,
});

describe('walletCreateSchema, as the add form calls it', () => {
  it('accepts an address with the other handles empty', () => {
    expect(
      walletCreateSchema.safeParse(
        form({ address_or_xpub: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh' })
      ).success
    ).toBe(true);
  });

  it('accepts a Lightning address with the other handles empty', () => {
    expect(walletCreateSchema.safeParse(form({ lightning_address: 'me@wallet.com' })).success).toBe(
      true
    );
  });

  it('still refuses a connection field that holds something else', () => {
    expect(
      walletCreateSchema.safeParse(form({ nwc_connection_uri: 'https://example.com' })).success
    ).toBe(false);
  });

  it('still refuses a form with no handle at all', () => {
    expect(walletCreateSchema.safeParse(form({})).success).toBe(false);
  });
});

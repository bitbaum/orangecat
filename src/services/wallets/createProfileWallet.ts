/**
 * Create a profile receive destination from the paste form.
 *
 * Sends only the handle the user actually pasted: a Lightning address, an
 * on-chain address or a connection link, any one of which is a wallet.
 */

import { API_ROUTES } from '@/config/api-routes';
import { unwrapApiResponse } from '@/lib/api/client-response';
import type { Wallet, WalletFormData } from '@/types/wallet';

interface CreatedWalletPayload {
  wallet?: Wallet;
}

/**
 * The form's data without the handles left blank. An empty string is not an
 * address, and the create schema refuses one; both save paths send this.
 */
export function withoutBlankHandles(data: WalletFormData): Record<string, unknown> {
  const body: Record<string, unknown> = { ...data };
  for (const key of [
    'address_or_xpub',
    'lightning_address',
    'nwc_connection_uri',
    'description',
  ] as const) {
    const value = body[key];
    if (typeof value !== 'string' || value.trim() === '') {
      delete body[key];
    }
  }
  return body;
}

export async function createProfileWallet(
  profileId: string,
  data: WalletFormData
): Promise<Wallet> {
  const body: Record<string, unknown> = {
    ...withoutBlankHandles(data),
    profile_id: profileId,
    label: data.label?.trim() || 'Main',
  };

  const res = await fetch(API_ROUTES.WALLETS.BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const payload = await unwrapApiResponse<CreatedWalletPayload>(
    res,
    'Could not save that destination.'
  );
  if (!payload.wallet?.id) {
    throw new Error('Could not save that destination.');
  }
  return payload.wallet;
}

/** Heidi's side of selling its plans here: its prices, and the signed receipt that starts one. */
import { randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import {
  HEIDI_PASSES,
  HEIDI_PRICES_URL,
  HEIDI_RECEIPT_URL,
  HEIDI_URL,
  heidiPassTags,
  type HeidiPlan,
} from '@/config/heidi-passes';
import { OAUTH_ISSUER, OAUTH_SIGNING_ALG } from '@/lib/oauth/config';
import { getSigningKey } from '@/lib/oauth/keys';
import { logger } from '@/utils/logger';
import { planProductId } from './product';

/**
 * A receipt is signed with the key our sign-ins are signed with, whose public
 * half anybody can read. It has an issuer and a type of its own, so neither a
 * receipt nor a sign-in can be passed off as the other.
 */
export const RECEIPT_ISSUER = `${OAUTH_ISSUER}/receipts`;
export const RECEIPT_TYPE = 'purchase+jwt';

/** What Heidi asks for this plan now, or null when it cannot say. */
async function heidiPrice(plan: HeidiPlan): Promise<number | null> {
  try {
    const response = await fetch(HEIDI_PRICES_URL, {
      signal: AbortSignal.timeout(4_000),
      cache: 'no-store',
    });
    const body = (await response.json()) as {
      plans?: { plan?: string; price?: number; currency?: string }[];
    };
    const price = body.plans?.find(p => p.plan === plan && p.currency === 'CHF')?.price;
    return typeof price === 'number' && price > 0 ? price : null;
  } catch (error) {
    logger.warn('[plans] Heidi did not say its prices', { error: String(error) });
    return null;
  }
}

/** The product to buy for a Heidi plan, at Heidi's price. */
export function heidiPassProductId(plan: HeidiPlan): Promise<string | null> {
  return planProductId(`heidi:${plan}`, async () => {
    const pass = HEIDI_PASSES.find(p => p.plan === plan);
    if (!pass) {
      return null;
    }
    return {
      title: pass.title,
      description: pass.description,
      price: await heidiPrice(plan),
      fallbackPrice: pass.price,
      currency: 'CHF',
      tags: heidiPassTags(plan, pass.days),
    };
  });
}

export interface HeidiReceipt {
  paymentId: string;
  order: string;
  plan: string;
  days: number;
  price: number;
  currency: string;
  paidAt: string;
}

export async function signHeidiReceipt(receipt: HeidiReceipt): Promise<string> {
  const { privateKey, kid } = await getSigningKey();
  return new SignJWT({
    order: receipt.order,
    plan: receipt.plan,
    days: receipt.days,
    price: receipt.price,
    currency: receipt.currency,
    paid_at: receipt.paidAt,
  })
    .setProtectedHeader({ alg: OAUTH_SIGNING_ALG, typ: RECEIPT_TYPE, kid })
    .setIssuer(RECEIPT_ISSUER)
    .setAudience(HEIDI_URL)
    .setJti(receipt.paymentId)
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(privateKey);
}

/** Give Heidi the receipt. Heidi grants once per payment, so sending it again is safe. */
export async function sendHeidiReceipt(
  receipt: HeidiReceipt
): Promise<{ ok: boolean; status: number | null; error?: string }> {
  try {
    const response = await fetch(HEIDI_RECEIPT_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-request-id': randomUUID() },
      body: JSON.stringify({ receipt: await signHeidiReceipt(receipt) }),
      signal: AbortSignal.timeout(12_000),
      redirect: 'error',
    });
    return response.ok
      ? { ok: true, status: response.status }
      : { ok: false, status: response.status, error: (await response.text()).slice(0, 300) };
  } catch (error) {
    return { ok: false, status: null, error: String(error).slice(0, 300) };
  }
}

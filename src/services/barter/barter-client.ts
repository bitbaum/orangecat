/**
 * Browser client for barter contracts.
 */

import { API_ROUTES } from '@/config/api-routes';
import { unwrapApiResponse } from '@/lib/api/client-response';
import type { BarterResponse, CreateBarterInput, DeliveryAction } from '@/config/barter';
import type { BarterView } from '@/domain/barter/barterService';

export type { BarterView };

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export async function fetchBarters(): Promise<BarterView[]> {
  const res = await fetch(API_ROUTES.BARTER.BASE);
  const { barters } = await unwrapApiResponse<{ barters: BarterView[] }>(
    res,
    'Could not load your barters.'
  );
  return barters;
}

export async function fetchBarter(id: string): Promise<BarterView> {
  const res = await fetch(API_ROUTES.BARTER.BY_ID(id));
  const { barter } = await unwrapApiResponse<{ barter: BarterView }>(
    res,
    'Could not load that barter.'
  );
  return barter;
}

export async function proposeBarter(input: CreateBarterInput): Promise<string> {
  const res = await fetch(API_ROUTES.BARTER.BASE, json('POST', input));
  const { id } = await unwrapApiResponse<{ id: string }>(res, 'Could not send that proposal.');
  return id;
}

export async function answerBarter(id: string, action: BarterResponse): Promise<void> {
  const res = await fetch(API_ROUTES.BARTER.BY_ID(id), json('PATCH', { action }));
  await unwrapApiResponse<unknown>(res, 'Could not answer that barter.');
}

export async function stepDelivery(
  id: string,
  deliveryId: string,
  action: DeliveryAction
): Promise<void> {
  const res = await fetch(API_ROUTES.BARTER.DELIVERY(id, deliveryId), json('PATCH', { action }));
  await unwrapApiResponse<unknown>(res, 'Could not update that delivery.');
}

/**
 * What we tell Loki when money settles.
 *
 * `sendLokiGrant`: a Loki plan was paid for. Loki's
 * /api/orangecat/entitlement checks the HMAC, maps the buyer's actor to its
 * user and starts the plan for `periodDays`. Idempotent there by `externalId`
 * (the payment), so it can be sent until it is answered.
 * `notifyLokiProjectFunding`: a Loki-linked project was funded.
 *
 * Both need ORANGECAT_WEBHOOK_SECRET, shared with Loki.
 */
import { postSignedToLoki } from './signed-post';
import { getAdminClient } from '@/lib/supabase/admin';
import { getEntityMetadata, type EntityType } from '@/config/entity-registry';
import { logger } from '@/utils/logger';
import type { PaymentIntent } from '@/domain/payments/types';
import { getUserActorId } from '@/domain/actors';

const LOKI_URL =
  process.env.LOKI_ENTITLEMENT_URL || 'https://loki.orangecat.ch/api/orangecat/entitlement';

const LOKI_EVENTS_URL =
  process.env.LOKI_EVENTS_URL || 'https://loki.orangecat.ch/api/orangecat/events';

/**
 * Settled-payment signal for Loki-linked projects: when money lands on
 * an OC project that a Loki project published itself as, tell the fleet —
 * settled funding is the ground-truth signal the capability layer can't derive
 * on its own. Loki drops events for unlinked entities, so we send for
 * every settled project payment and let the receiver filter. Same shared
 * secret, fire-and-forget, inert until ORANGECAT_WEBHOOK_SECRET is set.
 */
export async function notifyLokiProjectFunding(pi: PaymentIntent): Promise<void> {
  const secret = process.env.ORANGECAT_WEBHOOK_SECRET;
  if (!secret) {
    return;
  }
  const meta = getEntityMetadata(pi.entity_type as EntityType);
  // Funding on a project, or a service bought outright: a builder booked
  // through Loki is paid through a service in their own name, and the
  // assignment is marked paid from this signal, never from a claim.
  const funded = pi.intent_kind === 'support' && meta.canReceiveSupport;
  const serviceBought = pi.intent_kind === 'purchase' && pi.entity_type === 'service';
  if (!funded && !serviceBought) {
    return;
  }

  try {
    const result = await postSignedToLoki(LOKI_EVENTS_URL, {
      type: 'payment.settled',
      entityType: pi.entity_type,
      entityId: pi.entity_id,
      title: pi.description ?? undefined,
      amountBtc: String(pi.amount_btc ?? ''),
      externalId: pi.id,
    });
    if (!result.ok) {
      logger.warn('[loki-funding] Loki rejected event', {
        piId: pi.id,
        status: result.status,
      });
    }
  } catch (err) {
    logger.error('[loki-funding] notify failed (non-fatal)', {
      piId: pi.id,
      error: (err as Error).message,
    });
  }
}

/**
 * Tell Loki to start a paid plan. Who may be told is decided before this
 * (src/services/plans/deliveries.ts): only a plan sold by our own account.
 */
export async function sendLokiGrant(
  pi: PaymentIntent,
  pass: { plan: string; periodDays: number }
): Promise<{ ok: boolean; status: number | null; error?: string }> {
  // The buyer's PERSONAL actor id is what Loki stored as orangecatActorId
  // (= the OIDC id_token.sub). buyer_id is the user id — resolve via admin
  // (headless: no session), never create here.
  const actorId = pi.buyer_id ? await getUserActorId(getAdminClient(), pi.buyer_id) : null;
  if (!actorId) {
    return { ok: false, status: null, error: 'the buyer has no personal actor' };
  }
  const result = await postSignedToLoki(LOKI_URL, {
    actorId,
    plan: pass.plan,
    externalId: pi.id,
    periodDays: pass.periodDays,
    amountBtc: String(pi.amount_btc ?? ''),
  });
  return result.ok
    ? { ok: true, status: result.status }
    : { ok: false, status: result.status, error: result.body || result.error };
}

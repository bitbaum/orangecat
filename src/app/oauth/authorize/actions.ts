'use server';

/**
 * Consent actions for /oauth/authorize.
 *
 * Security: these re-validate EVERYTHING server-side (session, client, exact
 * redirect-uri, allowed scopes) — the hidden form fields are inputs, not trust.
 * The redirect_uri is always re-checked against the client's registered list
 * before we ever redirect to it.
 */
import { redirect } from 'next/navigation';
import { createServerClient } from '@/lib/supabase/server';
import { getOrCreateUserActor } from '@/services/actors/getOrCreateUserActor';
import { findOAuthResources, withheldFromChoices } from '@/lib/oauth/config';
import { authHandoffUrl, authorizePath } from '@/lib/oauth/handoff';
import {
  getClient,
  clientAllowsRedirect,
  grantableScopes,
  createAuthCode,
} from '@/services/auth/oauthProvider';
import { recordGrant } from '@/services/auth/rememberedConsent';
import { getAdminClient } from '@/lib/supabase/admin';
import { sessionMethods } from '@/lib/auth/session-methods';
import { switchSessionTo } from '@/domain/identities/switching';
import { logger } from '@/utils/logger';

function withParams(base: string, params: Record<string, string | undefined>): string {
  const url = new URL(base);
  for (const [k, v] of Object.entries(params)) {
    if (v) {
      url.searchParams.set(k, v);
    }
  }
  return url.toString();
}

export async function approveAuthorization(formData: FormData): Promise<void> {
  const f = (k: string) => {
    const v = formData.get(k);
    return typeof v === 'string' ? v : '';
  };
  const clientId = f('client_id');
  const redirectUri = f('redirect_uri');
  const state = f('state');
  const scopeStr = f('scope');
  const codeChallenge = f('code_challenge');
  const codeChallengeMethod = f('code_challenge_method') || 'S256';
  const nonce = f('nonce');

  // Re-validate the client + redirect from the DB — never trust the form.
  const client = await getClient(clientId);
  if (!client || !clientAllowsRedirect(client, redirectUri)) {
    // Can't safely bounce to an unvalidated URI — fail to a local error page.
    redirect('/oauth/error?reason=invalid_client_or_redirect');
  }

  const {
    data: { user },
  } = await (await createServerClient()).auth.getUser();
  if (!user) {
    // The session ended while this screen was open. Come back to the same
    // question, not to an empty one.
    const { path } = authorizePathFrom(formData);
    redirect(authHandoffUrl({ returnTo: path, clientId }));
  }

  // Mirrors the gate on the authorize page: hidden-field replays must not let
  // an anonymous (email-less) account mint a federated identity.
  if (user!.is_anonymous) {
    redirect('/oauth/error?reason=anonymous_account');
  }

  const resources = findOAuthResources(allOf(formData, 'resource'));
  if (!resources) {
    redirect(withParams(redirectUri, { error: 'invalid_target', state }));
  }
  // The scope field is already narrowed, so an empty one here means someone
  // emptied it — never let that re-expand into the resources' defaults.
  const scopes = scopeStr.trim() ? grantableScopes(client!, scopeStr, resources) : [];
  if (scopes.length === 0) {
    redirect(withParams(redirectUri, { error: 'invalid_scope', state }));
  }

  let target: string;
  try {
    const actor = await getOrCreateUserActor(user!.id);
    // The choice only exists when the screen offered it (`shares_offered`) and
    // the profile scope is being granted. A form without the marker — an older
    // page, a replay — keeps whatever was stored instead of hiding everything.
    const withheld =
      f('shares_offered') === '1' && scopes.includes('profile')
        ? withheldFromChoices(formData.getAll('share'))
        : undefined;
    await recordGrant(user!.id, clientId, scopes, withheld);
    const code = await createAuthCode({
      clientId,
      actorId: actor.id,
      userId: user!.id,
      redirectUri,
      scopes,
      codeChallenge,
      codeChallengeMethod,
      nonce: nonce || null,
      resources: resources.map(r => r.uri),
      deviceName: f('device_name'),
    });
    target = withParams(redirectUri, { code, state });
  } catch (error) {
    logger.error('approveAuthorization failed', error, 'OAuth');
    target = withParams(redirectUri, { error: 'server_error', state });
  }
  redirect(target);
}

export async function denyAuthorization(formData: FormData): Promise<void> {
  const redirectUri = String(formData.get('redirect_uri') ?? '');
  const state = String(formData.get('state') ?? '');
  const clientId = String(formData.get('client_id') ?? '');

  const client = await getClient(clientId);
  if (!client || !clientAllowsRedirect(client, redirectUri)) {
    redirect('/oauth/error?reason=invalid_client_or_redirect');
  }
  redirect(withParams(redirectUri, { error: 'access_denied', state }));
}

/** The hidden fields that make up an authorize request — see page.tsx. */
const AUTHORIZE_FIELDS = [
  'client_id',
  'redirect_uri',
  'scope',
  'state',
  'code_challenge',
  'code_challenge_method',
  'nonce',
  'resource',
  'device_name',
] as const;

/** Every value of a field: `resource` may be there more than once. */
function allOf(formData: FormData, name: string): string[] {
  return formData.getAll(name).filter((v): v is string => typeof v === 'string');
}

/** The authorize request these fields describe, as a path to come back to. */
function authorizePathFrom(formData: FormData): { path: string; clientId?: string } {
  const fields = Object.fromEntries(AUTHORIZE_FIELDS.map(k => [k, allOf(formData, k)]));
  return {
    path: authorizePath({ response_type: 'code', ...fields }),
    clientId: fields.client_id[0],
  };
}

/**
 * "Continue as" — become another identity this person holds (ADR-0014), then
 * land back on this same consent screen as that identity. Nothing is granted
 * or sent to the app; the authorize request is re-validated in full when it is
 * loaded again, and the circle check is the service's, not this form's.
 *
 * The identity is a BOUND argument, not a field: React replaces the name and
 * value of a button that carries a server action, so a `name="continue_as"`
 * on the button never reaches the server.
 */
export async function continueAsIdentity(targetId: string, formData: FormData): Promise<void> {
  const { path } = authorizePathFrom(formData);
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  let switched = false;
  if (user && targetId) {
    const result = await switchSessionTo(
      getAdminClient(),
      supabase,
      { userId: user.id, sessionMethods: await sessionMethods(supabase) },
      targetId
    );
    switched = result.ok;
    if (!result.ok) {
      logger.warn('continueAsIdentity refused', { reason: result.reason }, 'OAuth');
    }
  }
  // Back to the same screen either way. When the switch did not happen it says
  // so there; the reload alone looked like nothing had been pressed.
  redirect(switched ? path : `${path}&identity_switch=failed`);
}

/**
 * "Not you?" — sign out and sign in again, then land back on this same
 * consent screen. Nothing is granted or sent to the app; the authorize request
 * is re-validated in full when it is loaded again.
 */
export async function switchAccount(formData: FormData): Promise<void> {
  const { path, clientId } = authorizePathFrom(formData);
  const { error } = await (await createServerClient()).auth.signOut();
  if (error) {
    logger.error('switchAccount signOut failed', error, 'OAuth');
  }
  redirect(authHandoffUrl({ returnTo: path, clientId }));
}

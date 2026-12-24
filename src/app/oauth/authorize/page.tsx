/**
 * OAuth2 / OIDC authorization endpoint (consent screen).
 *
 * GET /oauth/authorize?response_type=code&client_id&redirect_uri&scope&state
 *   &code_challenge&code_challenge_method=S256&nonce[&resource…][&device_name]
 *
 * `resource` (RFC 8707) says which of OAUTH_RESOURCES the app wants to use —
 * OrangeCat's MCP server, Loki's, or both: it may repeat. It narrows (or, when
 * no scope was asked for, defaults) the scopes to what those accept. Each
 * access token is for one of them, named at the token endpoint.
 *
 * `device_name` is what Settings calls this sign-in ("Anna's laptop"). It is
 * not shown here: it comes from the link, and words from a link do not belong
 * beside the question.
 *
 * Validates the client + redirect BEFORE any redirect (never bounce to an
 * unvalidated URI). Requires the user's Supabase session (else → login with a
 * `from` return). Trusted first-party clients with a remembered grant skip the
 * screen; everyone else approves the requested scopes here.
 */
import { IDENTITIES_COPY, isUnreachableEmail } from '@/config/identities';
import { circleForCaller } from '@/domain/identities/service';
import { sessionMethods } from '@/lib/auth/session-methods';
import { getAdminClient } from '@/lib/supabase/admin';
import { redirect } from 'next/navigation';
import { createServerClient } from '@/lib/supabase/server';
import { DATABASE_TABLES } from '@/config/database-tables';
import { getOrCreateUserActor } from '@/services/actors/getOrCreateUserActor';
import { oauthClientNote } from '@/config/oauth-client-notes';
import { OAUTH_CLIENT_ORIGINS, OAUTH_SCOPES, findOAuthResources } from '@/lib/oauth/config';
import { isLoopbackHost } from '@/lib/oauth/loopback';
import {
  getClient,
  clientAllowsRedirect,
  grantableScopes,
  createAuthCode,
} from '@/services/auth/oauthProvider';
import { hasRememberedGrant, recordGrant } from '@/services/auth/rememberedConsent';
import { cleanDeviceName } from '@/services/auth/signIns';
import { authHandoffUrl, authorizePath } from '@/lib/oauth/handoff';
import { ConsentForm } from './ConsentForm';
import { AddEmailForm } from './AddEmailForm';

type SearchParams = Record<string, string | string[] | undefined>;

function one(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? '') : (v ?? '');
}

/** Where "Allow" leads, in words: an address on this computer says nothing to a person. */
function destination(redirectUri: string): string {
  const { host, hostname } = new URL(redirectUri);
  return isLoopbackHost(hostname) ? `a program on this computer (${host})` : host;
}

function appendParams(base: string, params: Record<string, string>): string {
  const url = new URL(base);
  for (const [k, v] of Object.entries(params)) {
    if (v) {
      url.searchParams.set(k, v);
    }
  }
  return url.toString();
}

export default async function AuthorizePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const clientId = one(sp.client_id);
  const redirectUri = one(sp.redirect_uri);
  const responseType = one(sp.response_type);
  const scopeStr = one(sp.scope);
  const state = one(sp.state);
  const codeChallenge = one(sp.code_challenge);
  const codeChallengeMethod = one(sp.code_challenge_method) || 'S256';
  const nonce = one(sp.nonce);
  const deviceName = one(sp.device_name);
  // What the person already chose on the relying party's own screen — see
  // src/lib/oauth/handoff.ts. Only used to shape the sign-in screen.
  const prompt = one(sp.prompt);
  const loginHint = one(sp.login_hint);
  const idpHint = one(sp.idp_hint);
  // Set by "Continue as" when the switch did not happen (actions.ts).
  const identitySwitchFailed = one(sp.identity_switch) === 'failed';

  // 1) Validate client + redirect FIRST — these gate whether we may redirect at all.
  const client = clientId ? await getClient(clientId) : null;
  if (!client || !clientAllowsRedirect(client, redirectUri)) {
    return (
      <ErrorPanel
        title="This app can't sign you in"
        detail="The application is unknown, disabled, or its return URL isn't registered. Nothing was shared."
      />
    );
  }

  // 2) Past this point, errors can safely go back to the client's redirect_uri.
  if (responseType !== 'code') {
    redirect(appendParams(redirectUri, { error: 'unsupported_response_type', state }));
  }
  if (!codeChallenge || codeChallengeMethod !== 'S256') {
    redirect(appendParams(redirectUri, { error: 'invalid_request', state }));
  }

  // RFC 8707 §2: a resource we don't issue tokens for is `invalid_target`.
  const resources = findOAuthResources(sp.resource);
  if (!resources) {
    redirect(appendParams(redirectUri, { error: 'invalid_target', state }));
  }

  const scopes = grantableScopes(client, scopeStr, resources);
  if (scopes.length === 0) {
    redirect(appendParams(redirectUri, { error: 'invalid_scope', state }));
  }

  // This request, as checked: what every way back to this page carries, and
  // what the form sends along.
  const request = {
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: scopes.join(' '),
    state,
    code_challenge: codeChallenge,
    code_challenge_method: codeChallengeMethod,
    nonce,
    resource: resources.map(r => r.uri),
    device_name: deviceName ? cleanDeviceName(deviceName) : '',
  };

  // 3) Require a logged-in OrangeCat user; otherwise log in and come back here.
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    const returnTo = authorizePath({ response_type: responseType, ...request });
    redirect(authHandoffUrl({ returnTo, prompt, loginHint, idpHint, clientId }));
  }

  // 3.5) Anonymous accounts add an email first. Federating an identity with no
  // email would hand relying parties (Loki, Solon) an unattributable account,
  // so it is asked for here, once, on the same screen — never a dead end.
  if (user.is_anonymous) {
    const returnTo = authorizePath({ response_type: responseType, ...request });
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
        <AddEmailForm clientName={client.name} returnTo={returnTo} />
      </div>
    );
  }

  // 4) Trusted client + remembered grant → skip the screen, mint + redirect.
  // Never without a secret: any program can claim to be a public client, so the
  // person's look at this screen is the only check there is, whatever its row says.
  if (
    client.is_trusted &&
    client.is_confidential &&
    (await hasRememberedGrant(user!.id, clientId, scopes))
  ) {
    const actor = await getOrCreateUserActor(user!.id);
    await recordGrant(user!.id, clientId, scopes);
    const code = await createAuthCode({
      clientId,
      actorId: actor.id,
      userId: user!.id,
      redirectUri,
      scopes,
      codeChallenge,
      codeChallengeMethod,
      nonce: nonce || null,
      resources: request.resource,
      deviceName: request.device_name,
    });
    redirect(appendParams(redirectUri, { code, state }));
  }

  // 5) Show consent — as which account, so a person signed in as the wrong
  // one sees it before allowing, not after.
  const { data: profile } = await supabase
    .from(DATABASE_TABLES.PROFILES)
    .select('username, name')
    .eq('id', user!.id)
    .maybeSingle<{ username: string | null; name: string | null }>();

  // The other identities this person holds (ADR-0014), so they can choose
  // which one signs in to the app without leaving this screen.
  const circle = await circleForCaller(getAdminClient(), {
    userId: user!.id,
    sessionMethods: await sessionMethods(supabase),
  });
  const otherIdentities = circle.members
    .filter(m => m.id !== user!.id)
    .map(m => ({ id: m.id, name: m.name, username: m.username, isMain: m.isHolder }));

  // An identity sits on an address nobody can read, so the app is given no
  // email (oidcProfileClaims). Saying "Read your email address" there would
  // promise the app something it does not get.
  const hasNoEmailToShare = isUnreachableEmail(user!.email);
  const scopeRows = scopes.map(name => {
    const scope = OAUTH_SCOPES.find(s => s.name === name);
    const description =
      name === 'email' && hasNoEmailToShare
        ? IDENTITIES_COPY.noEmailToShare
        : (scope?.description ?? name);
    return { name, description, sensitive: !!scope?.sensitive };
  });

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <ConsentForm
        clientName={client.name}
        selfRegistered={client.registered_via === OAUTH_CLIENT_ORIGINS.dcr}
        redirectHost={destination(redirectUri)}
        account={{
          name: profile?.name ?? null,
          username: profile?.username ?? null,
          // An identity sits on an address nobody can read; it has no email
          // to show.
          email: isUnreachableEmail(user!.email) ? null : (user!.email ?? null),
        }}
        otherIdentities={otherIdentities}
        identitySwitchFailed={identitySwitchFailed}
        policyUri={client.policy_uri ?? null}
        tosUri={client.tos_uri ?? null}
        resources={resources}
        scopes={scopeRows}
        note={oauthClientNote(clientId)}
        hidden={request}
      />
    </div>
  );
}

function ErrorPanel({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12 text-center">
      <h1 className="text-xl font-semibold text-fg-primary">{title}</h1>
      <p className="mt-3 text-sm text-fg-secondary">{detail}</p>
    </div>
  );
}

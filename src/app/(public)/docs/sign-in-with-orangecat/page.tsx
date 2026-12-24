import type { Metadata } from 'next';
import { KeyRound, ShieldCheck, Plug, RefreshCw, ArrowRight } from 'lucide-react';
import { PUBLIC_PAGE_WIDTH, PublicPageHeader } from '@/components/layout/PublicPageHeader';
import { CONTACT_EMAIL, SOURCE_REPO_URL } from '@/config/brand';
import { cn } from '@/lib/utils';
import { OAUTH_SCOPES, OAUTH_TTL } from '@/lib/oauth/config';
import { DCR_LIMITS } from '@/services/auth/oauthRegistration';
import { DesktopSection, SeveralServersSection } from './DesktopSections';
import { Section, Snippet } from './parts';
import { ToolsSection } from './ToolsSection';
import {
  authJsSnippet,
  authorizeSnippet,
  DISCOVERY_PATH,
  meta,
  refreshSnippet,
  registerSnippet,
  revokeSnippet,
  SIGN_IN_SCOPE,
  tokenSnippet,
  userinfoSnippet,
} from './snippets';

export const metadata: Metadata = {
  title: 'Sign in with OrangeCat',
  description:
    'Add "Sign in with OrangeCat" to any site in an afternoon: standard OpenID Connect, self-service registration, one identity across every app.',
};

const accessTokenHours = OAUTH_TTL.accessToken / 3600;
const refreshTokenDays = OAUTH_TTL.refreshToken / 86400;

/**
 * /docs/sign-in-with-orangecat — the developer page for the identity provider.
 *
 * OrangeCat has been a real OpenID Connect provider since 2026-06; Solon, Heidi,
 * Loki, Claude.ai and ChatGPT all sign people in through it. Until this page a
 * site that wanted the button had the standard and nothing else. Everything
 * quoted here is derived from the provider's own config (see snippets.ts), so
 * the page cannot drift from what the server does.
 */
export default function SignInWithOrangeCatPage() {
  return (
    <div className="min-h-screen bg-surface-page">
      <div className={cn(PUBLIC_PAGE_WIDTH.reading, 'pb-16')}>
        <PublicPageHeader
          align="start"
          title="Sign in with OrangeCat"
          lede="One account for every door. Standard OpenID Connect, self-service registration, and the same identity across OrangeCat, Solon, Loki, Heidi and your site."
        />

        <Section icon={Plug} title="What you get">
          <p>
            OrangeCat is an OpenID Connect provider. Any library that speaks OIDC works unchanged:
            point it at the issuer and discovery fills in the rest.
          </p>
          <Snippet label="Discovery">{`${meta.issuer}${DISCOVERY_PATH}`}</Snippet>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>
              <strong className="text-fg-primary">One identity.</strong> The id token&apos;s{' '}
              <code>sub</code> is the person&apos;s OrangeCat actor id, the same value on every site
              that uses this button. Key your users by it. Never by email: two accounts may share
              one, and a person may change theirs.
            </li>
            <li>
              <strong className="text-fg-primary">Passwords are optional.</strong> People sign in
              with an emailed code, Google, GitHub or a password. Forgotten passwords, recovery and
              account deletion are OrangeCat&apos;s problem, not yours.
            </li>
            <li>
              <strong className="text-fg-primary">People stay in control.</strong> Every app that
              signed in as them is listed under Settings → Integrations → Connected apps, with a
              Disconnect button. Honour it (see &ldquo;Sessions&rdquo; below).
            </li>
            <li>
              <strong className="text-fg-primary">Claims.</strong>{' '}
              {meta.claims_supported.join(', ')}. Scope <code>{SIGN_IN_SCOPE}</code> is all a
              sign-in needs.
            </li>
            <li>
              <strong className="text-fg-primary">
                <code>name</code>, <code>preferred_username</code> and <code>picture</code> can be
                missing.
              </strong>{' '}
              People choose what each app is shown and can change it later. A missing claim means
              &ldquo;not given to you&rdquo;, so show nothing and do not ask again; only{' '}
              <code>sub</code> is always there, and it is the one key to store. A change applies the
              next time they sign in to you, so read the claims from every sign-in and clear what is
              no longer sent.
            </li>
          </ul>
        </Section>

        <Section icon={KeyRound} title="Register your app">
          <p>
            <strong className="text-fg-primary">Self-service, right now.</strong> One request
            registers a public client (RFC 7591). No account, no review, no waiting.
          </p>
          <Snippet label="Register">{registerSnippet}</Snippet>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>
              Redirect URIs must be <code>https</code>, or <code>http</code> on the person&apos;s
              own computer for a program that runs there. At most {DCR_LIMITS.maxRedirectUris}.
              Exact match, no wildcards; only the port of a <code>127.0.0.1</code> or{' '}
              <code>[::1]</code> address may differ.
            </li>
            <li>
              No client secret is issued; PKCE (S256) binds each code to the app that asked for it.
            </li>
            <li>
              The consent screen always shows for a self-registered app, says it is unverified, and
              names the host it will send the person back to. Your app&apos;s name is trimmed to{' '}
              {DCR_LIMITS.maxClientNameLength} characters; logos and homepage URLs are not shown.
            </li>
            <li>
              Send <code>policy_uri</code> and <code>tos_uri</code> (<code>https</code> only) and
              the consent screen links them; without them it tells the person your app has published
              neither.
            </li>
          </ul>
          <p>
            <strong className="text-fg-primary">Verified client.</strong> Once your site is live,{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} className="text-fg-primary underline">
              ask for a verified client
            </a>
            : a confidential client with a secret (<code>client_secret_post</code>), your name shown
            without the warning, and consent remembered so returning people skip the screen.
          </p>
        </Section>

        <Section icon={ShieldCheck} title="Add the button">
          <p>
            Label it{' '}
            <strong className="text-fg-primary">&ldquo;Sign in with OrangeCat&rdquo;</strong>, or{' '}
            <strong className="text-fg-primary">&ldquo;Create an account&rdquo;</strong> with{' '}
            <code>prompt=create</code> where the person is new. Add <code>login_hint</code> when you
            already know the email; OrangeCat opens with it filled in.
          </p>
          <Snippet label="Auth.js (Next.js) — what Solon, Heidi and Loki run">
            {authJsSnippet}
          </Snippet>
          <Snippet label="Any OIDC library, or by hand — 1. send the person to">
            {authorizeSnippet}
          </Snippet>
          <Snippet label="2. exchange the code">{tokenSnippet}</Snippet>
          <Snippet label="3. read the profile (or decode the id token)">{userinfoSnippet}</Snippet>
          <p className="text-sm">
            Verify id tokens against <code>{meta.jwks_uri}</code> (RS256). Always send{' '}
            <code>state</code> and PKCE; send <code>nonce</code> and check it in the id token.
          </p>
        </Section>

        <Section icon={RefreshCw} title="Sessions, and taking access back">
          <p>
            Access tokens live {accessTokenHours} hour{accessTokenHours === 1 ? '' : 's'}; refresh
            tokens {refreshTokenDays} days from their last use. A verified app with a secret keeps
            the same refresh token. An app without one (public) gets a new one on every use: store
            it before you use the access token, and make one refresh call at a time. Refresh when
            the access token runs out:
          </p>
          <Snippet label="Refresh">{refreshSnippet}</Snippet>
          <p>
            <strong className="text-fg-primary">
              <code>invalid_grant</code> means the person disconnected your app
            </strong>{' '}
            (or signed out everywhere, or deleted their account). End their session on your site and
            send them back to the button. Any other failure is transient: keep the session and try
            again shortly. A session that never refreshes outlives the person&apos;s decision; that
            is the one mistake to avoid.
          </p>
          <p>
            <strong className="text-fg-primary">If the answer to a refresh never arrived</strong>{' '}
            (the network dropped, the computer went to sleep), send the same refresh token again. A
            public app gets a fresh one, however long ago it was, until the token itself runs out.
            Always keep the newest token you received. An old one sent after a newer one was used,
            or one that was replaced before its first use, looks like a copy in someone else&apos;s
            hands: the answer is <code>invalid_grant</code> and that whole sign-in ends.
          </p>
          <p>
            <strong className="text-fg-primary">When the person signs out of your app</strong>, give
            the refresh token back. For a public app that ends the sign-in on that computer and
            leaves the person&apos;s others alone. A token we do not know also answers 200. An
            access token cannot be taken back and answers <code>unsupported_token_type</code>; it
            runs out by itself.
          </p>
          <Snippet label="Sign out">{revokeSnippet}</Snippet>
        </Section>

        <DesktopSection />
        <SeveralServersSection />
        <ToolsSection />

        <Section icon={KeyRound} title="Scopes">
          <p className="text-sm">
            A sign-in needs only the standard three. The rest let an app act for the person and are
            shown on the consent screen in these words:
          </p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {OAUTH_SCOPES.map(s => (
              <li key={s.name} className="rounded-lg bg-surface-raised p-3 text-sm">
                <code className="text-fg-primary">{s.name}</code>
                <p className="mt-0.5 text-xs text-fg-secondary">{s.description}</p>
              </li>
            ))}
          </ul>
        </Section>

        <div className="rounded-lg border border-default bg-surface-base p-6 text-center">
          <p className="text-fg-secondary">
            Try the whole round trip from a terminal before you write a line:{' '}
            <code>node scripts/oauth/sign-in-roundtrip.mjs</code> in the{' '}
            <a href={SOURCE_REPO_URL} className="text-fg-primary underline" rel="noopener">
              OrangeCat repository
            </a>{' '}
            registers a client, opens the sign-in, exchanges the code, reads the profile and
            refreshes.
          </p>
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-fg-primary"
          >
            Questions, or a verified client <ArrowRight className="h-4 w-4" />
          </a>
        </div>
      </div>
    </div>
  );
}

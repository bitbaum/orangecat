/**
 * Auth hero panel — the marketing column on the left of the sign-in
 * screen. Used to be a 🐾 emoji + hardcoded "Your AI Economic Agent"
 * strings; now derives identity from the brand SSOT and shows the
 * geometric BrandMarkIcon so the auth page rebrands automatically when
 * brand.ts changes.
 *
 * Also surfaces a "← Back to home" link because AppShell suppresses
 * the global header on auth routes — without this the user has no
 * non-browser escape from the form.
 *
 * When another app sent the person (Solon, Loki…), the column speaks for
 * that trip instead: one account, where the password stays, and the way back
 * to the app they came from. OrangeCat's pitch would only confuse them.
 *
 * Last updated: 2026-09-30
 */

import Link from '@/components/ui/Link';
import {
  ArrowLeft,
  CornerDownLeft,
  Globe,
  KeyRound,
  Shield,
  TrendingUp,
  UserRound,
} from 'lucide-react';
import { BrandMarkIcon } from '@/components/shell/BrandMarkIcon';
import { APP_NAME, APP_KICKER, APP_PROMISE, APP_PROMISE_HOW } from '@/config/brand';
import { ROUTES } from '@/config/routes';

const HIGHLIGHTS = [
  { icon: TrendingUp, label: 'Full economic spectrum — exchange, fund, lend, invest, govern' },
  { icon: Globe, label: 'Bitcoin & Lightning native — instant, near-zero-fee, non-custodial' },
  { icon: Shield, label: 'Pseudonymous by default — real identity opt-in, never required' },
] as const;

export interface AuthHeroClient {
  name: string;
  home: string | null;
}

/** One of our own apps that has a name of its own (config/own-apps.ts). */
export interface AuthHeroOwnApp {
  name: string;
  description: string;
}

const ownAppHighlights = (name: string) =>
  [
    { icon: UserRound, label: `One account for ${name} and ${APP_NAME}` },
    { icon: KeyRound, label: 'A password, a code by email or a passkey: whichever you have' },
  ] as const;

const clientHighlights = (name: string) =>
  [
    { icon: UserRound, label: `One account for ${name}, ${APP_NAME} and the apps built with it` },
    { icon: KeyRound, label: `Your password stays here: ${name} never sees it` },
    { icon: CornerDownLeft, label: `Once you are in, you go straight back to ${name}` },
  ] as const;

export function AuthHeroPanel({
  client = null,
  ownApp = null,
}: {
  client?: AuthHeroClient | null;
  ownApp?: AuthHeroOwnApp | null;
}) {
  const highlights = client
    ? clientHighlights(client.name)
    : ownApp
      ? ownAppHighlights(ownApp.name)
      : HIGHLIGHTS;
  return (
    <div className="relative hidden flex-1 flex-col justify-between border-r border-default bg-surface-base p-10 lg:flex lg:p-12">
      {/* The home fold's depth, so signing in feels like the same place. */}
      <div className="oc-public-backdrop" aria-hidden="true" />
      <Link
        href={client?.home ?? ROUTES.HOME}
        className="relative inline-flex items-center gap-1.5 text-sm text-fg-secondary transition-colors hover:text-fg-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        {client?.home ? `Back to ${client.name}` : 'Back to home'}
      </Link>

      <div className="relative max-w-lg">
        <div className="mb-8 text-fg-primary">
          <BrandMarkIcon size={88} animated />
          <p className="ui-kicker mt-6">{client || ownApp ? 'Your account' : APP_KICKER}</p>
          <span className="block text-lg font-medium tracking-tight text-fg-primary">
            {APP_NAME}
          </span>
        </div>

        {/* A paragraph, not a heading: the page's h1 is the form title beside
            it, the only one a phone renders. */}
        <p className="mb-5 font-heading text-4xl font-bold leading-tight tracking-display text-fg-primary lg:text-5xl">
          {client ? `Continue to ${client.name}` : ownApp ? ownApp.name : APP_PROMISE}
        </p>

        <p className="mb-10 text-lg leading-relaxed text-fg-secondary">
          {client
            ? `${client.name} uses your ${APP_NAME} account, so there is only one account and one password to remember.`
            : ownApp
              ? ownApp.description
              : APP_PROMISE_HOW}
        </p>

        <ul className="space-y-3">
          {highlights.map(({ icon: Icon, label }) => (
            <li key={label} className="flex items-start gap-3">
              <div className="mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md border border-subtle bg-surface-raised/40">
                <Icon className="h-4 w-4 text-fg-primary" />
              </div>
              <span className="pt-1 text-sm text-fg-secondary">{label}</span>
            </li>
          ))}
        </ul>
      </div>

      <div />
    </div>
  );
}

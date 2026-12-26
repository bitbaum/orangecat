import type { Metadata } from 'next';
import Link from '@/components/ui/Link';
import {
  Bot,
  Coins,
  Shield,
  Zap,
  Users,
  Database,
  Code2,
  Lock,
  Globe,
  ArrowRight,
} from 'lucide-react';
import { ENTITY_REGISTRY, ENTITY_TYPES as ENTITY_TYPE_KEYS } from '@/config/entity-registry';
import { STACK } from '@/config/stack-versions';
import Button from '@/components/ui/Button';
import { PUBLIC_PAGE_WIDTH, PublicPageHeader } from '@/components/layout/PublicPageHeader';
import { ROUTES } from '@/config/routes';
import { ENTITY_VISIBILITY_SUMMARY } from '@/config/public-visibility';

export const metadata: Metadata = {
  title: 'Documentation',
  description:
    'Platform documentation for OrangeCat — how the AI economic agent works, entity types, payments, and security.',
};

const ENTITY_TYPES = ENTITY_TYPE_KEYS.filter(t => t !== 'wallet') // wallet is infrastructure, not a user-listable entity type
  .map(t => ({ name: ENTITY_REGISTRY[t].name, description: ENTITY_REGISTRY[t].description }));

/**
 * /docs — monochrome surfaces, single Bitcoin Orange accent on the
 * Lightning Network entry where it semantically marks Bitcoin. Every
 * other section icon tile flows through bg-surface-raised + fg-secondary;
 * info boxes use bg-surface-raised/40. Migration 6/N.
 */
export default function DocsPage() {
  return (
    <div className="min-h-screen bg-surface-page pb-12">
      <div className={PUBLIC_PAGE_WIDTH.reading}>
        <PublicPageHeader
          title="Platform Documentation"
          lede="How OrangeCat works — the AI agent, entity system, payments, and security."
        />

        {/* The Cat */}
        <section className="mb-10">
          <div className="flex items-center gap-3 mb-5">
            <div className="p-2 rounded-lg bg-surface-raised border border-subtle">
              <Bot className="h-5 w-5 text-fg-secondary" />
            </div>
            <h2 className="text-2xl font-semibold text-fg-primary">Your Cat — AI Economic Agent</h2>
          </div>
          <div className="bg-surface-base rounded-lg border border-default p-6 space-y-4">
            <p className="text-fg-secondary leading-relaxed">
              Every user and group has a <strong>Cat</strong> — a personal AI agent that understands
              your context and acts on your behalf. The Cat can create entities, draft content,
              search for opportunities, send messages, and coordinate economic activity in plain
              language.
            </p>
            <p className="text-fg-secondary leading-relaxed">
              The Cat reads your authorized data — your own entities, public profiles you interact
              with, and conversations you start. Each thing it can do is set to off, ask first, or
              automatic. Small things, such as adding a to-do or reading your calendar, it does at
              once; the rest it prepares and waits for your confirmation, and anything that moves
              money can never be set to automatic. The{' '}
              <a className="underline" href={ROUTES.FAQ}>
                FAQ
              </a>{' '}
              lists what it does without asking.
            </p>
            <div className="bg-surface-raised/40 border border-subtle rounded-lg p-4">
              <p className="text-sm text-fg-primary font-medium mb-2">Example Cat commands:</p>
              <ul className="text-sm text-fg-secondary space-y-1">
                <li>
                  &ldquo;Create a project for my open-source library with a 0.1 BTC goal&rdquo;
                </li>
                <li>&ldquo;Find investors interested in renewable energy&rdquo;</li>
                <li>&ldquo;Draft a consulting service listing at my usual rate&rdquo;</li>
                <li>&ldquo;Send a message to the group about this week&apos;s proposal&rdquo;</li>
              </ul>
            </div>
          </div>
        </section>

        {/* Entity System */}
        <section className="mb-10">
          <div className="flex items-center gap-3 mb-5">
            <div className="p-2 rounded-lg bg-surface-raised border border-subtle">
              <Coins className="h-5 w-5 text-fg-secondary" />
            </div>
            <h2 className="text-2xl font-semibold text-fg-primary">Entity System</h2>
          </div>
          <div className="bg-surface-base rounded-lg border border-default p-6">
            <p className="text-fg-secondary leading-relaxed mb-5">
              Everything on OrangeCat is an <strong>entity</strong> — a structured unit of economic
              or governance activity. Entities give the Cat a rich world model to read and operate
              on. There are 14 entity types covering the full economic spectrum:
            </p>
            <div className="grid sm:grid-cols-2 gap-3">
              {ENTITY_TYPES.map(entity => (
                <div
                  key={entity.name}
                  className="flex items-start gap-3 p-3 bg-surface-raised rounded-lg"
                >
                  <div className="w-2 h-2 rounded-full bg-fg-primary mt-2 flex-shrink-0" />
                  <div>
                    <span className="font-medium text-fg-primary text-sm">{entity.name}</span>
                    <p className="text-fg-secondary text-xs mt-0.5">{entity.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Payments */}
        <section className="mb-10">
          <div className="flex items-center gap-3 mb-5">
            <div className="p-2 rounded-lg bg-surface-raised border border-subtle">
              <Zap className="h-5 w-5 text-fg-secondary" />
            </div>
            <h2 className="text-2xl font-semibold text-fg-primary">Payments</h2>
          </div>
          <div className="bg-surface-base rounded-lg border border-default p-6 space-y-4">
            <p className="text-fg-secondary leading-relaxed">
              Bitcoin and Lightning Network are the native and preferred payment rails. Once you
              connect a Lightning-capable wallet, your username becomes a Lightning address (e.g.{' '}
              <code className="bg-surface-raised px-1 py-0.5 rounded text-sm font-mono">
                yourname@orangecat.ch
              </code>
              ) anyone can pay at instantly, near-zero-fee. On-chain Bitcoin is also supported.
            </p>
            <p className="text-fg-secondary leading-relaxed">
              You can also list other ways to be paid on your page: Twint, PayPal, a bank account
              and about twenty more. A payer opens that app and pays you there, so nobody needs
              Bitcoin to pay you. Those details are only shown here: nobody but you sees that money
              arrive, so it is not counted toward a goal. Bitcoin payments are seen and counted.
            </p>
            <div className="grid sm:grid-cols-3 gap-4">
              {/* Highlight cards — uniform neutral tiles per migration 6/N */}
              <div className="p-4 bg-surface-raised/40 border border-subtle rounded-lg text-center">
                <p className="font-medium text-fg-primary text-sm">No platform fees</p>
                <p className="text-fg-secondary text-xs mt-1">
                  Payments go directly between parties
                </p>
              </div>
              <div className="p-4 bg-surface-raised/40 border border-subtle rounded-lg text-center">
                <p className="font-medium text-fg-primary text-sm">Non-custodial</p>
                <p className="text-fg-secondary text-xs mt-1">OrangeCat never holds your funds</p>
              </div>
              <div className="p-4 bg-surface-raised/40 border border-subtle rounded-lg text-center">
                <p className="font-medium text-fg-primary text-sm">Auditable settlement</p>
                <p className="text-fg-secondary text-xs mt-1">
                  Confirmed Bitcoin can be publicly verified
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Identity & Privacy */}
        <section className="mb-10">
          <div className="flex items-center gap-3 mb-5">
            <div className="p-2 rounded-lg bg-surface-raised border border-subtle">
              <Shield className="h-5 w-5 text-fg-secondary" />
            </div>
            <h2 className="text-2xl font-semibold text-fg-primary">Identity &amp; Privacy</h2>
          </div>
          <div className="bg-surface-base rounded-lg border border-default p-6 space-y-4">
            <p className="text-fg-secondary leading-relaxed">
              OrangeCat is <strong>pseudonymous by default</strong>. You can participate fully —
              sell, fund, lend, invest, govern — under any identity you choose. Real-name
              verification is opt-in, never required.
            </p>
            <div className="space-y-3">
              <div className="flex items-start gap-3">
                <Lock className="h-5 w-5 text-fg-secondary mt-0.5 flex-shrink-0" />
                <div>
                  <p className="font-medium text-fg-primary text-sm">Row-Level Security</p>
                  <p className="text-fg-secondary text-sm">
                    All database queries are enforced at the database level — one user cannot access
                    another&apos;s private data, even if there is an application bug.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Globe className="h-5 w-5 text-fg-secondary mt-0.5 flex-shrink-0" />
                <div>
                  <p className="font-medium text-fg-primary text-sm">Visibility control</p>
                  <p className="text-fg-secondary text-sm">
                    {ENTITY_VISIBILITY_SUMMARY} Your profile information is also configurable.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Users className="h-5 w-5 text-fg-secondary mt-0.5 flex-shrink-0" />
                <div>
                  <p className="font-medium text-fg-primary text-sm">Authentication</p>
                  <p className="text-fg-secondary text-sm">
                    Handled by Supabase Auth with industry-standard practices. Passwords are hashed
                    and never stored in plaintext.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Groups & Governance */}
        <section className="mb-10">
          <div className="flex items-center gap-3 mb-5">
            <div className="p-2 rounded-lg bg-surface-raised border border-subtle">
              <Users className="h-5 w-5 text-fg-secondary" />
            </div>
            <h2 className="text-2xl font-semibold text-fg-primary">Groups &amp; Governance</h2>
          </div>
          <div className="bg-surface-base rounded-lg border border-default p-6 space-y-4">
            <p className="text-fg-secondary leading-relaxed">
              <strong>Organizations</strong> are shared accounts on OrangeCat with a shared
              identity, treasury, and governance. Members can have different roles, propose and vote
              on decisions, manage shared funds, and run economic activities collectively. Think
              DAOs, cooperatives, clubs, or any collective that needs to coordinate.
            </p>
            <p className="text-fg-secondary leading-relaxed">
              Every group has its own Cat — a group AI agent that coordinates on behalf of the
              collective, same as individual Cats work for users.
            </p>
          </div>
        </section>

        {/* For developers: the identity provider */}
        <section className="mb-10">
          <div className="flex items-center gap-3 mb-5">
            <div className="p-2 rounded-lg bg-surface-raised border border-subtle">
              <Lock className="h-5 w-5 text-fg-secondary" />
            </div>
            <h2 className="text-2xl font-semibold text-fg-primary">Sign in with OrangeCat</h2>
          </div>
          <div className="bg-surface-base rounded-lg border border-default p-6">
            <p className="text-fg-secondary leading-relaxed mb-4">
              OrangeCat is an OpenID Connect provider. Any site can add &ldquo;Sign in with
              OrangeCat&rdquo; with one registration request and a standard OIDC library, and its
              users arrive with the same identity they have on OrangeCat, Solon, Loki and Heidi.
            </p>
            <Link
              href={ROUTES.SIGN_IN_WITH_ORANGECAT}
              className="inline-flex items-center gap-2 text-sm font-medium text-fg-primary"
            >
              Developer guide <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>

        {/* Tech Stack */}
        <section className="mb-10">
          <div className="flex items-center gap-3 mb-5">
            <div className="p-2 rounded-lg bg-surface-raised">
              <Code2 className="h-5 w-5 text-fg-secondary" />
            </div>
            <h2 className="text-2xl font-semibold text-fg-primary">Technology Stack</h2>
          </div>
          <div className="bg-surface-base rounded-lg border border-default p-6">
            <div className="grid sm:grid-cols-2 gap-6">
              <div>
                <h3 className="font-medium text-fg-primary mb-3">Frontend</h3>
                <ul className="space-y-2 text-sm text-fg-secondary">
                  <li className="flex items-center gap-2">
                    <Code2 className="h-4 w-4 text-fg-tertiary" />
                    {STACK.next} (App Router)
                  </li>
                  <li className="flex items-center gap-2">
                    <Code2 className="h-4 w-4 text-fg-tertiary" />
                    {STACK.typescript}
                  </li>
                  <li className="flex items-center gap-2">
                    <Code2 className="h-4 w-4 text-fg-tertiary" />
                    {STACK.tailwind}
                  </li>
                </ul>
              </div>
              <div>
                <h3 className="font-medium text-fg-primary mb-3">Backend</h3>
                <ul className="space-y-2 text-sm text-fg-secondary">
                  <li className="flex items-center gap-2">
                    <Database className="h-4 w-4 text-fg-tertiary" />
                    Supabase (PostgreSQL + Auth + RLS)
                  </li>
                  <li className="flex items-center gap-2">
                    <Shield className="h-4 w-4 text-fg-tertiary" />
                    Row-Level Security on all tables
                  </li>
                  <li className="flex items-center gap-2">
                    <Zap className="h-4 w-4 text-bitcoinOrange" />
                    Lightning Network (Nostr Wallet Connect, LNURL)
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Getting Started — public-surface near-black band per Loki pattern */}
        <section className="mb-10">
          <div className="bg-surface-public border border-subtle rounded-lg p-8 text-center">
            <h2 className="font-heading tracking-display text-2xl font-bold text-on-public mb-3">
              Ready to get started?
            </h2>
            <p className="text-on-public/70 mb-6 max-w-xl mx-auto">
              Create an account, set up your profile and payment methods, then ask your Cat to help
              you launch your first entity.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Button href={`${ROUTES.AUTH}?mode=register`} variant="accent" size="lg">
                Create Account
                <ArrowRight className="h-4 w-4 ml-2" />
              </Button>
              <Link href={ROUTES.FAQ}>
                {/* The default outline (text-fg-primary, border-strong) is for
                    themed surfaces; this band is dark in both themes. */}
                <Button
                  variant="outline"
                  size="lg"
                  className="border-on-public/40 text-on-public hover:bg-on-public/10"
                >
                  View FAQ
                </Button>
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

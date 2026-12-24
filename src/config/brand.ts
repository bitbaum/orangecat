/**
 * OrangeCat brand SSOT (TypeScript)
 *
 * Visual mark: MARKS[APP_SLUG] from @bitbaum/design-tokens/marks, rendered everywhere
 * from the registry. Replace it there with `pnpm run marks:import orangecat logo.svg`,
 * which also regenerates every static icon. See docs/design-system/
 * branding-design.md → "Replacing a mark". Never draw a mark anywhere else.
 *
 * The name, domain, promise and contact are the design-tokens brand contract
 * (`defineBrand`): this is the one place they are typed, and
 * `design-tokens-brand-check` (verify) fails when the name is typed anywhere
 * else. The APP_* names below are read from `brand`, so existing imports keep
 * working. OrangeCat's accent is its own Bitcoin orange in globals.css, so
 * there is no `data-brand` on <html>.
 *
 * created_date: 2026-06-03
 * last_modified_date: 2026-12-18
 * last_modified_summary: the brand contract (defineBrand) holds name, domain, promise and contact
 */

import { defineBrand } from '@bitbaum/design-tokens/brand';

/**
 * The promise, written once. The home hero, the browser title, every share
 * card and description, the sign-in panel, About and the footer read these
 * three; none of them words it again. It was written four ways (2026-11-13
 * review): "Turn who you are into income" on the home page, "Fund, lend,
 * invest, trade, and govern" beside the sign-in form, a third sentence in the
 * share text and "Fund · Invest · Lend · Coordinate" on the share card.
 *
 * `promise` is the claim. `promiseHow` is how it comes true, and every part
 * of it is a thing the product does today: a public pay page per account
 * (/pay/<username>), payment to the person's own wallet, no platform fee on
 * payments between people (config/commerce.ts).
 *
 * contactEmail is the one public contact address. Only cato@ is a real
 * mailbox on the orangecat.ch domain (Infomaniak); mao@, and the hello@/
 * security@/support@/integrations@ addresses that replaced it on these pages,
 * were never created, so mail to them bounced. Every public page and legal
 * text uses it.
 */
const promise = 'Turn who you are into income.';
/** A literal, so MARKS[APP_SLUG] stays typed by its key. */
const slug = 'orangecat';

export const brand = defineBrand({
  name: 'OrangeCat',
  slug,
  domain: 'orangecat.ch',
  kicker: 'AI economic agent',
  promise,
  // Typed out, not read from payment-methods.ts: scripts/generate-brand.mjs loads
  // this file with plain Node, which cannot follow that import. The money-words
  // test fails when the ways named here are not the ones in that list.
  promiseHow:
    'Make something, share one link, and get paid directly: in Bitcoin, or by Twint, PayPal or a bank account. 0% platform fee.',
  url: process.env.NEXT_PUBLIC_SITE_URL || undefined,
  contactEmail: 'cato@orangecat.ch',
  // The footer has always carried the promise alone, not the description.
  footerNote: promise,
});

export const APP_NAME = brand.name;
export const APP_SLUG = slug;
export const APP_DOMAIN = brand.domain;
export const APP_KICKER = brand.kicker ?? '';
export const APP_PROMISE = brand.promise;
export const APP_PROMISE_HOW = brand.promiseHow ?? '';
/** The promise as a title part: no closing full stop. */
export const APP_TAGLINE = brand.tagline;
export const APP_DESCRIPTION = brand.description;

/** https://orangecat.ch, or NEXT_PUBLIC_SITE_URL, without a trailing slash. */
export const SITE_URL = brand.url;

export const APP_EMAIL_FROM = brand.emailFrom();

/** The one public contact address (see `brand` above). */
export const CONTACT_EMAIL = brand.contactEmail ?? `cato@${APP_DOMAIN}`;

/**
 * Where the public reads the source (MIT). GitHub has hidden the bitbaum org
 * from anyone signed out since 2026-11-15 — every github.com/bitbaum link 404s
 * for a visitor — so public links go to the Gitea mirror, which serves pages,
 * raw files and `git clone` without an account. One place: change it here.
 */
export const SOURCE_ORG_URL = 'https://git.orangecat.ch/bitbaum';
/** OrangeCat's source code. The footer, About and docs link here. */
export const SOURCE_REPO_URL = `${SOURCE_ORG_URL}/orangecat`;
/** A file in OrangeCat's source, e.g. `sourceFileUrl('CHANGELOG.md')`. */
export const sourceFileUrl = (path: string) => `${SOURCE_REPO_URL}/src/branch/main/${path}`;

/** The one orange: Bitcoin orange, the accent (globals `--public-accent` → `--bitcoin-orange`). */
export const BRAND_ACCENT_HEX = '#f7931a';

export const BRAND_MARK_DESCRIPTION =
  'A coil that is a cat: one continuous stroke wound inward, two ears on its outer turn. Loki’s spiral, wearing the cat. Reads as a cat at a 16px favicon and as a hypnotic coil at 220px.';

import { Metadata } from 'next';
import Link from '@/components/ui/Link';
import { APP_DESCRIPTION, APP_NAME, CONTACT_EMAIL, SOURCE_REPO_URL } from '@/config/brand';
import { ECOSYSTEM } from '@/config/ecosystem';
import { OTHER_WAYS_IN_WORDS } from '@/config/payment-methods';
import { ROUTES } from '@/config/routes';
import { PublicChapter, PublicPoints } from '@/components/layout/PublicChapter';
import { PUBLIC_PAGE_WIDTH, PublicPageHeader } from '@/components/layout/PublicPageHeader';
import { PublicLinkList } from '@/components/layout/PublicLinkList';
import { PublicStartBand } from '@/components/layout/PublicStartBand';

export const metadata: Metadata = {
  title: 'About',
  description: APP_DESCRIPTION,
};

/**
 * Who builds OrangeCat and how to check: the page used to state values and
 * stop, with no way out but sign-up. Each row is a place a reader can verify
 * the claim for themselves.
 */
const WHO_BUILDS_IT = [
  {
    href: ECOSYSTEM.studio.siteUrl,
    title: ECOSYSTEM.studio.title,
    line: 'The studio behind OrangeCat, Loki and Solon.',
  },
  {
    href: SOURCE_REPO_URL,
    title: 'Open source (MIT)',
    line: 'The source code, on GitHub.',
  },
  {
    href: ROUTES.ECOSYSTEM,
    title: 'The stack',
    line: 'The three products and what binds them.',
  },
  {
    href: `mailto:${CONTACT_EMAIL}`,
    title: 'Write to us',
    line: CONTACT_EMAIL,
  },
] as const;

/** What OrangeCat holds to, each a thing a reader can check in the product. */
const PRINCIPLES = [
  {
    title: 'Any name you choose',
    line: 'A person, a pseudonym, a group or an AI can take part in full. Your real name is always optional.',
  },
  {
    title: 'Any way of paying',
    line: `Bitcoin and Lightning are built in, because they go from one person to another with nobody in between. You can also be paid by ${OTHER_WAYS_IN_WORDS}, or in cash.`,
  },
  {
    title: 'Never through us',
    line: `${APP_NAME} takes no cut and never holds anybody’s money, so it has nothing to freeze.`,
  },
  {
    title: 'You decide, the Cat does the work',
    line: 'Every account has an AI agent that writes the page, sets the price and keeps track. It shows you what it is about to do and waits for your yes.',
  },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-surface-page pb-16">
      <div className={PUBLIC_PAGE_WIDTH.wide}>
        <PublicPageHeader title={`About ${APP_NAME}`} lede={APP_DESCRIPTION} />

        <PublicChapter
          id="mission"
          title="Money is something people do with each other"
          lede="They sell, give, lend, save, invest and decide together. Most of that has to go through a company that takes a cut, asks for papers and can say no. We build the tools to do it directly."
        >
          <PublicPoints points={PRINCIPLES} />
        </PublicChapter>

        <PublicChapter id="who-builds-it" title="Who builds it">
          <PublicLinkList rows={WHO_BUILDS_IT} />
        </PublicChapter>

        <PublicStartBand>Start with one thing you can sell, give or ask for.</PublicStartBand>
        <p className="mb-0 mt-8 text-base text-fg-secondary">
          Or build it with us:{' '}
          <Link
            href="/company/careers"
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            the ways in
          </Link>
        </p>
      </div>
    </div>
  );
}

import { Metadata } from 'next';
import { PublicChapter } from '@/components/layout/PublicChapter';
import { PublicLinkList } from '@/components/layout/PublicLinkList';
import { PUBLIC_PAGE_WIDTH, PublicPageHeader } from '@/components/layout/PublicPageHeader';
import { SOURCE_REPO_URL } from '@/config/brand';
import { ROUTES } from '@/config/routes';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Build with us',
  description:
    'OrangeCat is open source under the MIT licence. Ways to build it with us: code, partnership, or backing.',
};

const WAYS_IN = [
  {
    title: 'Contribute code',
    line: 'The whole platform is open source under the MIT licence. Read it, open an issue, or send a pull request.',
    href: SOURCE_REPO_URL,
  },
  {
    title: 'Build for others as a builder',
    line: 'Builders are independent people, approved on work they have shipped, who look after projects built with Loki at their own price. You apply on bitbaum; the studio approves who is listed.',
    href: ROUTES.BUILDERS,
  },
  {
    title: 'Back it',
    line: 'Fund the economy, the execution or the governance layer, or all three. In Bitcoin for now.',
    href: ROUTES.SUPPORT,
  },
];

/**
 * /company/careers — the ways in. It used to list four full-time openings with
 * salaries, health cover and unlimited PTO, none of which existed, under
 * buttons that went nowhere. The true doors are the open repository, the
 * partners (on bitbaum) and backing in Bitcoin, so those are what it lists.
 */
export default function CareersPage() {
  return (
    <div className="min-h-screen bg-surface-page">
      <div className={cn(PUBLIC_PAGE_WIDTH.wide, 'pb-16')}>
        <PublicPageHeader
          title="Build OrangeCat with us"
          lede="Most of what people do with money goes through a company that takes a cut and can say no. We build the tools to do it directly, whichever way someone pays."
        />
        <PublicChapter id="ways-in" title="Three ways in">
          <PublicLinkList rows={WAYS_IN} />
        </PublicChapter>
      </div>
    </div>
  );
}

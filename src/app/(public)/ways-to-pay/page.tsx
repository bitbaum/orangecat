import type { Metadata } from 'next';
import { PUBLIC_PAGE_WIDTH, PublicPageHeader } from '@/components/layout/PublicPageHeader';
import { WaysToPayCatalogue } from '@/components/ways-to-pay/WaysToPayCatalogue';
import { WAYS_TO_PAY_COPY } from '@/config/means-of-exchange';

export const metadata: Metadata = {
  title: WAYS_TO_PAY_COPY.title,
  description: WAYS_TO_PAY_COPY.lede,
};

/**
 * The catalogue of means of exchange. Public on purpose: the person who most
 * needs to know how they can be paid often has no account yet. Signed in, the
 * rows already on their pay page say "Yours".
 */
export default function WaysToPayPage() {
  return (
    <div className="min-h-screen bg-surface-page pb-16">
      <div className={PUBLIC_PAGE_WIDTH.reading}>
        <PublicPageHeader
          align="start"
          title={WAYS_TO_PAY_COPY.title}
          lede={WAYS_TO_PAY_COPY.lede}
        />
        <WaysToPayCatalogue />
      </div>
    </div>
  );
}

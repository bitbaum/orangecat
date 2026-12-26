import type { Metadata } from 'next';
import {
  HOW_IT_WORKS_STEPS,
  SECTION_HEADERS,
  FEE_CLAIMS,
  SETTLEMENT_TRANSPARENCY_CLAIM,
} from '@/config/landing-page';
import { INTENT_LIST } from '@/config/intents';
import { OTHER_WAYS_IN_WORDS } from '@/config/payment-methods';
import { ROUTES } from '@/config/routes';
import { PublicChapter, PublicPoints } from '@/components/layout/PublicChapter';
import { PUBLIC_PAGE_WIDTH, PublicPageHeader } from '@/components/layout/PublicPageHeader';
import { PublicLinkList } from '@/components/layout/PublicLinkList';
import { PublicStartBand } from '@/components/layout/PublicStartBand';

const { howItWorks, whatCanYouDo } = SECTION_HEADERS;

export const metadata: Metadata = { title: howItWorks.title, description: howItWorks.subtitle };

/**
 * How it works: the steps a person takes, where the money goes, and what each
 * kind of thing they can do here is for — then the one way to start.
 *
 * The third part used to be "Why Bitcoin powers everything". Bitcoin is one
 * way of being paid among many here, so the part now answers what a visitor
 * asks: who gets the money, who takes a cut, how do I know it came.
 */
const MONEY = [
  {
    title: 'Straight to you',
    line: `In Bitcoin, or by ${OTHER_WAYS_IN_WORDS}, or in cash. It never passes through OrangeCat, so there is nothing for us to hold or freeze.`,
  },
  { title: `${FEE_CLAIMS.platformFee} for us`, line: FEE_CLAIMS.passthroughClaim },
  {
    title: 'You both know it is paid',
    line: 'For most ways of paying, the payer says “I’ve paid” and you say “It arrived”. A Lightning or Bitcoin payment made here is confirmed by itself.',
  },
  { title: 'What others can see', line: SETTLEMENT_TRANSPARENCY_CLAIM },
];

const intentRows = INTENT_LIST.map(intent => ({
  href: `${ROUTES.WHAT_YOU_CAN_DO}#do-${intent.id}`,
  title: intent.title,
  line: intent.how,
}));

export default function HowItWorksPage() {
  return (
    <div className="min-h-screen bg-surface-page pb-16">
      <div className={PUBLIC_PAGE_WIDTH.wide}>
        <PublicPageHeader title={howItWorks.title} lede={howItWorks.subtitle} />
        <PublicChapter
          id="steps"
          title={`From nothing to paid in ${HOW_IT_WORKS_STEPS.length} steps`}
        >
          <PublicPoints
            ordered
            points={HOW_IT_WORKS_STEPS.map(step => ({ title: step.title, line: step.description }))}
          />
        </PublicChapter>
        <PublicChapter id="money" title="Where the money goes">
          <PublicPoints points={MONEY} />
        </PublicChapter>
        <PublicChapter id="what" title={whatCanYouDo.title} lede={whatCanYouDo.subtitle}>
          <PublicLinkList rows={intentRows} />
        </PublicChapter>
        <PublicStartBand>Tell your Cat what you want to do. You decide the rest.</PublicStartBand>
      </div>
    </div>
  );
}

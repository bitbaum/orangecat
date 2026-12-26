import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { PageHeading } from '@/components/layout/PageHeading';
import { MatchingList } from '@/components/matching/MatchingList';
import { PromiseMatching } from '@/components/matching/PromiseMatching';
import { ROUTES } from '@/config/routes';
import { potsOf } from '@/domain/matching/pots';
import { createAdminClient } from '@/lib/supabase/admin';
import { createServerClient } from '@/lib/supabase/server';

const LEDE =
  'Promise a sum on top for a few projects. The more people give to one of them, the larger its part.';
export const metadata: Metadata = { title: 'Add to what others give', description: LEDE };
export const dynamic = 'force-dynamic';

export default async function MatchingPage() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(`${ROUTES.AUTH}?from=${encodeURIComponent(ROUTES.MATCHING)}`);
  }
  const pots = await potsOf(createAdminClient(), user.id);
  return (
    <div className="oc-page">
      <div className="oc-page-container oc-page-stack max-w-2xl pb-8">
        <header>
          <PageHeading>Add to what others give</PageHeading>
          <p className="mb-0 mt-1 text-sm text-fg-secondary">{LEDE}</p>
        </header>
        <MatchingList
          pots={pots.map(p => ({
            id: p.id,
            amount: Number(p.amount),
            currency: p.currency,
            closesAt: p.closes_at,
          }))}
        />
        <PromiseMatching />
      </div>
    </div>
  );
}

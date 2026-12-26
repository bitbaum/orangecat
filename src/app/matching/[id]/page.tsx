import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeading } from '@/components/layout/PageHeading';
import { MatchingPot } from '@/components/matching/MatchingPot';
import { potById, potView } from '@/domain/matching/pots';
import { validateUUID } from '@/lib/api/validation';
import { createAdminClient } from '@/lib/supabase/admin';
import { createServerClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Money on top', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** Public: anybody can see how the sum is divided, and whether it was paid. */
export default async function MatchingPotPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const admin = createAdminClient();
  const pot = validateUUID(id, 'ID').valid ? await potById(admin, id) : null;
  if (!pot) {
    notFound();
  }
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const view = await potView(admin, pot, user?.id ?? null);
  return (
    <div className="oc-page">
      <div className="oc-page-container oc-page-stack max-w-2xl pb-8">
        <PageHeading>
          {view.mine ? 'What you add on top' : `${view.sponsor.name} adds to what you give`}
        </PageHeading>
        <MatchingPot view={view} />
      </div>
    </div>
  );
}

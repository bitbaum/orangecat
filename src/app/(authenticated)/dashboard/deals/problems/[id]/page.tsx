import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import Link from '@/components/ui/Link';
import { PageHeading } from '@/components/layout/PageHeading';
import { DealProblem } from '@/components/deals/DealProblem';
import { DEALS_PAGE } from '@/config/reputation';
import { ROUTES } from '@/config/routes';
import { dealProblemView } from '@/domain/deal-problems/service';
import { validateUUID } from '@/lib/api/validation';
import { createAdminClient } from '@/lib/supabase/admin';
import { createServerClient } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'A deal that went wrong', robots: { index: false } };
export const dynamic = 'force-dynamic';

/** Only the two sides and the person they both chose can open this. */
export default async function DealProblemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(`${ROUTES.AUTH}?from=${encodeURIComponent(ROUTES.DASHBOARD.DEAL_PROBLEM(id))}`);
  }
  const view = validateUUID(id, 'ID').valid
    ? await dealProblemView(createAdminClient(), id, user.id)
    : null;
  if (!view) {
    notFound();
  }
  return (
    <div className="oc-page">
      <div className="oc-page-container oc-page-stack max-w-2xl pb-8">
        <header>
          <PageHeading>{view.dealTitle}</PageHeading>
          {view.me !== 'helper' && (
            <Link
              href={ROUTES.DASHBOARD.DEALS}
              className="-mb-3 inline-flex min-h-11 items-center text-sm underline underline-offset-2"
            >
              {DEALS_PAGE.title}
            </Link>
          )}
        </header>
        <DealProblem view={view} />
      </div>
    </div>
  );
}

import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { PageHeading } from '@/components/layout/PageHeading';
import { GiftsScreen } from '@/components/gifts/GiftsScreen';
import { ROUTES } from '@/config/routes';
import { giftLists } from '@/domain/gifts/service';
import { createAdminClient } from '@/lib/supabase/admin';
import { createServerClient } from '@/lib/supabase/server';

const LEDE = 'Things and help people give away. No price, and nobody owes anything.';
export const metadata: Metadata = { title: 'Gifts', description: LEDE };
export const dynamic = 'force-dynamic';

export default async function GiftsPage() {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(`${ROUTES.AUTH}?from=${encodeURIComponent(ROUTES.GIFTS)}`);
  }
  return (
    <div className="oc-page">
      <div className="oc-page-container oc-page-stack max-w-2xl pb-8">
        <header>
          <PageHeading>Gifts</PageHeading>
          <p className="mb-0 mt-1 text-sm text-fg-secondary">{LEDE}</p>
        </header>
        <GiftsScreen lists={await giftLists(createAdminClient(), user.id)} />
      </div>
    </div>
  );
}

import type { Metadata } from 'next';
import Link from '@/components/ui/Link';
import { createServerClient } from '@/lib/supabase/server';
import { getAdminClient } from '@/lib/supabase/admin';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { ROUTES } from '@/config/routes';
import { getInviteLinkPreview } from '@/domain/groups/invite-links.server';
import { JoinLinkAnswer } from '@/components/groups/invitations/JoinLinkAnswer';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Group invitation',
  robots: { index: false, follow: false },
};

/**
 * Shareable group invite link landing page (/groups/join/[token]).
 * Never indexed: the token in the URL is the invitation credential.
 */
export default async function GroupJoinLinkPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const admin = getAdminClient() as unknown as AnySupabaseClient;
  const supabase = await createServerClient();

  const [preview, { data: auth }] = await Promise.all([
    getInviteLinkPreview(admin, token),
    supabase.auth.getUser(),
  ]);

  return (
    <div className="oc-page">
      <div className="oc-page-container oc-page-stack mx-auto max-w-xl py-8">
        {preview && preview.group ? (
          <JoinLinkAnswer token={token} preview={preview} signedIn={Boolean(auth.user)} />
        ) : (
          <div className="rounded-lg border border-default bg-surface-base p-6 space-y-3">
            <h1 className="font-heading text-xl font-bold tracking-display text-fg-primary">
              Invitation link not found
            </h1>
            <p className="mb-0 text-sm text-fg-secondary">
              This link may be invalid, expired, or withdrawn. Ask the person who invited you for a
              new invite link.
            </p>
            <Link
              href={auth.user ? ROUTES.DASHBOARD.HOME : ROUTES.HOME}
              className="inline-flex min-h-11 items-center text-sm font-medium text-fg-primary underline"
            >
              Back to OrangeCat
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

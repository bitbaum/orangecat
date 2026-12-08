'use client';

/**
 * Accept a shareable group invite link (/groups/join/[token]).
 *
 * Works for both newcomers (sends them through sign-up/sign-in and brings them
 * right back here) and existing OrangeCat members (one tap to join).
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Loader2, Users } from 'lucide-react';
import { toast } from 'sonner';
import Button from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { API_ROUTES } from '@/config/api-routes';
import { ENTITY_REGISTRY } from '@/config/entity-registry';
import { ROUTES } from '@/config/routes';
import { apiErrorMessage } from '@/lib/api/errorMessage';
import type { InviteLinkPreview } from '@/domain/groups/invite-links.server';

interface JoinLinkAnswerProps {
  token: string;
  preview: InviteLinkPreview;
  signedIn: boolean;
}

export function JoinLinkAnswer({ token, preview, signedIn }: JoinLinkAnswerProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const group = preview.group!;
  const expired = Boolean(preview.expires_at && new Date(preview.expires_at) < new Date());
  const open = preview.status === 'pending' && !expired;
  const joinPath = ROUTES.GROUPS_JOIN(token);
  const groupUrl = `${ENTITY_REGISTRY.group.publicBasePath}/${group.slug}`;

  const handleJoin = async () => {
    setBusy(true);
    try {
      const res = await fetch(API_ROUTES.GROUPS.JOIN(token), { method: 'POST' });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(apiErrorMessage(body, 'Could not accept this invitation link.'));
        return;
      }
      toast.success(`You joined ${group.name}`);
      const slug = body?.data?.group_slug || group.slug;
      router.push(`${ENTITY_REGISTRY.group.publicBasePath}/${slug}`);
    } catch {
      toast.error('Could not reach OrangeCat. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardContent className="space-y-5 p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-surface-overlay text-fg-primary">
            <Users className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="font-heading text-xl font-bold tracking-display text-fg-primary">
              {preview.inviter?.name ?? 'Someone'} invited you to join {group.name}
            </h1>
            <p className="mb-0 mt-1 text-sm text-fg-secondary">
              As {preview.role === 'admin' ? 'an admin' : 'a member'}
            </p>
          </div>
        </div>

        {group.description && <p className="mb-0 text-sm text-fg-secondary">{group.description}</p>}

        {preview.message && (
          <blockquote className="rounded-lg border-l-2 border-default bg-surface-raised px-4 py-3 text-sm text-fg-primary">
            {preview.message}
          </blockquote>
        )}

        {open ? (
          signedIn ? (
            <div className="flex flex-wrap gap-3">
              <Button variant="primary" onClick={handleJoin} disabled={busy}>
                {busy ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="mr-2 h-4 w-4" aria-hidden="true" />
                )}
                Join {group.name}
              </Button>
              <Button href={ROUTES.DASHBOARD.HOME} variant="outline" disabled={busy}>
                Not now
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-3">
                <Button
                  href={`${ROUTES.AUTH}?mode=register&from=${encodeURIComponent(joinPath)}`}
                  variant="primary"
                >
                  Create account &amp; join
                </Button>
                <Button
                  href={`${ROUTES.AUTH}?mode=login&from=${encodeURIComponent(joinPath)}`}
                  variant="outline"
                >
                  Sign in to join
                </Button>
              </div>
              <p className="mb-0 text-xs text-fg-tertiary">
                No email required to start — you will land right back here to accept.
              </p>
            </div>
          )
        ) : (
          <div className="space-y-4">
            <p className="mb-0 text-sm text-fg-secondary">
              {preview.status === 'accepted'
                ? 'This invitation link has already been used.'
                : preview.status === 'revoked'
                  ? 'This invitation link was withdrawn.'
                  : 'This invitation link has expired. Ask for a fresh link.'}
            </p>
            <Button href={signedIn ? groupUrl : ROUTES.HOME} variant="outline" size="sm">
              {signedIn ? `Open ${group.name}` : 'Go to OrangeCat'}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

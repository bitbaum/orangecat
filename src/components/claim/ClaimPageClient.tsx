'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { APP_NAME } from '@/config/brand';
import { ROUTES } from '@/config/routes';
import { API_ROUTES } from '@/config/api-routes';
import { publicProfilePath } from '@/config/public-profile-path';
import { ClaimSocialLinks } from './ClaimSocialLinks';
import type { ProfileClaimPreview } from '@/domain/profileClaims/types';

interface ClaimPageClientProps {
  preview: ProfileClaimPreview;
}

function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || '?';
}

export default function ClaimPageClient({ preview }: ClaimPageClientProps) {
  const { isAuthenticated, hydrated } = useAuth();
  const router = useRouter();
  const [isClaiming, setIsClaiming] = useState(false);
  const [isDeclining, setIsDeclining] = useState(false);
  const [hasDeclined, setHasDeclined] = useState(preview.status === 'declined');

  const { draft, isExpired } = preview;
  const person = draft.profile;
  // The credential, not the row id — this is what the public routes address.
  const claimToken = preview.token;
  const handle = preview.suggestedUsername || preview.actorSlug;

  const handleClaim = async () => {
    setIsClaiming(true);
    try {
      const res = await fetch(API_ROUTES.PROFILE_CLAIMS.CLAIM(claimToken), { method: 'POST' });
      const body = await res.json();
      if (!res.ok || !body.success) {
        toast.error(body?.error?.message || 'Could not claim this profile. Please try again.');
        setIsClaiming(false);
        return;
      }
      toast.success(`Welcome, ${person.name} — it’s yours now.`);
      // Land on the page that was theirs all along, under the same address
      // (ADR-0005 D7): the slug became their handle where it was free.
      const username = body.data?.username as string | null;
      const pageSlug = body.data?.pageSlug as string | null;
      router.push(
        username
          ? publicProfilePath(username)
          : pageSlug
            ? publicProfilePath(pageSlug)
            : ROUTES.PROFILES.ME
      );
    } catch {
      toast.error('Could not claim this profile. Check your connection and try again.');
      setIsClaiming(false);
    }
  };

  // Declining needs no account. Making "no" cost a signup would make refusing
  // more expensive than accepting, which is not consent.
  const handleDecline = async () => {
    setIsDeclining(true);
    try {
      const res = await fetch(API_ROUTES.PROFILE_CLAIMS.DECLINE(claimToken), { method: 'POST' });
      const body = await res.json();
      if (!res.ok || !body.success) {
        toast.error(body?.error?.message || 'Could not decline this. Please try again.');
        setIsDeclining(false);
        return;
      }
      setHasDeclined(true);
      toast.success(
        'Declined. The page and everything on it were removed, and nobody can use this link now.'
      );
    } catch {
      toast.error('Could not decline this. Check your connection and try again.');
    } finally {
      setIsDeclining(false);
    }
  };

  const registerHref = `${ROUTES.AUTH_REGISTER}&from=${encodeURIComponent(ROUTES.CLAIM(claimToken))}`;
  const loginHref = `${ROUTES.AUTH_LOGIN}&from=${encodeURIComponent(ROUTES.CLAIM(claimToken))}`;

  return (
    <div className="min-h-[calc(100svh-4rem)] bg-surface-page">
      {/* pb-28: the feedback tab sits at the bottom edge; at 390px it covered
          the card's last line (QA, 2026-12-04). */}
      <div className="mx-auto max-w-xl px-4 pb-28 pt-8 sm:pb-16 sm:pt-16">
        <p className="text-center text-xs font-medium uppercase tracking-caps text-fg-tertiary">
          A profile is waiting for you on {APP_NAME}
        </p>

        <Card variant="elevated" className="mt-6 overflow-hidden">
          <div className="h-16 bg-surface-raised sm:h-20" aria-hidden="true" />

          <CardContent className="pt-6">
            {/* In the flow, not pulled up over the banner: an absolutely placed
                avatar sat on top of the name and bio once the name wrapped on a
                390px screen. */}
            <div className="flex items-center gap-4">
              <div className="h-16 w-16 flex-none overflow-hidden rounded-full border border-border-subtle bg-surface-raised shadow-sm">
                {person.avatarUrl ? (
                  // Draft avatars come from an arbitrary URL a member pastes in when
                  // creating the claim — next/image requires an allowlisted remote
                  // host, which an arbitrary press photo won't be. Plain <img> for
                  // this one, untrusted-source case.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={person.avatarUrl}
                    alt={person.name}
                    className="h-full w-full object-cover"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-heading text-2xl text-fg-secondary">
                    {initialOf(person.name)}
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <h1 className="mb-0 break-words font-heading text-2xl font-semibold tracking-display text-fg-primary">
                  {person.name}
                </h1>
                {/* The address that becomes theirs: the handle they keep. */}
                {handle && <p className="mb-0 mt-0.5 text-sm text-fg-secondary">@{handle}</p>}
              </div>
            </div>
            {person.bio && (
              <p className="mt-4 break-words text-sm leading-6 text-fg-secondary">{person.bio}</p>
            )}

            {!!person.socialLinks?.length && <ClaimSocialLinks links={person.socialLinks} />}

            <div className="mt-6 rounded-lg border border-border-subtle bg-surface-page p-4 text-sm text-fg-secondary">
              Someone put this together for {person.name.split(' ')[0]} on {APP_NAME}. Claim it to
              take it over — edit anything, add your own payment methods, and make it yours.
            </div>

            {hasDeclined ? (
              <div className="mt-6 rounded-lg border border-border-subtle bg-surface-page p-4 text-sm text-fg-secondary">
                You declined this. The page and everything on it were removed, and the link can’t be
                used any more.
              </div>
            ) : isExpired ? (
              <div className="mt-6 rounded-lg border border-status-warning/40 bg-status-warning-subtle p-4 text-sm text-fg-primary">
                This claim link has expired. Ask whoever sent it to you for a fresh one.
              </div>
            ) : !hydrated ? (
              <div className="mt-6 h-11 animate-pulse rounded-lg bg-surface-raised" />
            ) : isAuthenticated ? (
              <Button
                variant="primary"
                size="lg"
                className="mt-6 w-full"
                onClick={handleClaim}
                isLoading={isClaiming}
              >
                Take it over
              </Button>
            ) : (
              <div className="mt-6 space-y-2">
                <Button variant="accent" size="lg" className="w-full" href={registerHref}>
                  Create an account &amp; claim it
                </Button>
                {/* A real button, not a 12px link: it is the way in for anyone
                    who already has an account. */}
                <Button variant="outline" size="lg" className="w-full" href={loginHref}>
                  I have an account: log in to claim it
                </Button>
              </div>
            )}

            {!hasDeclined && !isExpired && (
              <p className="mt-4 text-center text-xs text-fg-tertiary">
                Not you, or don’t want this?{' '}
                <button
                  type="button"
                  onClick={handleDecline}
                  disabled={isDeclining}
                  className="font-medium text-fg-secondary underline underline-offset-2 disabled:opacity-60"
                >
                  {isDeclining ? 'Declining…' : 'Decline this'}
                </button>
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

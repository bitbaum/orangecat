'use client';

import { Share2, UserPlus, UserCheck, Pencil, Bitcoin, MessageSquare } from 'lucide-react';
import Button from '@/components/ui/Button';
import ProfileShare from '@/components/sharing/ProfileShare';
import { isCatUsername } from '@/config/cat-identity';
import { ROUTES } from '@/config/routes';
import { cn } from '@/lib/utils';
import { useCanReceive } from './useCanReceive';
import type { ScalableProfile } from '@/services/profile/types';

interface ProfileActionsProps {
  profile: ScalableProfile;
  isOwnProfile: boolean;
  isFollowing: boolean;
  isFollowLoading: boolean;
  showShare: boolean;
  shareButtonRef: React.RefObject<HTMLDivElement | null>;
  shareDropdownRef: React.RefObject<HTMLDivElement | null>;
  onShareToggle: () => void;
  onFollowToggle: () => void;
  className?: string;
}

// On a phone the row is full width and every button but Share takes an equal
// share of it, and Message/Follow drop their icons there, so the labels fit
// instead of collapsing to icons (Follow used to read as a bare "+").
const ACTION = 'min-h-11 flex-1 sm:flex-none';

/** A visitor: Pay · Message · Follow · Share. The owner: Edit profile · Share your page. */
export function ProfileActions({
  profile,
  isOwnProfile,
  isFollowing,
  isFollowLoading,
  showShare,
  shareButtonRef,
  shareDropdownRef,
  onShareToggle,
  onFollowToggle,
  className,
}: ProfileActionsProps) {
  const displayName = profile.name || profile.username || 'User';
  // Pay only when a payment would land — the same check the pay flow runs.
  const canReceive = useCanReceive(isOwnProfile ? null : profile.username);
  // A direct message to the Cat's account is answered only when it tags @cat,
  // so "Message" on its profile opened a thread that stayed silent. Until a
  // one-to-one with a bot answers every message (ADR-0015 D3), it leads to the
  // Cat's own chat.
  const message = isCatUsername(profile.username)
    ? { href: ROUTES.DASHBOARD.CAT, label: 'Talk to Cat' }
    : profile.id
      ? { href: ROUTES.MESSAGES_TO(profile.id), label: 'Message' }
      : null;

  return (
    <div className={cn('flex items-center gap-2', className)}>
      {/* Pay is a visitor's action. On your own page it was an orange button
          aimed at yourself; the owner shares the page instead (below), and the
          pay link is in "Your pay link" on Overview. */}
      {!isOwnProfile && profile.username && canReceive && (
        <Button href={ROUTES.PAY(profile.username)} variant="accent" size="sm" className={ACTION}>
          <Bitcoin className="mr-1.5 h-4 w-4" aria-hidden />
          Pay
        </Button>
      )}

      {isOwnProfile ? (
        <Button href={ROUTES.DASHBOARD.INFO_EDIT} variant="outline" size="sm" className={ACTION}>
          <Pencil className="mr-1.5 h-4 w-4" aria-hidden />
          Edit profile
        </Button>
      ) : (
        <>
          {message && (
            <Button href={message.href} variant="outline" size="sm" className={ACTION}>
              <MessageSquare className="mr-1.5 hidden h-4 w-4 sm:block" aria-hidden />
              {message.label}
            </Button>
          )}
          <Button
            onClick={onFollowToggle}
            disabled={isFollowLoading}
            variant={isFollowing ? 'secondary' : 'outline'}
            size="sm"
            className={ACTION}
            aria-pressed={isFollowing}
          >
            {isFollowing ? (
              <UserCheck className="mr-1.5 hidden h-4 w-4 sm:block" aria-hidden />
            ) : (
              <UserPlus className="mr-1.5 hidden h-4 w-4 sm:block" aria-hidden />
            )}
            {isFollowing ? 'Following' : 'Follow'}
          </Button>
        </>
      )}

      <div className={cn('relative', isOwnProfile && 'flex-1 sm:flex-none')} ref={shareButtonRef}>
        {isOwnProfile ? (
          // The owner's one primary action: send the page to someone.
          <Button
            onClick={onShareToggle}
            variant="primary"
            size="sm"
            className="min-h-11 w-full sm:w-auto"
            aria-expanded={showShare}
          >
            <Share2 className="mr-1.5 h-4 w-4" aria-hidden />
            Share your page
          </Button>
        ) : (
          <Button
            onClick={onShareToggle}
            variant="outline"
            size="sm"
            className="min-h-11 min-w-11"
            aria-label={`Share ${displayName}'s profile`}
            aria-expanded={showShare}
          >
            <Share2 className="h-4 w-4" aria-hidden />
          </Button>
        )}
        {showShare && (
          // A sheet pinned to the bottom on a phone, a dropdown under the
          // button from sm up. This used to be decided by reading
          // window.innerWidth during render, which differs between server and
          // client — responsive classes say the same thing without a mismatch.
          <div
            ref={shareDropdownRef}
            className="fixed inset-x-3 bottom-[calc(var(--mobile-nav-clearance)+0.5rem)] z-modal sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-full sm:mt-2"
          >
            <ProfileShare
              username={profile.username || ''}
              profileName={displayName}
              profileBio={profile.bio ?? undefined}
              onClose={onShareToggle}
            />
          </div>
        )}
      </div>
    </div>
  );
}

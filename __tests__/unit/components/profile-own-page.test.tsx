// @vitest-environment jsdom
/**
 * The owner's own profile (owner's phone, 2026-11-15): no Pay aimed at
 * yourself, one primary action (share the page); "What I can offer" is one
 * shape of small tags with a single "Create a listing from a skill"; what is
 * hidden from visitors says "Only you see this".
 */
import { render, screen, fireEvent } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/profile/useCanReceive', () => ({ useCanReceive: () => true }));
vi.mock('@/components/sharing/ProfileShare', () => ({ default: () => null }));

import { ProfileActions } from '@/components/profile/ProfileActions';
import ProfileOfferings, { OFFERINGS_PREVIEW_COUNT } from '@/components/profile/ProfileOfferings';
import ProfileOverviewTab, { ONLY_YOU_SEE } from '@/components/profile/ProfileOverviewTab';

afterEach(() => vi.clearAllMocks());

const profile = {
  id: 'u1',
  username: 'cato',
  name: 'Cato',
  contact_email: 'me@example.org',
  phone: '+41000000000',
  privacy_settings: { hidden_fields: ['contact_email', 'phone'] },
} as never;

const actions = (isOwnProfile: boolean) =>
  render(
    <ProfileActions
      profile={profile}
      isOwnProfile={isOwnProfile}
      isFollowing={false}
      isFollowLoading={false}
      showShare={false}
      shareButtonRef={createRef()}
      shareDropdownRef={createRef()}
      onShareToggle={() => {}}
      onFollowToggle={() => {}}
    />
  );

describe('the actions under the name', () => {
  it('the owner gets Edit profile and Share your page, and no Pay', () => {
    actions(true);
    expect(screen.queryByText('Pay')).toBeNull();
    expect(screen.getByText('Edit profile')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Share your page/ })).toBeTruthy();
  });

  it('a visitor keeps Pay', () => {
    actions(false);
    expect(screen.getByText('Pay')).toBeTruthy();
    expect(screen.queryByText('Share your page')).toBeNull();
  });
});

describe('What I can offer', () => {
  const skills = Array.from({ length: 17 }, (_, i) => ({ name: `skill ${i + 1}` }));

  it('shows six small tags, then "+N more", and one action to make a listing', () => {
    const { container } = render(
      <ProfileOfferings
        isOwnProfile
        economicProfile={{ skills, assets: [], askedFor: [], notAvailableFor: [] } as never}
      />
    );
    const tags = container.querySelectorAll('ul li.rounded-full');
    expect(tags).toHaveLength(OFFERINGS_PREVIEW_COUNT);
    // No skill is its own button any more.
    expect(container.querySelectorAll('a.rounded-full')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: `+${17 - OFFERINGS_PREVIEW_COUNT} more` }));
    expect(container.querySelectorAll('ul li.rounded-full')).toHaveLength(17);
    expect(screen.getAllByText('Create a listing from a skill')).toHaveLength(1);
  });

  it('a visitor sees the tags and no listing action', () => {
    render(
      <ProfileOfferings
        economicProfile={{ skills, assets: [], askedFor: [], notAvailableFor: [] } as never}
      />
    );
    expect(screen.queryByText('Create a listing from a skill')).toBeNull();
  });
});

describe('Contact on your own page', () => {
  it('says "Only you see this" when visitors do not see it', () => {
    render(<ProfileOverviewTab profile={profile} isOwnProfile />);
    expect(screen.getByText('Contact')).toBeTruthy();
    expect(screen.getAllByText(ONLY_YOU_SEE)).toHaveLength(1);
  });

  it('says nothing of the kind when the details are public', () => {
    render(
      <ProfileOverviewTab
        profile={{ ...(profile as object), privacy_settings: null } as never}
        isOwnProfile
      />
    );
    expect(screen.queryByText(ONLY_YOU_SEE)).toBeNull();
  });
});

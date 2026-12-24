'use client';

/**
 * The account menu in the header: who is signed in, the places under "you",
 * the other identities to switch to, and sign-out.
 *
 * The menu itself is `@bitbaum/accountkit`'s `AccountMenu`, the one every
 * product uses. This file supplies what is OrangeCat's: the person, the
 * places, the identities and what a tap does. Layout, keyboard handling and
 * the failure states are the package's.
 */

import '@bitbaum/accountkit/styles.css';
import Link from '@/components/ui/Link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { MessageSquareWarning, SlidersHorizontal } from 'lucide-react';
import { AccountMenu, type AccountGroup } from '@bitbaum/accountkit';
import { IDENTITIES_COPY, isUnreachableEmail } from '@/config/identities';
import { accountNavItems } from '@/config/navigation';
import { ROUTES } from '@/config/routes';
import { getThemeModeOption } from '@/config/theme';
import { useAuth } from '@/hooks/useAuth';
import { useManages } from '@/hooks/useManages';
import { useOtherIdentities } from '@/hooks/useOtherIdentities';
import { useThemeMode } from '@/hooks/useThemeMode';
import { switchToIdentity } from '@/lib/identities/client';
import { openLoki, REPORT_A_PROBLEM } from '@/lib/feedback/report';
import { useAuthStore } from '@/stores/auth';
import { logger } from '@/utils/logger';

const ICON = 'h-5 w-5';

export default function AccountMenuControl() {
  const router = useRouter();
  const { user, profile, session, signOut } = useAuth();
  const { fetchProfile } = useAuthStore();
  const { mode, cycle, mounted } = useThemeMode();
  const signedIn = Boolean(user || session);
  const others = useOtherIdentities(signedIn);
  const manages = useManages(user?.id ?? session?.user?.id);

  useEffect(() => {
    if (signedIn && !profile) {
      fetchProfile().catch(e => logger.warn('Failed to fetch profile', e, 'AccountMenu'));
    }
  }, [signedIn, profile, fetchProfile]);

  if (!signedIn) {
    return null;
  }

  // An identity sits on an address nobody can read; it has no email to show.
  const accountEmail = user?.email || session?.user?.email || null;
  const theme = getThemeModeOption(mode);
  const ThemeIcon = theme.icon;

  const groups: AccountGroup[] = [
    {
      id: 'places',
      items: [
        // The places under "you" (config/navigation.ts, accountNavItems). The
        // sidebar no longer lists them; Dashboard and My projects no longer
        // sit here under a chart and a handshake, named unlike the sidebar.
        ...accountNavItems.flatMap(item => {
          const Icon = item.icon;
          return item.href
            ? [
                {
                  id: item.href,
                  label: item.name,
                  href: item.href,
                  icon: Icon ? <Icon className={ICON} /> : undefined,
                },
              ]
            : [];
        }),
        // The way in to feedback where nothing floats: every phone, and beside
        // a conversation (FeedbackInMenu). The page when the panel cannot open.
        {
          id: 'report',
          label: REPORT_A_PROBLEM,
          onSelect: () => {
            if (!openLoki()) {
              router.push(ROUTES.FEEDBACK);
            }
          },
          icon: <MessageSquareWarning className={ICON} />,
        },
        // Only for the people who run OrangeCat (fleet AGENTS.md, "The back office").
        ...(manages
          ? [
              {
                id: ROUTES.MANAGE,
                label: 'Manage',
                href: ROUTES.MANAGE,
                icon: <SlidersHorizontal className={ICON} />,
              },
            ]
          : []),
      ],
    },
    {
      // Here so a phone can reach it. From md up the header carries its own
      // theme toggle, so the package hides this row there in CSS: right on
      // the server render, no flash (accountkit `shown: 'narrow'`).
      id: 'appearance',
      shown: 'narrow',
      items: mounted
        ? [
            {
              id: 'theme',
              label: `Appearance: ${theme.label}`,
              onSelect: cycle,
              icon: <ThemeIcon className={ICON} />,
            },
          ]
        : [],
    },
  ];

  return (
    <AccountMenu
      user={{
        name: profile?.name ?? null,
        handle: profile?.username ?? null,
        email: isUnreachableEmail(accountEmail) ? null : accountEmail,
        image: profile?.avatar_url ?? null,
      }}
      groups={groups}
      accounts={others.map(member => ({
        id: member.id,
        note: member.isHolder ? IDENTITIES_COPY.main : undefined,
        // What waits there, so it is known without switching (ADR-0014 D8).
        waiting: member.waiting,
        user: { name: member.name, handle: member.username, image: member.avatarUrl },
      }))}
      onSwitchAccount={async id => {
        // Resolves only when the switch failed; on success the tab reloads.
        throw new Error(await switchToIdentity(id));
      }}
      onSignOut={async () => {
        const { error } = await signOut();
        if (error) {
          logger.error('Sign out failed', { error: error.message }, 'AccountMenu');
          throw error;
        }
        router.push(ROUTES.HOME);
      }}
      renderLink={props => <Link {...props} />}
      labels={{
        switchAccount: IDENTITIES_COPY.switchLabel,
        switchFailed: IDENTITIES_COPY.switchFailed,
        waiting: '{count} unread',
        waitingElsewhere: 'something is unread in another identity',
      }}
    />
  );
}

'use client';

import React, { useEffect, useRef, useState } from 'react';
import { SiteMasthead } from '@bitbaum/sitekit/react';
import Link from '@/components/ui/Link';
import { useAuth } from '@/hooks/useAuth';
import { useHeaderScroll } from '@/hooks/useHeaderScroll';
import { useIsAuthRoute } from '@/hooks/useRouteContext';
import { useIsDesktop } from '@/hooks/useMediaQuery';
import { useShellPathname } from '@/hooks/useShellPathname';
import { authNavigationItems, getHeaderNavigationItems } from '@/config/navigation';
import Button from '@/components/ui/Button';
import {
  SAME_TAB_HOSTS,
  siteChrome,
  toSiteNavGroups,
  toSiteNavItems,
  toSitePath,
} from '@/config/site-chrome';
import { APP_NAME } from '@/config/brand';
import { ROUTES } from '@/config/routes';
import { getAuthStatus } from '@/lib/auth/utils';
import { getHeaderClasses } from '@/lib/ui/header-utils';
import { BrandMark } from '@/components/shell/BrandMark';
import AuthButtons from './AuthButtons';
import { HeaderCreateButton } from '@/components/dashboard/HeaderCreateButton';
import { CommandPaletteHost, SearchTrigger } from '@/components/search/SearchTrigger';
import NotificationCenter from '@/components/notifications/NotificationCenter';
import { EmailConfirmationBanner } from './EmailConfirmationBanner';
import { MessagesButton, NotificationsButton } from './HeaderActions';
import { MenuToggleButton } from './MenuToggleButton';
import AccountMenuControl from './AccountMenuControl';
import { AppSwitcher } from './AppSwitcher';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

interface HeaderProps {
  /** Whether to show the sidebar toggle button (authenticated routes) */
  showSidebarToggle?: boolean;
  /** Callback to toggle sidebar */
  onToggleSidebar?: () => void;
  /** Whether to show search functionality */
  showSearch?: boolean;
  /** Header variant */
  variant?: 'default' | 'minimal';
  /** Additional CSS classes */
  className?: string;
}

/**
 * The site header: @bitbaum/sitekit's SiteMasthead, with OrangeCat's own
 * controls in its slots. sitekit draws the row, the brand link and the
 * visitor menu; this file decides what goes in them, and keeps the two things
 * the masthead does not own: hiding on scroll (a wrapper around it, not a
 * fork of it) and the email-confirmation banner under it.
 */
export function Header({
  showSidebarToggle = false,
  onToggleSidebar,
  showSearch = true,
  variant: _variant = 'default',
  className = '',
}: HeaderProps) {
  const [showNotifications, setShowNotifications] = useState(false);
  const notificationsButtonRef = useRef<HTMLButtonElement>(null);

  const authState = useAuth();
  const authStatus = getAuthStatus(authState);
  const pathname = useShellPathname();
  // The header hides on scroll-down only where screen height is scarce. From
  // lg up the sidebar is pinned under it (`.app-sidebar` top), so a hidden
  // header left a 64px empty band above the sidebar.
  const isDesktop = useIsDesktop();
  const { isScrolled, isHidden } = useHeaderScroll({ hideOnScrollDown: !isDesktop });

  // Announce the header's visibility on <html> so anything pinned below it
  // (`.sticky-below-header` in globals.css) can move up when it hides —
  // otherwise it leaves an empty band where the header was.
  useEffect(() => {
    document.documentElement.dataset.headerHidden = isHidden ? 'true' : 'false';
  }, [isHidden]);
  const isAuthRoute = useIsAuthRoute();

  // Marketing nav (the section panels / phone menu) is for anonymous visitors only.
  // Signed-in users get ONE navigation system — the app sidebar + header
  // actions — everywhere, including public pages and 404/error pages,
  // instead of a second competing marketing nav.
  // A visitor on an app surface (Discover, a public listing) gets it too: it
  // was their only way to the rest of the site. There it waits for auth to
  // settle, so a signed-in person never sees it flash before the sidebar.
  const showMarketingNav = !authStatus.authenticated && (!isAuthRoute || authStatus.ready);
  const headerItems = getHeaderNavigationItems();
  const navGroups = showMarketingNav ? toSiteNavGroups(headerItems) : undefined;
  // Pricing and Blog: plain links beside the section buttons, as before.
  const navItems = showMarketingNav ? toSiteNavItems(headerItems) : [];

  // The masthead paints the surface and the hairline; this wrapper carries
  // the fixed position, the status-bar inset and the slide-away on scroll.
  const headerClasses = getHeaderClasses(isScrolled, isHidden, className);

  // Search: a field from md up, centred between the nav and the actions as it
  // always was; an icon below. Both open the same CommandPalette
  // (src/components/search/CommandPalette.tsx).
  const search = showSearch ? (
    <>
      <div className="hidden md:flex w-full">
        <SearchTrigger />
      </div>
      <div className="md:hidden">
        <SearchTrigger compact />
      </div>
    </>
  ) : undefined;

  const [signIn, getStarted] = authNavigationItems;

  // The phone menu ends, as it always has, with the two ways in side by side:
  // Sign in, and the start action in the accent.
  const sheetActions = authStatus.authenticated ? undefined : (
    <div className="grid grid-cols-2 gap-2">
      <Button href={signIn.href} variant="outline" className="w-full">
        {signIn.name}
      </Button>
      <Button href={getStarted.href} variant="accent" className="w-full">
        {getStarted.name}
      </Button>
    </div>
  );

  const actions = (
    <>
      {/* Create (signed in, in-app only) — from sm up */}
      {isAuthRoute && authStatus.authenticated && (
        <div className="hidden sm:block">
          <HeaderCreateButton />
        </div>
      )}

      {/* Messages — md and up. Below md the bottom tab bar already carries
          Messages, and this duplicate is what pushed the right cluster
          past the edge on a zoomed phone (~314px CSS): a fixed header
          wider than the viewport widens the layout viewport on Android,
          so every card, the tab bar and the Cat button were clipped. */}
      {authStatus.authenticated && (
        <div className="hidden md:block">
          <MessagesButton />
        </div>
      )}

      {/* Notifications - Always visible for authenticated users regardless of route */}
      {authStatus.authenticated && (
        <NotificationsButton
          ref={notificationsButtonRef}
          onClick={() => setShowNotifications(!showNotifications)}
          isOpen={showNotifications}
        />
      )}

      {/* App Switcher — desktop, signed in */}
      {authStatus.authenticated && (
        <div className="hidden md:block">
          <AppSwitcher />
        </div>
      )}

      <ThemeToggle />

      <div className="flex-shrink-0">
        {authStatus.authenticated ? <AccountMenuControl /> : <AuthButtons />}
      </div>
    </>
  );

  return (
    <>
      <div
        className={`app-header ${headerClasses}`}
        style={{
          paddingTop: 'env(safe-area-inset-top, 0px)',
        }}
      >
        <SiteMasthead
          appearance="application"
          chrome={siteChrome}
          navItems={navItems}
          navGroups={navGroups}
          menuStyle="panels"
          // The inline nav ran down to lg (1024px) before it gave way to the menu.
          collapseAt={1024}
          search={search}
          searchPlacement="center"
          externalInNewTab
          sameTabHosts={SAME_TAB_HOSTS}
          currentPath={toSitePath(pathname)}
          Link={Link}
          // Signed in, the mark leads to the dashboard: "/" only sends a
          // member on to the Cat, so "home" meant a third place.
          brandHref={authStatus.authenticated ? ROUTES.DASHBOARD.HOME : '/'}
          leading={
            showSidebarToggle && onToggleSidebar ? (
              <MenuToggleButton onClick={onToggleSidebar} ariaLabel="Toggle sidebar" />
            ) : undefined
          }
          brand={
            <>
              <BrandMark href="" compact showWordmark={false} className="sm:hidden" />
              <BrandMark href="" className="hidden sm:flex" />
              <span className="sr-only sm:hidden">{APP_NAME}</span>
            </>
          }
          actions={actions}
          sheetActions={sheetActions}
          // One close control: the bar's, right above the sheet.
          sheetClose={false}
          // The phone menu is the hamburger left of the logo, as it was.
          menuPlacement="start"
          menuLabelStyle="icon"
          // The brand never shrinks or clips; the other items fold first.
          brandShrink={false}
          // The sheet as before: PRODUCT over its first places, and the two
          // ways in pinned to its foot.
          primaryHeading
          sheetActionsPlacement="bottom"
          // The old menu's title row: "Menu" in the secondary ink.
          sheetTitle={<span className="text-fg-secondary">Menu</span>}
        />
        {/* Email Confirmation Banner — under the masthead, inside the fixed
            wrapper, so it hides with it on scroll and sits below the notch
            like it. It publishes its height (--header-banner-height) so the
            page and sticky bars make room. Only on in-app surfaces: hiding it
            on marketing/auth pages avoids pushing the sign-in form down. Also
            hidden for anonymous users (signInAnonymously): they have no
            email to confirm. */}
        {isAuthRoute &&
          authStatus.authenticated &&
          authState.user &&
          !authState.user.is_anonymous && (
            <EmailConfirmationBanner
              emailConfirmedAt={authState.user.email_confirmed_at}
              userId={authState.user.id}
            />
          )}
      </div>

      {/* One palette for both triggers above (and ⌘K / "/" anywhere). */}
      {showSearch && <CommandPaletteHost />}

      {showNotifications && (
        <NotificationCenter
          isOpen={showNotifications}
          onClose={() => setShowNotifications(false)}
          returnFocusRef={notificationsButtonRef}
        />
      )}
    </>
  );
}

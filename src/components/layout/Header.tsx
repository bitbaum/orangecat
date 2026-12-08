'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useHeaderScroll } from '@/hooks/useHeaderScroll';
import { useMobileMenu } from '@/hooks/useMobileMenu';
import { useIsAuthRoute } from '@/hooks/useRouteContext';
import { useIsDesktop } from '@/hooks/useMediaQuery';
import { useMobileMenuAnimation } from '@/hooks/useMobileMenuAnimation';
import { authNavigationItems, getHeaderNavigationItems } from '@/config/navigation';
import { getAuthStatus } from '@/lib/auth/utils';
import { ROUTES } from '@/config/routes';
import { getHeaderClasses } from '@/lib/ui/header-utils';
import { HEADER_DIMENSIONS, HEADER_SPACING, VISITOR_MENU_ID } from '@/constants/header';
import Logo from './Logo';
import AuthButtons from './AuthButtons';
import { HeaderCreateButton } from '@/components/dashboard/HeaderCreateButton';
import { CommandPaletteHost, SearchTrigger } from '@/components/search/SearchTrigger';
import NotificationCenter from '@/components/notifications/NotificationCenter';
import { EmailConfirmationBanner } from './EmailConfirmationBanner';
import { MessagesButton, NotificationsButton } from './HeaderActions';
import { MenuToggleButton } from './MenuToggleButton';
import { DesktopNavigation } from './DesktopNavigation';
import { MobileMenu } from './MobileMenu';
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
 * Unified Header Component
 *
 * Single header component that adapts to both public and authenticated contexts.
 * Handles all navigation, search, notifications, and user interactions.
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
  const mobileMenu = useMobileMenu();
  const isAuthRoute = useIsAuthRoute();
  const navigation = getHeaderNavigationItems();

  // Marketing nav (top links + hamburger menu) is for anonymous visitors
  // only. Signed-in users get ONE navigation system — the app sidebar +
  // header actions — everywhere, including public pages and 404/error
  // pages, instead of a second competing marketing nav.
  // A visitor on an app surface (Discover, a public listing) gets it too: it
  // was their only way to the rest of the site. There it waits for auth to
  // settle, so a signed-in person never sees it flash before the sidebar.
  const showMarketingNav = !authStatus.authenticated && (!isAuthRoute || authStatus.ready);

  // Mobile menu animation state
  const { menuRef, buttonRef, isClosing, handleClose } = useMobileMenuAnimation({
    isOpen: mobileMenu.isOpen,
    onClose: mobileMenu.close,
  });

  // Signed in, the mark leads to the dashboard: "/" only redirects a member
  // to the Cat, so "home" meant a third place.
  const logoHref = authStatus.authenticated ? ROUTES.DASHBOARD.HOME : undefined;

  // Header classes with scroll behavior
  const headerClasses = getHeaderClasses(isScrolled, isHidden, className);

  return (
    <>
      <header
        className={`app-header ${headerClasses}`}
        style={{
          paddingTop: 'env(safe-area-inset-top, 0px)',
        }}
      >
        {/* Mobile-First Header: Optimized for small screens */}
        <div
          className={`mx-auto ${HEADER_SPACING.MAX_WIDTH} ${HEADER_DIMENSIONS.HEIGHT_MOBILE} ${HEADER_DIMENSIONS.HEIGHT_DESKTOP} ${HEADER_SPACING.CONTAINER_PADDING} flex items-center justify-between w-full ${HEADER_SPACING.ITEM_GAP}`}
        >
          {/* Left Section: Menu + Logo (Mobile-First) */}
          <div className={`flex items-center ${HEADER_SPACING.ITEM_GAP} shrink-0`}>
            {/* Sidebar/Menu Toggle - Always first, proper touch target */}
            {showSidebarToggle && onToggleSidebar ? (
              <MenuToggleButton onClick={onToggleSidebar} ariaLabel="Toggle sidebar" />
            ) : showMarketingNav ? (
              <MenuToggleButton
                ref={buttonRef}
                onClick={() => (mobileMenu.isOpen ? handleClose() : mobileMenu.open())}
                ariaLabel={mobileMenu.isOpen ? 'Close navigation menu' : 'Open navigation menu'}
                expanded={mobileMenu.isOpen}
                controls={VISITOR_MENU_ID}
              />
            ) : null}

            {/* Logo - Icon only on mobile, text on larger screens */}
            <div className="flex-shrink-0 min-w-0">
              <Logo showText={false} size="sm" className="sm:hidden" href={logoHref} />
              <Logo showText={true} size="md" className="hidden sm:inline-flex" href={logoHref} />
            </div>

            {/* Desktop Navigation Links — anonymous marketing surfaces only.
                Signed-in users navigate via the sidebar; rendering these for
                them (e.g. on 404/error or public pages) was a second,
                redundant nav system. */}
            {showMarketingNav && <DesktopNavigation items={navigation} />}
          </div>

          {/* Center Section: Search trigger (Desktop only). Opens the
              CommandPalette — see src/components/search/CommandPalette.tsx. */}
          {showSearch && (
            <div className="hidden md:flex flex-1 min-w-0 max-w-sm lg:max-w-md mx-4 lg:mx-8">
              <SearchTrigger />
            </div>
          )}

          {/* Right Section: Actions (Mobile-Optimized) */}
          <div className={`flex items-center ${HEADER_SPACING.ACTION_GAP} flex-shrink-0`}>
            {/* Mobile search — icon-only trigger that opens the same palette. */}
            {showSearch && (
              <div className="md:hidden">
                <SearchTrigger compact />
              </div>
            )}

            {/* Create Button (signed in, in-app only) - Icon only on mobile */}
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

            {/* Theme Toggle */}
            <ThemeToggle />

            {/* User Menu or Auth Buttons */}
            <div className="flex-shrink-0">
              {authStatus.authenticated ? <AccountMenuControl /> : <AuthButtons />}
            </div>
          </div>
        </div>
        {/* Email Confirmation Banner — inside the header, so it hides with it on
            scroll and sits below the notch like it. It used to be fixed at
            top-14 on its own: under the header on notched phones, left behind
            when the header hid, and laid over the top of every page. It
            publishes its height (--header-banner-height) so the page and
            sticky bars make room. Only on in-app surfaces. Hiding it on
            marketing/auth pages avoids pushing the sign-in form down. Also
            hide for anonymous users (signInAnonymously) — they have no email
            to confirm, so the banner is nonsensical and just adds noise to
            the "Try it anonymously" upgrade-anytime flow. */}
        {isAuthRoute &&
          authStatus.authenticated &&
          authState.user &&
          !authState.user.is_anonymous && (
            <EmailConfirmationBanner
              emailConfirmedAt={authState.user.email_confirmed_at}
              userId={authState.user.id}
            />
          )}
      </header>

      {/* One palette for both triggers above (and ⌘K / "/" anywhere). */}
      {showSearch && <CommandPaletteHost />}

      {/* Notification Center */}
      {showNotifications && (
        <NotificationCenter
          isOpen={showNotifications}
          onClose={() => setShowNotifications(false)}
          returnFocusRef={notificationsButtonRef}
        />
      )}

      {/* Mobile Menu (anonymous marketing surfaces only) */}
      {showMarketingNav && (
        <MobileMenu
          isOpen={mobileMenu.isOpen}
          isClosing={isClosing}
          menuRef={menuRef}
          navigation={navigation}
          signIn={authNavigationItems[0]}
          getStarted={authNavigationItems[1]}
          onClose={handleClose}
        />
      )}
    </>
  );
}

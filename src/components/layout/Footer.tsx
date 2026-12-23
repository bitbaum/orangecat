'use client';

import React from 'react';
import { SiteFooter } from '@bitbaum/sitekit/react';
import Link from '@/components/ui/Link';
import { FeedbackLink } from '@/components/feedback/FeedbackLink';
import { BrandMark } from '@/components/shell/BrandMark';
import { footerNavigation } from '@/config/navigation';
import { SAME_TAB_HOSTS, footerGroups, siteChrome, toSitePath } from '@/config/site-chrome';
import { APP_NAME } from '@/config/brand';
import { getRouteSurface, type RouteSurface } from '@/config/routes';
import { useShellPathname } from '@/hooks/useShellPathname';
import { ArrowUp } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { scrollBehavior } from '@/lib/scroll-behavior';

/**
 * Whether the site footer belongs on this page: every public page, and an app
 * surface (Discover, a public listing) when a visitor is on it — signed out it
 * was a page with no way to the rest of the site. Waits for auth to settle on
 * app surfaces so a signed-in person never sees it flash.
 */
export function showsSiteFooter(
  surface: RouteSurface,
  auth: { signedIn: boolean; settled: boolean }
): boolean {
  if (auth.signedIn) {
    return false;
  }
  return surface === 'public' || (surface === 'app' && auth.settled);
}

interface FooterProps {
  /** Pad below for the phone tab bar (a visitor's footer on an app surface). */
  clearsMobileNav?: boolean;
}

/**
 * The site footer: @bitbaum/sitekit's SiteFooter, given OrangeCat's columns
 * (config/navigation.ts → config/site-chrome.ts) and, in its `extra` slot, the
 * social links and the licence line. Back to top sits on its top edge, as it
 * always has.
 */
const Footer = React.memo(function Footer({ clearsMobileNav = false }: FooterProps) {
  const pathname = useShellPathname();
  const { user, hydrated, isLoading } = useAuth();
  const shouldRender = showsSiteFooter(getRouteSurface(pathname), {
    signedIn: hydrated && !!user,
    settled: hydrated && !isLoading,
  });

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  };

  // Marketing footer is for anonymous visitors only. Signed-in users keep
  // the app chrome everywhere — including public pages and 404/error pages
  // — instead of getting a second marketing nav system.
  if (!shouldRender) {
    return null;
  }

  return (
    <div className={`relative mt-auto ${clearsMobileNav ? 'app-bottom-nav-clearance' : ''}`}>
      <button
        onClick={scrollToTop}
        className="absolute -top-5.5 right-4 sm:right-8 h-11 w-11 bg-surface-base text-fg-primary rounded-md border border-default hover:bg-surface-overlay transition-colors focus:outline-hidden focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background flex items-center justify-center group z-10"
        aria-label="Back to top"
        type="button"
      >
        <ArrowUp className="w-4 h-4" />
      </button>

      <SiteFooter
        appearance="application"
        chrome={siteChrome}
        groups={footerGroups}
        Link={Link}
        brand={<BrandMark href="" />}
        externalInNewTab
        sameTabHosts={SAME_TAB_HOSTS}
        currentPath={toSitePath(pathname)}
        // The brand is the first of six columns, its social links under it,
        // and the legal links one row on a phone, as before.
        brandColumn
        // Legal as one row, under its own heading on a phone too.
        inlineLastGroup="heading"
        brandExtra={
          <span className="flex gap-4">
            {footerNavigation.social.map(item => (
              <a
                key={item.name}
                href={item.href}
                className="group h-11 w-11 bg-surface-base border border-default rounded-md flex items-center justify-center text-fg-secondary hover:text-fg-primary hover:bg-surface-overlay transition-colors focus:outline-hidden focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background"
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Follow us on ${item.name}`}
              >
                {item.icon && (
                  <item.icon className="h-5 w-5 transition-transform group-hover:scale-110" />
                )}
              </a>
            ))}
          </span>
        }
        extra={<FeedbackLink />}
        copyright={<>&copy; 2026 {APP_NAME}. Open source under the MIT licence.</>}
      />
    </div>
  );
});

Footer.displayName = 'Footer';

export default Footer;

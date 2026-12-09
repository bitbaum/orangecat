'use client';
import Link from '@/components/ui/Link';
import { usePathname } from 'next/navigation';
import { Download } from 'lucide-react';
import { Mark } from '@/components/brand/Mark';
import { HEADER_DIMENSIONS } from '@/constants/header';
import { useAuth } from '@/hooks/useAuth';
import { APP_NAME } from '@/config/brand';
import { ROUTES } from '@/config/routes';
import type { OwnApp } from '@/config/own-apps';
import { useInstallPrompt } from './useInstallPrompt';

const isIn = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);

/**
 * A separate app's own bar, in place of the site header: the app's mark and
 * name (or its sections), the install offer where the browser makes one, and
 * the way back to OrangeCat. Fixed and as tall as the site header, with its
 * `app-header` class, so every surface that measures from the header (the
 * messages frame, a chat that hides the header on a phone) works unchanged.
 */
export function OwnAppBar({ app }: { app: OwnApp }) {
  const pathname = usePathname() ?? '';
  const install = useInstallPrompt();
  const { user } = useAuth();
  const homeHref = user ? ROUTES.DASHBOARD.HOME : ROUTES.HOME;
  const link = 'inline-flex min-h-11 items-center rounded-lg px-3 text-sm';

  return (
    <header
      className="app-header fixed inset-x-0 top-0 z-header border-b border-default bg-surface-page/90 backdrop-blur"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <div
        className={`mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 sm:px-4 ${HEADER_DIMENSIONS.HEIGHT_MOBILE} ${HEADER_DIMENSIONS.HEIGHT_DESKTOP}`}
      >
        <div className="flex min-w-0 items-center gap-1">
          <Link
            href={app.startUrl}
            aria-label={app.sections.length ? `${app.name} home` : undefined}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 pr-2 font-heading text-lg font-semibold"
          >
            <Mark mark={app.mark} size={26} />
            {app.sections.length === 0 && app.name}
          </Link>
          {app.sections.length > 0 && (
            <nav aria-label={app.name} className="flex min-w-0 items-center gap-1">
              {app.sections.map(section => {
                const active = isIn(pathname, section.href);
                return (
                  <Link
                    key={section.href}
                    href={section.href}
                    aria-current={active ? 'page' : undefined}
                    className={`${link} font-medium ${active ? 'bg-surface-overlay text-fg-primary' : 'text-fg-secondary hover:bg-surface-overlay/60 hover:text-fg-primary'}`}
                  >
                    {section.name}
                  </Link>
                );
              })}
            </nav>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {install && (
            <button
              type="button"
              onClick={install}
              className={`${link} gap-2 text-fg-secondary hover:text-fg-primary`}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span className="max-sm:sr-only">Install app</span>
            </button>
          )}
          <Link href={homeHref} className={`${link} text-fg-secondary hover:text-fg-primary`}>
            {APP_NAME}
          </Link>
        </div>
      </div>
    </header>
  );
}

'use client';

/**
 * Whose list this is, at its foot: the person's face and name. The row opens
 * what the app's bar used to carry (settings, the way to the rest of the
 * site, the browser's offer to install, signing out), so Catbot's own window
 * needs no bar above the list.
 */

import { useRouter } from 'next/navigation';
import { ChevronUp } from 'lucide-react';
import Link from '@/components/ui/Link';
import { useInstallPrompt } from '@/components/layout/own-app/useInstallPrompt';
import { brand } from '@/config/brand';
import { COMPANION_COPY } from '@/config/companions';
import { ROUTES } from '@/config/routes';
import { useAuth } from '@/hooks/useAuth';
import { useDismissableMenu } from '@/hooks/useDismissableMenu';
import { bylineName } from '@/utils/byline';
import { PeopleFaces } from './PersonFace';

export function ListOwner() {
  const { user, profile, signOut } = useAuth();
  const install = useInstallPrompt();
  const router = useRouter();
  const { isOpen: open, setIsOpen: setOpen, rootRef, triggerRef, onBlur } = useDismissableMenu();
  const copy = COMPANION_COPY.talk.owner;
  if (!user) {
    return null;
  }
  const name = bylineName(profile?.name, profile?.username);
  const item =
    'flex min-h-11 w-full items-center px-4 text-left text-base text-fg-primary hover:bg-surface-hover';
  return (
    <div ref={rootRef} onBlur={onBlur} className="relative">
      {open && (
        <div
          role="menu"
          className="absolute inset-x-0 bottom-full z-20 mb-1 overflow-hidden rounded-2xl border border-subtle bg-surface-base shadow-lg"
        >
          <Link
            href={ROUTES.SETTINGS}
            role="menuitem"
            className={item}
            onClick={() => setOpen(false)}
          >
            {copy.settings}
          </Link>
          <Link href={ROUTES.DASHBOARD.HOME} role="menuitem" className={item}>
            {brand.name}
          </Link>
          {install && (
            <button
              type="button"
              role="menuitem"
              className={item}
              onClick={() => {
                setOpen(false);
                install();
              }}
            >
              {copy.install}
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className={item}
            onClick={() => {
              setOpen(false);
              void signOut().then(() => router.push(ROUTES.HOME));
            }}
          >
            {copy.signOut}
          </button>
        </div>
      )}
      <button
        ref={triggerRef}
        type="button"
        aria-label={copy.menu(name)}
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
        className="flex min-h-12 w-full items-center gap-3 rounded-2xl px-2 text-left hover:bg-surface-hover"
      >
        <PeopleFaces faces={[{ name, avatarUrl: profile?.avatar_url ?? null }]} size={32} />
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-fg-primary">{name}</span>
        <ChevronUp
          className={`h-4 w-4 shrink-0 text-fg-tertiary ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
    </div>
  );
}

'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { Mark } from '@/components/brand/Mark';
import { STUDIO_MARK } from '@/config/studio-mark';
import { ROUTES } from '@/config/routes';

/** The browser's install offer, which only Chromium-family browsers send. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

/**
 * The Studio's own bar. The Studio is its own app (owner, 2026-11-15:
 * "OrangeCat is so massive that we need separate apps for some things"), so
 * it wears its own name, not the OrangeCat site header, and offers to install
 * itself where the browser allows.
 */
export function StudioTopBar() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  useEffect(() => {
    const keep = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as InstallPromptEvent);
    };
    const installed = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', keep);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', keep);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);

  return (
    <header className="sticky top-0 z-30 border-b border-default bg-surface-page/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
        <Link
          href={ROUTES.STUDIO}
          className="inline-flex min-h-11 items-center gap-2 font-heading text-lg font-semibold"
        >
          <Mark mark={STUDIO_MARK} size={24} />
          Studio
        </Link>
        <div className="flex items-center gap-1">
          {installPrompt && (
            <button
              type="button"
              onClick={() => void installPrompt.prompt().finally(() => setInstallPrompt(null))}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-fg-secondary hover:text-fg-primary"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Install app
            </button>
          )}
          <Link
            href={ROUTES.HOME}
            className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm text-fg-secondary hover:text-fg-primary"
          >
            OrangeCat
          </Link>
        </div>
      </div>
    </header>
  );
}

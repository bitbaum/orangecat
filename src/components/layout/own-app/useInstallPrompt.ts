'use client';
import { useEffect, useState } from 'react';

/** The browser's install offer, which only Chromium-family browsers send. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

/** The offer to install the page as an app, while the browser makes one. */
export function useInstallPrompt() {
  const [offer, setOffer] = useState<InstallPromptEvent | null>(null);
  useEffect(() => {
    const keep = (e: Event) => {
      e.preventDefault();
      setOffer(e as InstallPromptEvent);
    };
    const installed = () => setOffer(null);
    window.addEventListener('beforeinstallprompt', keep);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', keep);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);
  const install = offer ? () => void offer.prompt().finally(() => setOffer(null)) : null;
  return install;
}

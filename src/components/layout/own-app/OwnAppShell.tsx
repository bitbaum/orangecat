'use client';
import type { ReactNode } from 'react';
import GlobalCatLauncher from '@/components/ai-chat/GlobalCatLauncher';
import { MessageSyncManagerInitializer } from '@/components/MessageSyncManagerInitializer';
import type { OwnApp } from '@/config/own-apps';
import { ViewportHeightSync } from '../ViewportHeightSync';
import { OwnAppBar } from './OwnAppBar';

/**
 * The frame of a separate app (config/own-apps.ts): its own bar, the page, and
 * the Cat where the site would show it. No site header, sidebar, footer or
 * tab bar. With no tab bar, what cleared it clears the home indicator instead
 * (globals.css, `.oc-own-app`).
 */
export function OwnAppShell({
  app,
  showCat,
  children,
}: {
  app: OwnApp;
  showCat: boolean;
  children: ReactNode;
}) {
  return (
    <div className="oc-own-app min-h-screen bg-surface-page" data-own-app={app.id}>
      <MessageSyncManagerInitializer />
      <ViewportHeightSync />
      <OwnAppBar app={app} />
      {/* The page's main landmark comes from AppShell: one per page. */}
      <div className="app-header-offset">{children}</div>
      {showCat && <GlobalCatLauncher />}
    </div>
  );
}

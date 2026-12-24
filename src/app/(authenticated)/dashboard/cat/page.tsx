/**
 * Cat — conversational AI entry (chat-first)
 *
 * The whole screen is the chat: chatkit's ChatApp with the Cat's transport
 * (ModernChatPanel) — its chat list, New chat, Temporary chat, reopening the
 * chat you were in. Everything about configuring Cat lives on the Cat
 * settings page; old `?tab=context|controls` links are forwarded there.
 */

'use client';

import { useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useRequireAuth } from '@/hooks/useAuth';
import Loading from '@/components/Loading';
import { ModernChatPanel } from '@/components/ai-chat/ModernChatPanel/index';
import { useCatQuota } from '@/components/ai-chat/ModernChatPanel/hooks/useCatQuota';
import { WaitingForYou } from '@/components/planner/WaitingForYou';
import { CatDrawerPlaces } from '@/components/ai-chat/CatChatToolbar';
import {
  QuotaMeter,
  isQuotaWorthShowing,
} from '@/components/ai-chat/ModernChatPanel/components/QuotaMeter';
import { CAT_HUB_COPY, CAT_HUB_TAB_HREFS } from '@/config/cat-hub';
import { CAT_QUERY_PARAM } from '@/config/cat-door';
import { APP_CONTENT_HEIGHT_CLASS } from '@/config/layout-chrome';

export default function CatHubPage() {
  const { user, isLoading } = useRequireAuth();
  const searchParams = useSearchParams();
  const router = useRouter();
  const oldTab = searchParams?.get('tab');
  const forwardTo =
    oldTab === 'context' || oldTab === 'controls' ? CAT_HUB_TAB_HREFS[oldTab] : null;
  const { quota, refresh: refreshQuota } = useCatQuota();

  useEffect(() => {
    if (forwardTo) {
      router.replace(forwardTo);
    }
  }, [forwardTo, router]);

  if (isLoading || forwardTo) {
    return <Loading fullScreen message="Loading..." />;
  }

  if (!user) {
    return null;
  }

  return (
    // Viewport-locked to the region below the fixed header (the mobile bottom
    // nav is hidden on this route — see getRouteChrome), so the composer
    // stays above the keyboard and the thread scrolls under it.
    <div className={`relative flex min-h-0 flex-col ${APP_CONTENT_HEIGHT_CLASS}`}>
      <h1 className="sr-only">{CAT_HUB_COPY.title}</h1>
      {/* It scrolls inside itself: however much waits, the composer stays on the screen. */}
      <WaitingForYou
        onlyBots
        className="mx-auto mb-2 max-h-[40dvh] w-full max-w-3xl shrink-0 overflow-y-auto"
      />
      <ModernChatPanel
        className="min-h-0 min-w-0 flex-1"
        // The header is chatkit's: Chats, title, New chat, "…". The Cat's own
        // places sit in the chat drawer, and the budget under the composer,
        // where it is read while typing (G's review, 2026-12-04).
        historySlot={<CatDrawerPlaces />}
        footnote={isQuotaWorthShowing(quota) ? <QuotaMeter quota={quota} /> : undefined}
        deepLinkParam={CAT_QUERY_PARAM}
        isNewUser={searchParams?.get('welcome') === 'true'}
        onTurnSettled={refreshQuota}
      />
    </div>
  );
}

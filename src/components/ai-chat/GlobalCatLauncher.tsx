'use client';

import { useEffect, useState } from 'react';
import Link from '@/components/ui/Link';
import { usePathname } from 'next/navigation';
import FocusLock from 'react-focus-lock';
import { X, Maximize2 } from 'lucide-react';
import { ModernChatPanel } from '@/components/ai-chat/ModernChatPanel/index';
import { describePageForCat } from '@/config/cat-page-context';
import { getRouteChrome, ROUTES } from '@/config/routes';
import { BrandMarkIcon } from '@/components/shell/BrandMarkIcon';
import { cn } from '@/lib/utils';
import { useSoftKeyboard } from '@/hooks/useSoftKeyboard';

/**
 * Global Cat launcher — a floating button on every app page that opens Cat as a
 * slide-over, WITHOUT leaving the page. Because it lives on top of the current
 * page, it passes that page (and its entity, if any) to Cat, so "summarise this
 * project" / "who's asking about this?" work in context. The full history +
 * settings still live at the Cat hub, one click away via the expand button.
 *
 * Mounted once in AppShell; the parent decides when to render it (authed app
 * surfaces only, never the Cat hub itself).
 *
 * It YIELDS WHILE YOU READ. A 56px circle pinned to the right edge sits on top
 * of whatever body text is behind it, permanently — on the AI settings page it
 * covered the free-pool card's refresh control, the end of "resets in 15h 33m",
 * and the tail of a sentence about whose keys are whose. A floating control
 * that never moves is a floating control that eventually lands on something
 * that matters, so this one fades out while the page is scrolling and comes
 * back when it stops.
 */
/** What can be open inside the Cat panel and closes on its own Escape. */
export const CAT_INNER_LAYER = 'dialog[open], [role="menu"]';

export default function GlobalCatLauncher() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // Keep the drawer's conversation across open/close within a session, so
  // reopening resumes the thread instead of starting cold.
  const [conversationId, setConversationId] = useState<string | null>(null);

  const page = describePageForCat(pathname);

  // Out of the way while typing: the keyboard pushes the field being typed
  // into right up to where this button floats.
  const typing = useSoftKeyboard();
  const hasMobileCatTab = !getRouteChrome(pathname ?? '').hideMobileBottomNav;

  // Out of the way while the page is moving; back when it settles.
  const [scrolling, setScrolling] = useState(false);
  useEffect(() => {
    if (open) {
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    const onScroll = () => {
      setScrolling(true);
      clearTimeout(timer);
      timer = setTimeout(() => setScrolling(false), 450);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      clearTimeout(timer);
    };
  }, [open]);

  // Close on Escape, unless Escape is for something open inside the panel (a
  // menu, a sheet): that closes on its own. This listener runs before theirs,
  // so they are still open here. Closing the panel used to throw away the
  // menu and the message being typed with it.
  useEffect(() => {
    if (!open) {
      return;
    }
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented) {
        return;
      }
      if (document.querySelector(CAT_INNER_LAYER)) {
        return;
      }
      setOpen(false);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      {/* Floating launcher — anchored clear of the bottom nav and the home
          indicator (.app-fab-anchor), and faded while the page scrolls. It
          stays mounted (invisible) while the panel is open, so closing the
          panel can hand focus back to it instead of the top of the page. */}
      {!typing && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Ask Cat about this page"
          // The Loki feedback widget also lives bottom-right; this tells it
          // never to sit on the Cat (its host contract, widget/host-scan.ts).
          data-fc-avoid=""
          className={cn(
            'app-fab-anchor fixed right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-fg-primary text-fg-inverted shadow-lg md:right-6',
            hasMobileCatTab && 'hidden md:flex',
            'transition-all duration-200 hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
            // Still focusable while faded: a keyboard user never triggers the
            // scroll state, and hiding it from them would be a regression.
            scrolling && 'pointer-events-none opacity-0 focus-visible:opacity-100',
            open && 'invisible'
          )}
          title="Ask Cat about this page"
        >
          <BrandMarkIcon size={24} />
        </button>
      )}

      {open && (
        <>
          {/* Backdrop (mobile emphasis; desktop keeps the page visible behind). */}
          <div
            className="fixed inset-0 z-40 bg-black/40 sm:bg-black/20"
            onClick={() => setOpen(false)}
            aria-hidden
          />

          {/* A modal panel: focus stays inside while it is open and returns
              to the launcher (or whatever opened it) when it closes. */}
          <FocusLock returnFocus>
            <aside
              role="dialog"
              aria-modal="true"
              aria-label="Cat"
              className={cn(
                'fixed inset-y-0 right-0 z-50 flex w-full flex-col bg-surface-page shadow-2xl',
                'sm:w-[420px] sm:border-l sm:border-default'
              )}
            >
              <ModernChatPanel
                className="min-h-0 flex-1"
                conversationId={conversationId}
                onConversationChange={setConversationId}
                // The panel is 420px wide whatever the window is: the chat list
                // is always a drawer here, and a reload starts on a new chat
                // about the page then on screen.
                railQuery="not all"
                rememberKey={null}
                pageContext={page}
                footnote={page?.label ? `Looking at ${page.label}` : undefined}
                headerStart={
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="ck-glass ck-app-icon"
                    aria-label="Close Cat"
                    title="Close Cat"
                  >
                    <X className="h-4 w-4" />
                  </button>
                }
                headerEnd={
                  <Link
                    href={ROUTES.DASHBOARD.CAT}
                    onClick={() => setOpen(false)}
                    className="ck-glass ck-app-icon"
                    title="Open the full Cat"
                    aria-label="Open the full Cat page"
                  >
                    <Maximize2 className="h-4 w-4" />
                  </Link>
                }
              />
            </aside>
          </FocusLock>
        </>
      )}
    </>
  );
}

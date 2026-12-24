'use client';

/**
 * The Cat's own places, in chatkit's chat drawer (ChatApp `historySlot`).
 *
 * The header is chatkit's alone: Chats, the chat's title, New chat, and "…"
 * (Temporary chat, Share, Rename, Delete). At 390px OrangeCat's own round
 * buttons (Home, the Loki hammer, the settings sliders) sat beside them, six
 * round buttons that left the title "Let's …" (G's review, 2026-12-04). They
 * live here instead, as labelled rows under the conversations:
 *
 *   Home          on phones, where the app header steps aside for the chat
 *                 (getRouteChrome().immersiveChat); the sidebar has it above
 *   To-do, Calendar, Bots  on phones, for the same reason: from the Cat they
 *                 were behind Home and then the menu, three taps away
 *   Cat settings  the ONE place for the model, tools and connections
 *   Loki          its sheet: what to ask, and whether this account is linked
 */

import Link from '@/components/ui/Link';
import { House, Settings2 } from 'lucide-react';
import { everydayNavItems } from '@/config/navigation';
import { ROUTES } from '@/config/routes';
import { LokiChip } from './LokiChip';

const ROW =
  'flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm text-fg-primary transition-colors hover:bg-surface-raised';

export function CatDrawerPlaces() {
  return (
    <nav aria-label="Cat places" className="oc-chat-places">
      <Link href={ROUTES.DASHBOARD.HOME} className={`${ROW} md:hidden`}>
        <House className="h-4 w-4 flex-shrink-0" aria-hidden />
        Home
      </Link>
      {everydayNavItems.map(({ name, href, icon: Icon }) => (
        <Link key={href} href={href} className={`${ROW} md:hidden`}>
          <Icon className="h-4 w-4 flex-shrink-0" aria-hidden />
          {name}
        </Link>
      ))}
      <Link href={ROUTES.DASHBOARD.CAT_SETTINGS} className={ROW}>
        <Settings2 className="h-4 w-4 flex-shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">
          Cat settings <span className="text-fg-secondary">· model, tools, connections</span>
        </span>
      </Link>
      <LokiChip variant="row" />
    </nav>
  );
}

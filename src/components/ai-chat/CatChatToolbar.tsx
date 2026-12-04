'use client';

/**
 * The Cat's own controls in chatkit's ChatApp header. ChatApp draws the rest
 * of the row — Chats, the chat's title, New chat, and "…" with Temporary
 * chat, Rename and Delete — so these are only what is OrangeCat's:
 *
 *   end — the quota chip when it matters, and ONE "More" button. Home (on
 *         phones, where the app header steps aside for the chat), Cat
 *         settings and Loki live in its menu: six round buttons left the
 *         title about 50px at 390px, and the hammer had no word.
 *
 * The button is ChatApp's own solid 44px pill (`ck-glass`), so the row reads
 * as one header, not two toolbars stacked.
 */

'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Hammer, House, MoreVertical, Settings2 } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ROUTES } from '@/config/routes';
import { LokiChip } from './LokiChip';
import { QuotaMeter, isQuotaWorthShowing } from './ModernChatPanel/components/QuotaMeter';
import type { CatQuota } from './ModernChatPanel/hooks/useCatQuota';

const MENU_ITEM = 'min-h-11 gap-2 px-3 text-base';

export function CatHeaderEnd({ quota = null }: { quota?: CatQuota | null }) {
  const router = useRouter();
  const [lokiOpen, setLokiOpen] = useState(false);
  return (
    <div className="oc-chat-header-end">
      {/* min-w-0: the chip truncates rather than push the title out. */}
      {isQuotaWorthShowing(quota) && <QuotaMeter quota={quota} className="min-w-0" />}
      <div className="relative">
        <DropdownMenu>
          <DropdownMenuTrigger
            className="ck-glass ck-app-icon"
            aria-label="More: Cat settings, Loki"
            title="More"
          >
            <MoreVertical className="h-4 w-4" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-44">
            <DropdownMenuItem
              className={`${MENU_ITEM} md:hidden`}
              onSelect={() => router.push(ROUTES.DASHBOARD.HOME)}
            >
              <House className="h-4 w-4" aria-hidden /> Home
            </DropdownMenuItem>
            <DropdownMenuItem
              className={MENU_ITEM}
              onSelect={() => router.push(ROUTES.DASHBOARD.CAT_SETTINGS)}
            >
              <Settings2 className="h-4 w-4" aria-hidden /> Cat settings
            </DropdownMenuItem>
            <DropdownMenuItem className={MENU_ITEM} onSelect={() => setLokiOpen(true)}>
              <Hammer className="h-4 w-4" aria-hidden /> Loki
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {/* Loki's sheet, opened from the menu; anchored under the button. */}
        <LokiChip open={lokiOpen} onOpenChange={setLokiOpen} />
      </div>
    </div>
  );
}

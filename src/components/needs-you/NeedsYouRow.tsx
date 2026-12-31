'use client';

/**
 * One row of "Needs you": what it is, since when, and the one action that
 * settles it. Where the action is a yes that can be given right here ("It
 * arrived", "Mark as sent") it is a button; everything else opens the page it
 * is done on. On a phone the action sits under the sentence, full sentence
 * first, so a long title never pushes the button off the screen.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import {
  Banknote,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  Cat,
  FileText,
  Flag,
  Image as ImageIcon,
  Megaphone,
  MessageCircle,
  Package,
  RefreshCw,
  Share2,
  Sparkles,
  Ticket,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import Link from '@/components/ui/Link';
import { API_ROUTES } from '@/config/api-routes';
import { NEEDS_YOU_COPY, type NeedsYouKind } from '@/config/needs-you';
import { ORDER_SENT_COPY } from '@/config/orders';
import type { NeedsYouItem } from '@/domain/needs-you/types';
import { unwrapApiResponse } from '@/lib/api/client-response';
import { formatRelativeTimeFine } from '@/utils/dates';

const ICON: Record<NeedsYouKind, LucideIcon> = {
  claim: Banknote,
  order: Package,
  booking_request: CalendarClock,
  message: MessageCircle,
  question: Cat,
  event: CalendarDays,
  ticket: Ticket,
  booking: CalendarCheck,
  source: RefreshCw,
  match: Sparkles,
  draft: FileText,
  no_way_to_pay: Wallet,
  no_picture: ImageIcon,
  quiet: Share2,
  backers: Megaphone,
  event_over: Flag,
};

const postJson = (url: string, body?: unknown) =>
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

/** The quiet line: who suggests it or what more there is, and since when for somebody waiting. */
function quietLine(item: NeedsYouItem): string {
  const parts: string[] = [];
  if (item.group === 'offer') {
    parts.push(NEEDS_YOU_COPY.fromCat);
  }
  if (item.detail) {
    parts.push(item.detail);
  }
  if (item.group === 'waiting') {
    parts.push(formatRelativeTimeFine(item.since));
  }
  return parts.join(' · ');
}

export function NeedsYouRow({
  item,
  onSettled,
}: {
  item: NeedsYouItem;
  /** The item was settled here and leaves the list. */
  onSettled: (key: string) => void;
}) {
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const Icon = ICON[item.kind];
  const act = item.act;
  const quiet = quietLine(item);

  const run = async (which: 'yes' | 'no', call: () => Promise<Response>, done: string) => {
    setBusy(which);
    try {
      await unwrapApiResponse<unknown>(await call(), NEEDS_YOU_COPY.done.failed);
      toast.success(done);
      onSettled(item.key);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : NEEDS_YOU_COPY.done.failed);
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className="flex items-start gap-3 px-3 py-3">
      <span className="oc-icon-tile h-10 w-10 shrink-0">
        <Icon className="h-5 w-5 text-fg-secondary" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="mb-0 break-words font-medium text-fg-primary">{item.text}</p>
        {quiet && <p className="mb-0 break-words text-xs text-fg-tertiary">{quiet}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {act?.type === 'claim' && (
            <>
              <Button
                variant="primary"
                size="sm"
                isLoading={busy === 'yes'}
                disabled={busy !== null}
                onClick={() =>
                  void run(
                    'yes',
                    () => postJson(API_ROUTES.PAYMENTS.BY_ID(act.id), { action: 'seller_confirm' }),
                    NEEDS_YOU_COPY.done.arrived
                  )
                }
              >
                {NEEDS_YOU_COPY.act.arrived}
              </Button>
              {act.canDeny && (
                <Button
                  variant="outline"
                  size="sm"
                  isLoading={busy === 'no'}
                  disabled={busy !== null}
                  onClick={() =>
                    void run(
                      'no',
                      () => postJson(API_ROUTES.PAYMENTS.BY_ID(act.id), { action: 'seller_deny' }),
                      NEEDS_YOU_COPY.done.notYet
                    )
                  }
                >
                  {NEEDS_YOU_COPY.act.notYet}
                </Button>
              )}
            </>
          )}
          {act?.type === 'order' && (
            <>
              <Button
                variant="primary"
                size="sm"
                isLoading={busy === 'yes'}
                disabled={busy !== null}
                onClick={() =>
                  void run(
                    'yes',
                    () => postJson(API_ROUTES.ORDER_SENT(act.id)),
                    ORDER_SENT_COPY.done
                  )
                }
              >
                {ORDER_SENT_COPY.action}
              </Button>
              {/* Where it goes is in the buyer's note, on the order. */}
              <Link
                href={item.action.href}
                className="inline-flex min-h-11 items-center text-sm text-fg-secondary underline underline-offset-2 hover:text-fg-primary"
              >
                {NEEDS_YOU_COPY.act.seeOrder}
              </Link>
            </>
          )}
          {(!act || act.type === 'seen') && (
            <Button
              href={item.action.href}
              variant={item.group === 'waiting' ? 'primary' : 'outline'}
              size="sm"
              onClick={
                act?.type === 'seen'
                  ? () => {
                      // Looking at it is what settles it: the bell's row is read.
                      void postJson(API_ROUTES.NOTIFICATIONS.READ, { id: act.id }).catch(
                        () => undefined
                      );
                    }
                  : undefined
              }
            >
              {item.action.label}
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}

export default NeedsYouRow;

'use client';

/**
 * ProfileSupportSection — "pay this person" on a public profile.
 *
 * It used to render `profiles.bitcoin_address` / `profiles.lightning_address`,
 * two legacy columns that NO payment path reads. That was wrong twice over: a
 * profile with a working wallet showed nothing payable, and a profile with a
 * stale column advertised an address the platform would never actually invoice
 * against — a visitor could have paid somewhere the owner no longer controls.
 *
 * Now it asks the authority. `/api/tips/receive-info` runs the same resolution
 * a real payment runs, so this card appears exactly when money can actually
 * arrive, and stays silent otherwise rather than guessing from a column.
 */

import { Zap } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/Card';
import TipButton from '@/components/tips/TipButton';
import { ReceiveCode } from '@/components/receive/ReceiveCode';
import { useCanReceive } from './useCanReceive';
import { PAY_COPY } from '@/config/pay';

/** What the owner's own card is called: the link they hand out. */
export const OWNER_PAY_LINK_TITLE = 'Your pay link';

interface ProfileSupportSectionProps {
  username: string;
  displayName: string;
  /** The owner viewing their own profile gets the shareable link too. */
  isOwner?: boolean;
}

export function ProfileSupportSection({
  username,
  displayName,
  isOwner = false,
}: ProfileSupportSectionProps) {
  const canReceive = useCanReceive(username);

  if (!canReceive) {
    return null;
  }

  if (isOwner) {
    // Your own pay link, to copy or show: not a "Pay <you>" button aimed at
    // yourself (owner's phone, 2026-11-15).
    return (
      <Card>
        <CardContent className="flex flex-col gap-4 pt-6">
          <h3 className="flex items-center gap-2 font-semibold text-fg-primary">
            <Zap className="h-4 w-4 text-bitcoinOrange" />
            {OWNER_PAY_LINK_TITLE}
          </h3>
          <ReceiveCode username={username} />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 font-semibold text-fg-primary">
              <Zap className="h-4 w-4 text-bitcoinOrange" />
              {PAY_COPY.title(displayName)}
            </h3>
            <p className="mt-1 text-sm text-fg-secondary">{PAY_COPY.disclaimer}</p>
          </div>
          <TipButton username={username} recipientName={displayName} />
        </div>
      </CardContent>
    </Card>
  );
}

'use client';

import { useState } from 'react';
import { Copy as CopyIcon } from 'lucide-react';
import { toast } from 'sonner';
import type { Wallet } from '@/types/wallet';

/**
 * Two wallet rows that land in the same place, said plainly with one way out.
 *
 * Rows that receive at the same address were shown as separate wallets with
 * different names ("Coinos (NWC send + LN receive)", "Coinos platform
 * (fallback…)"), so an owner saw four wallets where they had two places to be
 * paid (review 2026-12-07, O3). This sits under the one that stays, names the
 * others, and removes them in two taps: the first says exactly what goes.
 */
export function DuplicateNotice({
  others,
  onRemove,
}: {
  others: Wallet[];
  onRemove: (walletId: string) => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const names = others.map(o => `“${o.label}”`).join(', ');

  const remove = async () => {
    setBusy(true);
    try {
      for (const other of others) {
        await onRemove(other.id);
      }
      toast.success(others.length === 1 ? 'Duplicate removed' : 'Duplicates removed');
    } catch {
      toast.error('Could not remove the duplicate. Try again.');
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  return (
    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-status-warning/40 bg-status-warning-subtle px-3 py-2 text-sm text-fg-primary">
      <span className="flex min-w-0 items-start gap-2">
        <CopyIcon className="mt-0.5 h-4 w-4 flex-shrink-0 text-status-warning" aria-hidden="true" />
        <span>
          Also saved as {names}. {others.length === 1 ? 'It lands' : 'They land'} in the same place
          as this one.
        </span>
      </span>
      <button
        type="button"
        disabled={busy}
        onClick={() => (confirming ? void remove() : setConfirming(true))}
        className="min-h-11 rounded-md border border-default px-3 text-sm font-medium text-fg-primary transition-colors hover:border-strong disabled:opacity-50"
      >
        {busy ? 'Removing…' : confirming ? `Remove ${names}` : 'Keep only this one'}
      </button>
    </div>
  );
}

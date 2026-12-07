'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { type Wallet } from '@/types/wallet';
import { PAY_DESTINATION_COPY } from '@/config/pay-destination';
import { COMPONENT_STYLES } from '@/config/design-system';
import { cn } from '@/lib/utils';
import { WalletCard } from './WalletCard';
import {
  linkedWalletOf,
  oneCardPerDestination,
  walletRail,
  type WalletRail,
} from './wallet-display';
import { WalletVisibilityToggle } from '@/components/wallets/WalletVisibilityToggle';
import { isValidEntityType } from '@/config/entity-registry';
import { SHARED_WALLET_PICKER_COPY } from '@/config/cause-ledger';
import { WalletPasteField } from './WalletPasteField';
import { applyWalletSelection } from './applyWalletSelection';
import { API_ROUTES } from '@/config/api-routes';
import Button from '@/components/ui/Button';

interface WalletSelectorFieldProps {
  formData: Record<string, unknown>;
  onFieldChange: (field: string, value: unknown) => void;
  disabled?: boolean;
  /** The saved entity (edit only): its funding visibility is set here too. */
  entity?: { type: string; id: string };
}

type Mode = 'select' | 'paste';

export function WalletSelectorField({
  formData,
  onFieldChange,
  disabled = false,
  entity,
}: WalletSelectorFieldProps) {
  const { profile, user } = useAuth();
  const profileId = profile?.id ?? user?.id;
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('select');
  const [selectedWalletId, setSelectedWalletId] = useState<string | null>(
    (formData._wallet_id as string) || null
  );

  const fetchWallets = useCallback(async () => {
    if (!profileId) {
      setIsLoading(false);
      setMode('paste');
      return;
    }

    try {
      setIsLoading(true);
      setFetchError(null);
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const response = await fetch(`${API_ROUTES.WALLETS.BASE}?profile_id=${profileId}`, {
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (response.ok) {
        const result = await response.json();
        const data = Array.isArray(result.data) ? result.data : [];
        setWallets(data);
        // No saved destination: the paste box, never two protocol fields.
        if (data.length === 0) {
          setMode('paste');
        }
      } else {
        // Not "you have no wallets": switching to the paste box on a failed
        // load invited a duplicate of a wallet the person already has.
        setFetchError('Could not load your wallets.');
      }
    } catch {
      setFetchError('Could not load your wallets.');
    } finally {
      setIsLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    fetchWallets();
  }, [fetchWallets]);

  // Pre-select the user's primary wallet once loaded so an existing address is
  // tied to the entity by default (they can switch or enter another). Without
  // this, a user who has a wallet but never clicks a card creates an entity with
  // no explicit link — and may not realise their address could be attached.
  const didPreselect = useRef(false);
  useEffect(() => {
    if (didPreselect.current || wallets.length === 0) {
      return;
    }
    didPreselect.current = true;

    // Honour an existing selection (edit mode) instead of overriding it.
    if (formData._wallet_id) {
      setSelectedWalletId(formData._wallet_id as string);
      return;
    }

    const primary = wallets.find(w => w.is_primary) ?? wallets[0];
    setSelectedWalletId(primary.id);
    applyWalletSelection(onFieldChange, primary);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once after wallets load
  }, [wallets]);

  // Reuse warning: attaching a wallet that already collects for other pages
  // makes those pages publicly linkable on-chain. Warn at the moment of
  // attachment — including the silent auto-preselect above — so reuse is a
  // choice, not an accident. Best-effort: a failed lookup shows no warning.
  const [reuseInfo, setReuseInfo] = useState<{ count: number; rail: WalletRail } | null>(null);
  useEffect(() => {
    if (!selectedWalletId) {
      setReuseInfo(null);
      return;
    }
    // What reuse means depends on the kind of wallet (see the message below):
    // only a plain on-chain address links pages on the blockchain, and only a
    // key lets each page show where its own money went.
    const picked = wallets.find(w => w.id === selectedWalletId);
    const rail = picked ? walletRail(picked).rail : 'lightning';
    let cancelled = false;
    fetch(`${API_ROUTES.ENTITY_WALLETS}?wallet_id=${selectedWalletId}`)
      .then(res => (res.ok ? res.json() : null))
      .then(result => {
        if (cancelled || !result) {
          return;
        }
        const rows: Array<{ entity_id: string }> = Array.isArray(result.data) ? result.data : [];
        // In edit mode the entity's own existing link must not count as reuse.
        const currentEntityId = formData.id as string | undefined;
        const count = rows.filter(r => r.entity_id !== currentEntityId).length;
        setReuseInfo({ count, rail });
      })
      .catch(() => {
        if (!cancelled) {
          setReuseInfo(null);
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- formData.id is stable per form
  }, [selectedWalletId, wallets]);

  const destinations = oneCardPerDestination(wallets);
  // Funding visibility belongs to the SAVED link, so it shows while the card
  // holding that link is picked; on another card it would describe a link that
  // does not exist until Save.
  const linked = linkedWalletOf(formData);
  const linkedPicked =
    linked &&
    destinations.some(
      d => d.memberIds.includes(linked.walletId) && d.memberIds.includes(selectedWalletId ?? '')
    );

  const handleSelectWallet = (wallet: Wallet) => {
    setSelectedWalletId(wallet.id);
    applyWalletSelection(onFieldChange, wallet);
  };

  const handleWalletSaved = (wallet: Wallet) => {
    setWallets(prev =>
      prev.some(existing => existing.id === wallet.id) ? prev : [...prev, wallet]
    );
    setSelectedWalletId(wallet.id);
    applyWalletSelection(onFieldChange, wallet);
    setMode('select');
  };

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-6 justify-center text-fg-secondary">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span className="text-sm">Loading wallets...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {mode === 'select' && wallets.length > 0 && (
        <>
          {/* The section heading ("Pay into") is the form's; this says where
              the money actually goes, which is the question people have. */}
          <p className="text-sm text-fg-secondary">{PAY_DESTINATION_COPY.straightToWallet}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {destinations.map(({ wallet, memberIds }) => (
              <WalletCard
                key={wallet.id}
                wallet={wallet}
                selected={memberIds.includes(selectedWalletId ?? '')}
                onSelect={() => handleSelectWallet(wallet)}
                disabled={disabled}
              />
            ))}
          </div>
          {entity && linked && linkedPicked && isValidEntityType(entity.type) && (
            <WalletVisibilityToggle
              key={linked.walletId}
              walletId={linked.walletId}
              entityType={entity.type}
              entityId={entity.id}
              initialVisibility={linked.visibility}
            />
          )}
          {/* One wallet for several pages works, and each page lists its own
              payments either way. What differs is whether a supporter can see
              where THIS page's money went: with a key every payment has its own
              address and can be followed; at one shared address it cannot. */}
          {reuseInfo && reuseInfo.count > 0 && (
            <p
              className={cn(
                'text-xs',
                reuseInfo.rail === 'onchain'
                  ? 'rounded-lg border border-status-warning/40 bg-status-warning-subtle px-3 py-2 text-fg-secondary'
                  : 'text-fg-tertiary'
              )}
            >
              {reuseInfo.rail === 'onchain'
                ? SHARED_WALLET_PICKER_COPY.address(reuseInfo.count)
                : reuseInfo.rail === 'xpub'
                  ? SHARED_WALLET_PICKER_COPY.key(reuseInfo.count)
                  : SHARED_WALLET_PICKER_COPY.lightning(reuseInfo.count)}
            </p>
          )}
          <button
            type="button"
            onClick={() => setMode('paste')}
            disabled={disabled}
            className={cn(
              'min-h-11 text-sm font-medium disabled:opacity-50',
              COMPONENT_STYLES.link.text
            )}
          >
            {PAY_DESTINATION_COPY.differentDestination}
          </button>
        </>
      )}

      {mode === 'paste' && (
        <WalletPasteField
          profileId={profileId}
          defaultLabel={wallets.length === 0 ? 'Main' : 'Another destination'}
          hideIntro={wallets.length > 0}
          // Inside an entity form: its own Create is the one filled button,
          // and "Save" beside "Create Product" read as two ways to finish.
          submitLabel="Use this wallet"
          submitVariant="outline"
          cancelLabel={wallets.length > 0 ? PAY_DESTINATION_COPY.back : undefined}
          onCancel={wallets.length > 0 ? () => setMode('select') : undefined}
          onSaved={handleWalletSaved}
        />
      )}

      {fetchError && wallets.length === 0 && (
        <div className="oc-error-surface flex flex-wrap items-center justify-between gap-2 rounded-md p-3">
          <p className="text-sm text-fg-primary">{fetchError}</p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setFetchError(null);
                void fetchWallets();
              }}
            >
              Try again
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setMode('paste')}>
              Paste a new one
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

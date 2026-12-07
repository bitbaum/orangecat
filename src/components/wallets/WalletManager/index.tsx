'use client';

/**
 * WALLET MANAGER (REFACTORED)
 *
 * Manages Bitcoin wallets for profiles and projects.
 * Split into smaller subcomponents for maintainability.
 */

import { useEffect, useState } from 'react';
import { logger } from '@/utils/logger';
import {
  WalletHeader,
  WalletEmptyState,
  WalletCard,
  WalletForm,
  DeleteConfirmDialog,
} from './components';
import type { WalletManagerProps } from './types';
import type { Wallet } from '@/types/wallet';
import { duplicatesOf } from '@/lib/wallets/destinations';
import { DuplicateNotice } from './components/DuplicateNotice';

export function WalletManager({
  wallets,
  entityType,
  entityId,
  onAdd,
  onUpdate,
  onDelete,
  onRefresh,
  maxWallets = 10,
  isOwner = false,
  onFieldFocus,
  unusableConnectionWalletIds,
  receivesInto,
  openFor,
}: WalletManagerProps) {
  const [isAdding, setIsAdding] = useState(!!openFor);
  // The link can be read after first render (the page reads it from the URL).
  useEffect(() => {
    if (openFor) {
      setIsAdding(true);
    }
  }, [openFor]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [walletToDelete, setWalletToDelete] = useState<(typeof wallets)[0] | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Validate required props after hooks
  if (!entityType) {
    logger.error('WalletManager: entityType is required');
    return <div className="oc-error-surface">Error: Entity type not configured properly</div>;
  }

  if (!entityId) {
    logger.error('WalletManager: entityId is required');
    return <div className="oc-error-surface">Error: Entity ID not configured properly</div>;
  }

  // The primary wallet leads, the rest keep the order they came in: a list that
  // put the newest first showed the wallet you chose as your main one last.
  const activeWallets = wallets
    .filter(w => w.is_active)
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary));
  const canAddMore = activeWallets.length < maxWallets;
  // Rows landing in the same place: the first of each group (the list puts the
  // primary first) carries one notice naming the rest.
  const keeperDuplicates = new Map<string, Wallet[]>();
  const seen = new Set<string>();
  const dups = duplicatesOf(activeWallets);
  for (const wallet of activeWallets) {
    const others = dups.get(wallet.id) ?? [];
    if (others.length > 0 && !seen.has(wallet.id)) {
      keeperDuplicates.set(wallet.id, others);
      others.forEach(o => seen.add(o.id));
    }
    seen.add(wallet.id);
  }

  const handleDelete = async () => {
    if (!walletToDelete) {
      return;
    }
    setIsDeleting(true);
    try {
      await onDelete?.(walletToDelete.id);
      setWalletToDelete(null);
    } catch {
      // Error is already handled by parent component
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <WalletHeader
        activeCount={activeWallets.length}
        maxWallets={maxWallets}
        canAddMore={canAddMore}
        isOwner={isOwner}
        isAdding={isAdding}
        hasWallets={activeWallets.length > 0}
        onAddClick={() => setIsAdding(true)}
      />

      {/* Add new wallet form */}
      {isAdding && isOwner && (
        <WalletForm
          purpose={openFor ?? 'receive'}
          onFieldFocus={onFieldFocus}
          onSubmit={async data => {
            await onAdd?.(data);
            setIsAdding(false);
          }}
          onCancel={() => setIsAdding(false)}
        />
      )}

      {/* Wallet list */}
      <div className="space-y-4 sm:space-y-3">
        {activeWallets.map(wallet => (
          <div key={wallet.id}>
            <WalletCard
              wallet={wallet}
              isOwner={isOwner}
              isEditing={editingId === wallet.id}
              onEdit={() => setEditingId(wallet.id)}
              onCancelEdit={() => setEditingId(null)}
              onUpdate={async data => {
                await onUpdate?.(wallet.id, data);
                setEditingId(null);
              }}
              onDelete={() => setWalletToDelete(wallet)}
              onRefresh={async () => {
                if (onRefresh) {
                  await onRefresh(wallet.id);
                }
              }}
              onFieldFocus={onFieldFocus}
              isConnectionUnusable={unusableConnectionWalletIds?.includes(wallet.id)}
              receivesInto={receivesInto}
            />
            {isOwner && keeperDuplicates.has(wallet.id) && onDelete && (
              <DuplicateNotice others={keeperDuplicates.get(wallet.id)!} onRemove={onDelete} />
            )}
          </div>
        ))}
      </div>

      {/* Empty state */}
      {activeWallets.length === 0 && !isAdding && (
        <WalletEmptyState isOwner={isOwner} onAddClick={() => setIsAdding(true)} />
      )}

      {/* Delete Confirmation Dialog */}
      {walletToDelete && (
        <DeleteConfirmDialog
          wallet={walletToDelete}
          isDeleting={isDeleting}
          onConfirm={handleDelete}
          onCancel={() => setWalletToDelete(null)}
        />
      )}
    </div>
  );
}

/**
 * Owner-only bars atop the public entity detail page: the manage/preview
 * banner (with Edit) and the optional per-entity funding-visibility toggle.
 * Extracted from PublicEntityDetailPage.tsx to keep it under 300 lines.
 * Rendered only when the viewer owns the entity.
 */
import type { ReactNode } from 'react';
import { Pencil } from 'lucide-react';
import Button from '@/components/ui/Button';
import { WalletVisibilityToggle } from '@/components/wallets/WalletVisibilityToggle';
import { type WalletVisibility } from '@/config/wallet-visibility';
import type { EntityType } from '@/config/entity-registry';
import {
  currentStatusOf,
  isUnpublishedDraft,
  openingPayload,
  reachOf,
} from '@/domain/entities/reach';
import { DeleteEntityButton } from '@/components/entity/DeleteEntityButton';
import { TakeOfflineButton } from '@/components/entity/TakeOfflineButton';
import { canDeleteInStatus } from '@/config/entity-status';
import { PublishNowButton } from './PublishNowButton';

export function PublicEntityOwnerBar({
  row,
  entityName,
  editHref,
  fundingLink,
  entityType,
  entityId,
  entityTitle,
  ownerActions,
  canDelete = true,
  canPublish = true,
}: {
  entityTitle: string;
  /** Delete is the owner's; a co-manager edits but never deletes. */
  canDelete?: boolean;
  /** Publish and take-offline are the owner's too (events: not a co-manager's). */
  canPublish?: boolean;
  /** Owner-only actions a type adds beside Edit, e.g. a project's investor room. */
  ownerActions?: ReactNode;
  /** The row as stored: what the bar says and offers is read from it. */
  row: Record<string, unknown>;
  /** Human label for the entity type, e.g. meta.name ("Product"). */
  entityName: string;
  editHref: string;
  fundingLink: { walletId: string; visibility: WalletVisibility } | null;
  entityType: EntityType;
  entityId: string;
}) {
  const kind = entityName.toLowerCase();
  const reach = reachOf(entityType, row);
  const entityStatus = currentStatusOf(entityType, row);
  const isDraft = isUnpublishedDraft(entityType, row);
  return (
    <>
      <div className="border-b border-default bg-surface-raised">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6 lg:px-8">
          <span className="text-sm text-fg-secondary">
            {reach === 'everyone' && <>This is your live {kind} as others see it.</>}
            {reach === 'link' && <>Anyone with the link can see this {kind}.</>}
            {(reach === 'owner' || reach === 'members') && (
              <>
                This {kind} is{' '}
                <span className="font-medium text-fg-primary">
                  {isDraft ? 'a draft' : entityStatus.replace(/_/g, ' ')}
                </span>
                . Other people cannot see it.
              </>
            )}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {canPublish && isDraft && (
              <PublishNowButton entityType={entityType} entityId={entityId} />
            )}
            {canPublish && openingPayload(entityType, row) && (
              <PublishNowButton entityType={entityType} entityId={entityId} open />
            )}
            {canPublish && !canDeleteInStatus(entityType, entityStatus) && (
              <TakeOfflineButton
                entityType={entityType}
                entityId={entityId}
                entityStatus={entityStatus}
              />
            )}
            {ownerActions}
            <Button href={editHref} variant="outline" size="sm" className="gap-1.5">
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </Button>
            {canDelete && (
              <DeleteEntityButton
                entityType={entityType}
                entityId={entityId}
                entityTitle={entityTitle}
                entityStatus={entityStatus}
              />
            )}
          </div>
        </div>
      </div>
      {fundingLink && (
        <div className="border-b border-default bg-surface-raised">
          <div className="mx-auto max-w-4xl px-4 py-4 sm:px-6 lg:px-8">
            <WalletVisibilityToggle
              walletId={fundingLink.walletId}
              entityType={entityType}
              entityId={entityId}
              initialVisibility={fundingLink.visibility}
            />
          </div>
        </div>
      )}
    </>
  );
}

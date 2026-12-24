'use client';

/**
 * What a person sees after creating something. It says who can open it now,
 * read from the stored row: a draft offers to publish; something open to
 * others hands over the link to send; something finished but private says so
 * and offers what to do with it. It used to say "It's live" to all of them and
 * share an address only the owner could open.
 *
 * Created: 2026-03-28
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Rocket, FileText } from 'lucide-react';
import { toast } from 'sonner';
import Button from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { SellerWalletBanner } from '@/components/payment/SellerWalletBanner';
import { logger } from '@/utils/logger';
import { ENTITY_REGISTRY, type EntityType } from '@/config/entity-registry';
import { reachWords } from '@/config/reach-words';
import { isOpenToOthers, isUnpublishedDraft, reachOf } from '@/domain/entities/reach';
import { publishEntity } from '@/lib/entities/send-status';
import { useAuth } from '@/hooks/useAuth';
import { useSellerPaymentMethods } from '@/hooks/useSellerPaymentMethods';
import { CreatedNextSteps } from './CreatedNextSteps';

interface EntityCreationSuccessProps {
  /** Entity type identifier (e.g. 'product', 'service') */
  entityType: EntityType;
  /** ID of the newly created entity */
  entityId: string;
  /** Title of the newly created entity */
  entityTitle: string;
  /** Display name of the entity type (e.g. 'Product', 'Service') */
  entityTypeName: string;
  /** Where "Keep as draft" and "Back to dashboard" go (the dashboard list page) */
  dashboardUrl: string;
  /** The created row, as the API returned it. */
  record?: Record<string, unknown>;
}

export function EntityCreationSuccess({
  entityType,
  entityId,
  entityTitle,
  entityTypeName,
  dashboardUrl,
  record,
}: EntityCreationSuccessProps) {
  const router = useRouter();
  // The row as stored. Publishing replaces it with the one the server returned.
  const [row, setRow] = useState<Record<string, unknown>>({ ...record, id: entityId });
  const [isWorking, setIsWorking] = useState(false);

  const isDraft = isUnpublishedDraft(entityType, row);
  const reach = reachOf(entityType, row);
  const words = reachWords(entityTitle, reach);

  // Soft-nudge (C-2): if this entity type receives payments and the owner has no
  // connected wallet, publishing produces a live-but-unpayable entity and they're
  // never told. Prompt them to connect one — without blocking publish. Skips
  // entity types that don't take payments (group/circle/asset/loan/document),
  // and a private thing, which nobody else can pay on.
  const { user } = useAuth();
  const paymentPattern = ENTITY_REGISTRY[entityType].paymentPattern;
  const receivesPayments = !!paymentPattern && paymentPattern !== 'none';
  const { hasWallet, otherWays } = useSellerPaymentMethods(
    receivesPayments ? (user?.id ?? null) : null
  );
  const mentionWallet = receivesPayments && (isDraft || isOpenToOthers(reach));

  const send = async (open: boolean) => {
    setIsWorking(true);
    try {
      const saved = await publishEntity(entityType, entityId, { open, userId: user?.id });
      // Stay here: the screen turns into what the stored row says.
      setRow({ ...saved, id: entityId });
    } catch (error) {
      logger.error(
        'Failed to publish entity',
        { error, entityType, entityId, open },
        'EntityCreationSuccess'
      );
      toast.error(error instanceof Error ? error.message : 'It was not published. Try again.');
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="flex items-center justify-center min-h-[60vh] p-4">
      <Card className="max-w-md w-full">
        <CardContent className="pt-8 pb-6 px-6 text-center space-y-6">
          {/* Success icon */}
          <div className="flex justify-center">
            <div className="h-16 w-16 rounded-full bg-status-positive-subtle flex items-center justify-center">
              <CheckCircle2 className="h-8 w-8 text-status-positive" />
            </div>
          </div>

          {/* Success message */}
          <div className="space-y-2">
            <h2 className="text-xl font-semibold text-fg-primary">
              {isDraft ? `${entityTypeName} created` : words.headline}
            </h2>
            <p className="text-sm text-fg-secondary">
              {isDraft ? (
                <>
                  &ldquo;{entityTitle}&rdquo; is saved as a{' '}
                  <span className="font-medium">draft</span>. It&apos;s not visible to anyone yet.
                </>
              ) : (
                words.detail
              )}
            </p>
          </div>

          {/* Soft-nudge: connect a wallet so the entity is actually payable.
              Self-gates — renders nothing when the owner already has a wallet. */}
          {mentionWallet && (
            <div className="text-left">
              <SellerWalletBanner isOwner hasWallet={hasWallet} otherWays={otherWays} />
            </div>
          )}

          {/* Actions */}
          {isDraft ? (
            <>
              <div className="space-y-3">
                <Button onClick={() => void send(false)} disabled={isWorking} className="w-full">
                  <Rocket className="mr-2 h-4 w-4" />
                  {isWorking ? 'Publishing...' : 'Publish now'}
                </Button>
                <Button
                  onClick={() => router.push(dashboardUrl)}
                  variant="outline"
                  disabled={isWorking}
                  className="w-full"
                >
                  <FileText className="mr-2 h-4 w-4" />
                  Keep as draft
                </Button>
              </div>
              <p className="text-xs text-fg-tertiary">
                You can always publish or unpublish from your dashboard.
              </p>
            </>
          ) : (
            <CreatedNextSteps
              entityType={entityType}
              title={entityTitle}
              row={row}
              dashboardUrl={dashboardUrl}
              isOpening={isWorking}
              onOpenToOthers={() => void send(true)}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

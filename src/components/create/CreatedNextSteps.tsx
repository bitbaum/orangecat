'use client';

import { ExternalLink } from 'lucide-react';
import Button from '@/components/ui/Button';
import { ShareLinkCard } from '@/components/share/ShareLinkCard';
import { ENTITY_REGISTRY, type EntityType } from '@/config/entity-registry';
import { ROUTES } from '@/config/routes';
import { openingPayload, ownerPathFor, sharePathFor } from '@/domain/entities/reach';

interface CreatedNextStepsProps {
  entityType: EntityType;
  title: string;
  /** The row as it is stored now. */
  row: Record<string, unknown>;
  dashboardUrl: string;
  isOpening: boolean;
  onOpenToOthers: () => void;
}

/**
 * What to do with something that is saved and not a draft. If others can open
 * it, that is sending the link. If not, it is using it, with the way to let
 * others in right below.
 */
export function CreatedNextSteps({
  entityType,
  title,
  row,
  dashboardUrl,
  isOpening,
  onOpenToOthers,
}: CreatedNextStepsProps) {
  const sharePath = sharePathFor(entityType, row);
  const back = (
    <Button href={dashboardUrl} variant="ghost" className="w-full">
      Back to dashboard
    </Button>
  );

  if (sharePath) {
    return (
      <div className="space-y-3">
        <ShareLinkCard path={sharePath} title={title} />
        <Button href={sharePath} variant="outline" className="w-full">
          <ExternalLink className="mr-2 h-4 w-4" />
          View it
        </Button>
        {back}
      </div>
    );
  }

  const letOthersIn = (label: string, variant: 'primary' | 'ghost') =>
    openingPayload(entityType, row) && (
      <Button onClick={onOpenToOthers} disabled={isOpening} variant={variant} className="w-full">
        {isOpening ? 'One moment...' : label}
      </Button>
    );

  if (entityType === 'ai_assistant') {
    return (
      <div className="space-y-3">
        <Button href={ROUTES.AI_ASSISTANTS.TALK_WITH(String(row.id))} className="w-full">
          Talk to {title}
        </Button>
        <Button href={ROUTES.DASHBOARD.TASKS} variant="outline" className="w-full">
          Hand it a to-do
        </Button>
        {letOthersIn('Let other people talk to it', 'ghost')}
      </div>
    );
  }

  const isWishlist = entityType === 'wishlist';
  return (
    <div className="space-y-3">
      {isWishlist && letOthersIn('Let anyone with the link see it', 'primary')}
      <Button
        href={ownerPathFor(entityType, row)}
        variant={isWishlist ? 'outline' : 'primary'}
        className="w-full"
      >
        View {ENTITY_REGISTRY[entityType].name.toLowerCase()}
      </Button>
      {!isWishlist && letOthersIn('Let other people see it', 'ghost')}
      {back}
    </div>
  );
}

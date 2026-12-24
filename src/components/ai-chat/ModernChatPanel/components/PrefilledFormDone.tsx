'use client';

import { useRouter } from 'next/navigation';
import { ArrowRight, Check } from 'lucide-react';
import { SellerWalletBanner } from '@/components/payment/SellerWalletBanner';
import { ShareLinkCard } from '@/components/share/ShareLinkCard';
import { ENTITY_REGISTRY, type EntityType } from '@/config/entity-registry';
import { reachWords } from '@/config/reach-words';
import { ROUTES } from '@/config/routes';
import { isUnpublishedDraft, ownerPathFor, reachOf, sharePathFor } from '@/domain/entities/reach';

const PRIMARY =
  'inline-flex min-h-11 items-center gap-1.5 rounded-md bg-fg-primary px-4 py-2 text-sm font-medium text-fg-inverted transition-colors hover:bg-fg-primary/90';

interface PrefilledFormDoneProps {
  entityType: EntityType;
  title: string;
  /** The row as the server stored it: what this card says comes from here. */
  row: Record<string, unknown>;
  /** Set when the person asked to publish and it did not happen. */
  problem: string | null;
  /** The seller's ways to be paid. Null for a type that takes no payments. */
  payments: { hasWallet: boolean; payable: boolean } | null;
}

/** The Cat's draft card after saving: who can open the thing, and the next step. */
export function PrefilledFormDone({
  entityType,
  title,
  row,
  problem,
  payments,
}: PrefilledFormDoneProps) {
  const router = useRouter();
  const meta = ENTITY_REGISTRY[entityType];
  const sharePath = sharePathFor(entityType, row);
  const reach = reachOf(entityType, row);
  const words = reachWords(title, reach);

  const headline = isUnpublishedDraft(entityType, row)
    ? `Draft saved: ${title}`
    : reach === 'everyone'
      ? `${meta.name} published: ${title}`
      : `${words.headline} ${words.detail}`;

  const isBot = entityType === 'ai_assistant';
  const ownHref = isBot
    ? ROUTES.AI_ASSISTANTS.TALK_WITH(String(row.id))
    : ownerPathFor(entityType, row);

  return (
    <div className="mt-3 rounded-md border border-subtle bg-surface-raised/30 p-4">
      <div className="flex items-center gap-2">
        <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-status-positive">
          <Check className="h-3 w-3 text-fg-inverted" />
        </span>
        <span className="text-sm font-semibold text-fg-primary">{headline}</span>
      </div>
      {problem && (
        <p role="alert" className="mt-2 text-xs text-status-negative">
          {problem}
        </p>
      )}
      {/* Payable state: reassure when ready, nudge to connect a wallet when not.
          SellerWalletBanner self-gates (renders nothing once a wallet exists). */}
      {sharePath && payments?.payable && (
        <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-status-positive">
          <Check className="h-3 w-3" /> People can pay you on it
        </p>
      )}
      {sharePath && payments && !payments.payable && (
        <div className="mt-3">
          <SellerWalletBanner isOwner hasWallet={payments.hasWallet} />
        </div>
      )}
      {/* Live means: send it. The link, the code and Share sit right here. */}
      {sharePath && (
        <div className="mt-3 max-w-sm">
          <ShareLinkCard path={sharePath} title={title} />
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {sharePath ? (
          <a href={sharePath} target="_blank" rel="noopener noreferrer" className={PRIMARY}>
            View public page
            <ArrowRight className="h-4 w-4" />
          </a>
        ) : (
          <button type="button" onClick={() => router.push(ownHref)} className={PRIMARY}>
            {isBot ? `Talk to ${title}` : 'Open it'}
            <ArrowRight className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={() => router.push(meta.basePath)}
          className="inline-flex min-h-11 items-center text-sm font-medium text-fg-secondary hover:text-fg-primary"
        >
          Open your {meta.namePlural.toLowerCase()}
        </button>
      </div>
    </div>
  );
}

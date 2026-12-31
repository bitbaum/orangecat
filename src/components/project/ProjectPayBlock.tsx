'use client';

/**
 * The way to pay on a project's page.
 *
 * Everything in it is about one account: the one the server records a payment
 * for (`payeeUserId`, resolved in domain/payments/listingPay.ts). Never the
 * project row's `user_id`: for a page set up for somebody else that is the
 * person who set it up, also after the owner has taken over.
 *
 * With nobody to pay there is no block at all. A page its owner has not taken
 * over says in its band that it cannot receive funds, and a pay form beside
 * that sentence would be a form for somebody else.
 */

import { PublicEntityPaymentSection } from '@/components/payment';
import { TogetherSection } from '@/components/together/TogetherSection';
import { STATUS } from '@/config/database-constants';
import { ROUTES } from '@/config/routes';
import type { TogetherView } from '@/config/together';
import type { SellerReceiveInfo } from '@/domain/payments';
import type { PublicPaymentMethod } from '@/domain/payments/paymentMethodsService';

interface ProjectPayBlockProps {
  project: {
    id: string;
    title: string;
    status: string;
    goal_amount: number | null;
    currency: string;
  };
  payeeUserId: string | null;
  recipientName: string | null;
  sellerReceive: SellerReceiveInfo | null;
  otherMethods: PublicPaymentMethod[];
  together: TogetherView | null;
  isOwner: boolean;
  onShare: () => void;
}

export function ProjectPayBlock({
  project,
  payeeUserId,
  recipientName,
  sellerReceive,
  otherMethods,
  together,
  isOwner,
  onShare,
}: ProjectPayBlockProps) {
  if (!payeeUserId) {
    return null;
  }
  const payable = !!sellerReceive || otherMethods.length > 0;
  return (
    <div id="pay" className="order-3 scroll-mt-24">
      <TogetherSection
        view={together}
        project={{
          id: project.id,
          goal: project.goal_amount,
          currency: project.currency,
          payee: recipientName ?? 'the person collecting',
          payeeId: payeeUserId,
        }}
        isOwner={isOwner}
        canStart={payable && project.status === STATUS.PROJECTS.ACTIVE}
        onShare={onShare}
      >
        <PublicEntityPaymentSection
          entityType="project"
          entityId={project.id}
          entityTitle={project.title}
          recipientName={recipientName}
          sellerProfileId={payeeUserId}
          sellerUserId={payeeUserId}
          sellerReceive={sellerReceive}
          otherMethods={otherMethods}
          signInRedirect={ROUTES.PROJECTS.VIEW(project.id)}
          openingAmount={
            together?.mine?.state === 'unpaid'
              ? { value: together.mine.amount, currency: together.currency }
              : undefined
          }
        />
      </TogetherSection>
    </div>
  );
}

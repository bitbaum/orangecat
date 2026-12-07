import type { ReactNode } from 'react';
import { Card, CardContent } from '@/components/ui/Card';

/**
 * What sits where a pay form would, when the payee has no wallet a payment can
 * reach (resolved server-side, the way the payment itself resolves it). One
 * card for every entity page and the group page, so "can't be paid yet" looks
 * the same wherever it is true. `children` carries the owner's next step.
 */
export function NoWalletYetNotice({
  // Neutral when the owner has no name of their own to print (a minted
  // `user_<hex>` is not one — see chosenName in utils/byline).
  payee = 'The owner',
  children,
}: {
  payee?: string;
  children?: ReactNode;
}) {
  return (
    <Card>
      <CardContent className="pt-6">
        <p className="mb-0 text-sm text-fg-secondary text-center">
          {payee} hasn&apos;t connected a wallet yet.
        </p>
        {children}
      </CardContent>
    </Card>
  );
}

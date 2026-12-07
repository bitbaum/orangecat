import { ArrowDownLeft } from 'lucide-react';

/**
 * Says on the wallet itself which payments to you land in it.
 *
 * The wallets page listed every wallet and never said which one receives: an
 * owner with four of them could not tell where money sent to their Lightning
 * address went, or where an on-chain payment would arrive. The answer comes
 * from the server (receive-status), which runs the same choice the payment
 * runs, so this line cannot disagree with where the money actually goes.
 */
export function PaymentsLandHere({
  lightningAddress,
  onchain,
  isKey,
}: {
  /** The owner's own Lightning address, when it pays into this wallet. */
  lightningAddress?: string | null;
  /** On-chain payments to the owner arrive in this wallet. */
  onchain?: boolean;
  /** The wallet is an extended key, so each payer gets a fresh address. */
  isKey?: boolean;
}) {
  const lines = [
    lightningAddress ? `Payments to ${lightningAddress} land here.` : null,
    onchain
      ? isKey
        ? 'On-chain payments to you land here, each at a fresh address from this key.'
        : 'On-chain payments to you land at this address.'
      : null,
  ].filter((line): line is string => line !== null);

  if (lines.length === 0) {
    return null;
  }

  return (
    <div className="mb-4 flex items-start gap-2 rounded-lg bg-surface-raised p-3 text-sm text-fg-primary">
      <ArrowDownLeft
        className="mt-0.5 h-4 w-4 flex-shrink-0 text-status-positive"
        aria-hidden="true"
      />
      <div className="space-y-1">
        {lines.map(line => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </div>
  );
}

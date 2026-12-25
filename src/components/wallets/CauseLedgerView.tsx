import { ArrowDownLeft, ExternalLink, Info } from 'lucide-react';
import Link from '@/components/ui/Link';
import { FormattedDate } from '@/components/ui/FormattedDate';
import { displayBTC } from '@/services/currency/formatting';
import { ROUTES } from '@/config/routes';
import { sharedWalletSentence } from '@/config/cause-ledger';
import type { CauseLedger, CauseLedgerEntry } from '@/services/wallets/causeLedger';

/**
 * One cause's money, in the order a supporter asks about it: how much came in,
 * how much is still there, how much was spent and on what, and what cannot be
 * shown — said plainly, never left out. Every line a reader could doubt links
 * to the blockchain, so they need not take OrangeCat's word for it either.
 */
export default function CauseLedgerView({
  ledger,
  entityTitle,
}: {
  ledger: CauseLedger;
  entityTitle: string;
}) {
  const shared = sharedWalletSentence(ledger.sharing, entityTitle);
  const { totals } = ledger;

  return (
    <div className="space-y-6">
      {shared && (
        <p className="flex items-start gap-2 rounded-lg bg-surface-raised p-3 text-sm text-fg-primary">
          <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-fg-secondary" aria-hidden="true" />
          <span>{shared}</span>
        </p>
      )}

      <dl className="grid grid-cols-2 gap-3">
        <Total label="Received" value={totals.receivedBtc} strong />
        <Total label="Still held" value={totals.heldBtc} />
        <Total label="Spent" value={totals.spentBtc} />
        {totals.untracedBtc > 0 && <Total label="Can’t be traced" value={totals.untracedBtc} />}
      </dl>

      {ledger.couldNotRead && (
        <p className="text-sm text-fg-secondary">
          Some payments could not be checked on the blockchain just now, so their state is missing
          rather than empty. Try again shortly.
        </p>
      )}

      {ledger.entries.length === 0 ? (
        <p className="text-sm text-fg-secondary">No payments for {entityTitle} yet.</p>
      ) : (
        <ul className="space-y-3">
          {ledger.entries.map((entry, i) => (
            <Entry key={i} entry={entry} />
          ))}
        </ul>
      )}

      {ledger.anyTraceable && (
        <p className="text-xs text-fg-tertiary">
          Each on-chain payment listed as held or spent arrived at an address of its own, so the
          blockchain shows whether those coins are still there and, if not, the transaction that
          moved them.
        </p>
      )}

      {ledger.walletLedgerPublic && !shared && (
        <Link
          href={ROUTES.WALLETS.VIEW(ledger.walletId)}
          className="inline-flex min-h-11 items-center text-sm font-medium text-fg-secondary underline underline-offset-2 hover:text-fg-primary"
        >
          See the whole wallet’s ledger
        </Link>
      )}
    </div>
  );
}

function Total({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className="rounded-xl border border-border-default bg-surface-raised p-4">
      <dt className="text-xs uppercase tracking-caps text-fg-secondary">{label}</dt>
      <dd
        className={`mt-1 font-semibold tabular-nums ${strong ? 'text-xl text-bitcoin-text' : 'text-lg text-fg-primary'}`}
      >
        {displayBTC(value)}
      </dd>
    </div>
  );
}

function VerifyLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-1 inline-flex min-h-11 items-center gap-1 text-xs text-fg-secondary transition-colors hover:text-fg-primary"
    >
      {children}
      <ExternalLink className="h-3 w-3" aria-hidden="true" />
    </a>
  );
}

const RAIL_WORD: Record<CauseLedgerEntry['rail'], string> = {
  onchain: 'Bitcoin',
  lightning: 'Lightning',
  direct: 'Another app',
};

function Entry({ entry }: { entry: CauseLedgerEntry }) {
  const { coin } = entry;
  return (
    <li className="rounded-xl border border-border-default bg-surface-raised p-4">
      <div className="flex items-start justify-between gap-3">
        <span className="flex items-center gap-2">
          <ArrowDownLeft
            className="h-4 w-4 flex-shrink-0 text-status-positive"
            aria-hidden="true"
          />
          <span className="font-semibold tabular-nums text-bitcoin-text">
            +{displayBTC(entry.amountBtc)}
          </span>
        </span>
        <span className="text-right text-xs text-fg-tertiary">
          {entry.paidAt && <FormattedDate value={entry.paidAt} mode="datetime" />}
          <span className="block">{RAIL_WORD[entry.rail]}</span>
        </span>
      </div>

      {coin.kind === 'held' && (
        <p className="mt-2 text-sm text-fg-primary">Still held, at the address it arrived at.</p>
      )}
      {coin.kind === 'spent' && (
        <div className="mt-2 text-sm">
          <p className="text-fg-primary">
            Spent
            {coin.spentAt ? (
              <>
                {' '}
                on <FormattedDate value={new Date(coin.spentAt * 1000).toISOString()} mode="date" />
              </>
            ) : (
              ' (not yet confirmed)'
            )}
            {coin.note ? `: ${coin.note}` : '.'}
          </p>
          {!coin.note && (
            <p className="text-xs text-fg-tertiary">
              The owner has not said what this paid for yet.
            </p>
          )}
          <VerifyLink href={coin.explorerUrl}>See the spending transaction</VerifyLink>
        </div>
      )}
      {coin.kind === 'untraceable' && (
        <p className="mt-2 text-sm text-fg-secondary">
          {coin.reason === 'direct'
            ? 'Paid in another app, such as Twint or a bank, and confirmed by the owner. Where it went can’t be shown.'
            : coin.reason === 'lightning'
              ? 'Arrived in the owner’s Lightning wallet. Lightning spending is not on the blockchain, so where it went can’t be shown.'
              : 'Arrived at an address other payments share, so which of those coins were spent can’t be told apart.'}
        </p>
      )}
      {coin.kind === 'unknown' && (
        <p className="mt-2 text-sm text-fg-secondary">Could not check the blockchain just now.</p>
      )}

      {entry.addressUrl && coin.kind !== 'spent' && (
        <VerifyLink href={entry.addressUrl}>See it on the blockchain</VerifyLink>
      )}
    </li>
  );
}

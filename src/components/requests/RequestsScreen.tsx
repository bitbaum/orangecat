'use client';

/**
 * RequestsScreen — asking a specific person for money, and seeing what's open.
 *
 * The third face of the money surface. Unlike a pay link (which anyone can use)
 * a request is addressed: the other person is notified and can pay in one tap
 * or decline. Nothing is charged — the copy says so, because an "ask" that
 * looked like a charge would be the fastest way to lose someone's trust.
 *
 * Every row names the other person. An earlier version listed bare amounts and
 * statuses, which is unreadable: "0.0005 BTC · Pending" gives you nothing to
 * decide with. And an incoming request now carries the Pay button itself, so
 * the answer to "someone asked me for money" doesn't depend on still having
 * their notification.
 */

import { useCallback, useEffect, useState } from 'react';
import { Inbox, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { MoneyLoading, MoneyPage, MoneyPrompt } from '@/components/money/MoneyPage';
import { MoneyActionBar } from '@/components/money/MoneyActionBar';
import { isAmountInRange } from '@/components/money/amount-draft';
import { MoneyReceipt } from '@/components/money/MoneyReceipt';
import { AmountField } from '@/components/money/AmountField';
import { PeoplePicker } from '@/components/money/PeoplePicker';
import { OptionalNoteField } from '@/components/money/OptionalNoteField';
import { ClaimsToConfirm } from '@/components/requests/ClaimsToConfirm';
import { RequestList } from '@/components/requests/RequestList';
import { PayerStatus, isRequestablePayer } from '@/components/requests/PayerStatus';
import { useRecipientCheck } from '@/components/send/useRecipientCheck';
import { requestAmountLabel } from '@/components/requests/request-amount';
import { useRequireAuth } from '@/hooks/useAuth';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';
import { usePeopleFinder } from '@/hooks/usePeopleFinder';
import { useSellerPaymentMethods } from '@/hooks/useSellerPaymentMethods';
import {
  answerClaim,
  createRequest,
  closeRequest,
  fetchPaymentRequests,
  type PaymentRequestRow,
} from '@/services/payment-requests/request-client';
import { REQUEST_COPY, REQUEST_NOTE_MAX_LENGTH } from '@/config/payment-requests';
import { PAY_MAX_BTC, PAY_MIN_BTC } from '@/config/pay';
import { ROUTES } from '@/config/routes';
import { haptic } from '@/lib/haptics';

interface SentRequest {
  name: string;
  /** Worded as it was asked: "CHF 20.00" for an ask in francs. */
  amountLabel: string;
  note: string | null;
}

export function RequestsScreen() {
  const { user, isLoading: authLoading } = useRequireAuth();
  const { formatAmountBtc } = useDisplayCurrency();
  // The same check a payment to them runs (the server refuses too).
  const receive = useSellerPaymentMethods(user?.id ?? null);

  const [loading, setLoading] = useState(true);
  const [incoming, setIncoming] = useState<PaymentRequestRow[]>([]);
  const [outgoing, setOutgoing] = useState<PaymentRequestRow[]>([]);

  const [payer, setPayer] = useState('');
  // True once a suggestion was tapped: the list steps aside until they type again.
  const [picked, setPicked] = useState(false);
  const payerCheck = useRecipientCheck(payer);
  // Your people before you type; everyone with a handle from the first letter.
  // Asked only once signed in: a visitor is on the way to sign-in, not a 401.
  const { people } = usePeopleFinder(payer, !!user?.id && !picked && !payer.includes('@'));
  // While the list has rows, "nobody goes by @me" is a verdict on a half-typed
  // name; the rows ARE the answer. A found person still reads back.
  const listAnswers =
    !picked &&
    people.length > 0 &&
    (payerCheck.state === 'checking' || payerCheck.state === 'not_found');
  // Empty until typed. An ask for a number the person did not choose is not an ask.
  const [amount, setAmount] = useState(0);
  // What was typed, when it was typed in a currency: the request keeps it.
  const [entry, setEntry] = useState<{ amount: number; currency: string } | null>(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<SentRequest | null>(null);

  const load = useCallback(() => {
    fetchPaymentRequests()
      .then(({ incoming: i, outgoing: o }) => {
        setIncoming(i);
        setOutgoing(o);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (user?.id) {
      load();
    }
  }, [user?.id, load]);

  const handleSubmit = useCallback(async () => {
    setSubmitting(true);
    setError(null);
    try {
      const request = await createRequest(payer, amount, note || undefined, entry);
      setSent({
        name: request.counterparty_name ?? `@${payer.replace(/^@/, '')}`,
        amountLabel: requestAmountLabel(request, formatAmountBtc),
        note: note || null,
      });
      setPayer('');
      setPicked(false);
      setNote('');
      load();
    } catch (e) {
      haptic('error');
      setError(e instanceof Error ? e.message : 'Could not create that request.');
    } finally {
      setSubmitting(false);
    }
  }, [payer, amount, entry, note, load, formatAmountBtc]);

  const handleClose = useCallback(
    async (id: string, status: 'cancelled' | 'declined') => {
      // Optimistic: the row reflects the decision immediately, because the user
      // just made it and a spinner on their own choice reads as hesitation.
      const revert = { incoming, outgoing };
      const settle = (rows: PaymentRequestRow[]) =>
        rows.map(r => (r.id === id ? { ...r, status } : r));
      setIncoming(settle(incoming));
      setOutgoing(settle(outgoing));

      try {
        await closeRequest(id, status);
        toast.success(status === 'declined' ? REQUEST_COPY.declined : REQUEST_COPY.cancelled);
      } catch (e) {
        setIncoming(revert.incoming);
        setOutgoing(revert.outgoing);
        haptic('error');
        toast.error(e instanceof Error ? e.message : 'Could not update that request.');
      }
    },
    [incoming, outgoing]
  );

  const handleAnswer = useCallback(
    async (id: string, arrived: boolean) => {
      try {
        await answerClaim(id, arrived);
        toast.success(arrived ? REQUEST_COPY.arrivedDone : REQUEST_COPY.notArrivedDone);
      } catch (e) {
        haptic('error');
        toast.error(e instanceof Error ? e.message : 'Could not update that request.');
      }
      load();
    },
    [load]
  );

  if (authLoading || loading || receive.loading) {
    return (
      <MoneyPage title={REQUEST_COPY.title} subtitle={REQUEST_COPY.subtitle}>
        <MoneyLoading />
      </MoneyPage>
    );
  }

  if (sent) {
    return (
      <MoneyPage title={REQUEST_COPY.title} subtitle={REQUEST_COPY.subtitle}>
        <MoneyReceipt
          title={REQUEST_COPY.sent}
          amountLabel={sent.amountLabel}
          counterparty={sent.name}
          counterpartyLabel="From"
          note={sent.note}
          fallbackBody={REQUEST_COPY.sentBody(sent.name)}
        >
          <Button variant="outline" onClick={() => setSent(null)}>
            {REQUEST_COPY.submit}
          </Button>
        </MoneyReceipt>
      </MoneyPage>
    );
  }

  return (
    <MoneyPage title={REQUEST_COPY.title} subtitle={REQUEST_COPY.subtitle}>
      {/* Somebody who says they paid waits for a yes: before the form, so the
          link in "did this arrive?" lands on the answer, not above a form to
          scroll past. Renders nothing when nobody waits. */}
      <ClaimsToConfirm onConfirmed={load} />
      {!receive.hasWallet && receive.otherWays === 0 ? (
        <MoneyPrompt heading={REQUEST_COPY.noWalletTitle} body={REQUEST_COPY.noWalletBody}>
          <Button variant="primary" className="w-full" href={ROUTES.RECEIVE}>
            {REQUEST_COPY.noWalletCta}
          </Button>
        </MoneyPrompt>
      ) : (
        <div className="space-y-4">
          <Input
            label={REQUEST_COPY.payerLabel}
            value={payer}
            onChange={e => {
              setPayer(e.target.value);
              setPicked(false);
            }}
            placeholder={REQUEST_COPY.payerPlaceholder}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="min-h-11"
          />

          {!picked && (
            <PeoplePicker
              people={people}
              onPick={handle => {
                setPayer(handle);
                setPicked(true);
              }}
            />
          )}

          {!listAnswers && <PayerStatus check={payerCheck} handle={payer} />}

          {isRequestablePayer(payerCheck) && (
            <>
              <AmountField
                value={amount}
                onChange={setAmount}
                onEntry={setEntry}
                minBtc={PAY_MIN_BTC}
                maxBtc={PAY_MAX_BTC}
              />
              <OptionalNoteField
                value={note}
                onChange={setNote}
                maxLength={REQUEST_NOTE_MAX_LENGTH}
                label={REQUEST_COPY.noteLabel}
                addLabel={REQUEST_COPY.noteAdd}
                placeholder={REQUEST_COPY.notePlaceholder}
              />
            </>
          )}

          {error && <p className="text-sm text-status-negative">{error}</p>}
          <p className="text-center text-xs text-fg-tertiary">
            {REQUEST_COPY.disclaimer} {REQUEST_COPY.shares}
          </p>

          {/* Where Send's button is: kept reachable above the tab bar on a phone. */}
          <MoneyActionBar>
            <Button
              variant="primary"
              className="w-full"
              onClick={handleSubmit}
              disabled={
                submitting ||
                !isRequestablePayer(payerCheck) ||
                !isAmountInRange(amount, PAY_MIN_BTC, PAY_MAX_BTC)
              }
              isLoading={submitting}
            >
              {submitting ? REQUEST_COPY.submitting : REQUEST_COPY.submit}
            </Button>
          </MoneyActionBar>
        </div>
      )}

      <RequestList
        title={REQUEST_COPY.incomingTitle}
        emptyText={REQUEST_COPY.incomingEmpty}
        emptyIcon={Inbox}
        rows={incoming}
        direction="incoming"
        onClose={id => handleClose(id, 'declined')}
      />
      <RequestList
        title={REQUEST_COPY.outgoingTitle}
        emptyText={REQUEST_COPY.outgoingEmpty}
        emptyIcon={Send}
        rows={outgoing}
        direction="outgoing"
        onClose={id => handleClose(id, 'cancelled')}
        onAnswer={handleAnswer}
      />
    </MoneyPage>
  );
}

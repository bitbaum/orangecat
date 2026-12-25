/**
 * `orangecat.ch/pay/<username>` — the link you send someone so they can pay you.
 *
 * Public and account-free by design: the payer needs a way to pay, not an
 * OrangeCat login. It is alias-backed rather than invoice-backed, so the page
 * mints a fresh invoice when the payer arrives — which is the only way a link
 * survives sitting in a chat thread overnight.
 *
 * The page renders even when the recipient currently cannot receive; it says so
 * plainly instead of 404-ing, because a payment link that dies silently is worse
 * than one that explains itself.
 */

import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { cache, Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import { getAdminClient } from '@/lib/supabase/admin';
import { APP_NAME, SITE_URL } from '@/config/brand';
import { PayeeIdentity } from '@/components/money/PayeeIdentity';
import { PAY_COPY, renamedPayHref } from '@/config/pay';
import { ROUTES } from '@/config/routes';
import { pageMetadata } from '@/lib/seo/metadata';
import { resolveLnurlRecipient } from '@/domain/lightning-address/lnurl-service';
import { getOpenAskBtcNow, getRequestStatusFor } from '@/domain/payments/paymentRequestService';
import { waysToAnswer } from '@/domain/payments/requestAnswers';
import { createServerClient } from '@/lib/supabase/server';
import { parsePayPrefill } from '@/config/pay';
import { getTipReceiveInfo } from '@/domain/tips/tip-service';
import { PayPageClient } from './PayPageClient';

interface PageProps {
  params: Promise<{ username: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

// Same handle lookup as the Lightning address, including names an account
// used to have. cache() dedupes it across metadata and the page.
const getRecipient = cache((username: string) => resolveLnurlRecipient(username));

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { username } = await params;
  const recipient = await getRecipient(username);
  if (!recipient) {
    // generateMetadata resolves before the page's streaming boundary, so
    // notFound() here sends a real 404 — the same call inside the streamed page
    // body gets forced to a 200 "soft 404" by the root loading.tsx. A payment
    // link to a mistyped name should fail honestly.
    notFound();
  }
  const title = PAY_COPY.title(recipient.displayName);
  return {
    ...pageMetadata({
      title,
      shareTitle: `${title} — ${APP_NAME}`,
      description: PAY_COPY.subtitle,
      path: ROUTES.PAY(recipient.username),
      // The person's own card: a pay link in a chat shows who is being paid.
      image: `${SITE_URL}/api/og/profile/${encodeURIComponent(recipient.username)}`,
    }),
    // A personal payment page is for the person holding the link, not for search.
    robots: { index: false, follow: false },
  };
}

export default async function PayPage({ params, searchParams }: PageProps) {
  const { username } = await params;
  const recipient = await getRecipient(username);
  if (!recipient) {
    notFound();
  }
  const search = await searchParams;
  const href = renamedPayHref(username, recipient.username, search);
  if (href) {
    permanentRedirect(href);
  }
  // A link that came from a request opens on its answer: a request that has
  // its payment says so instead of offering to pay it a second time.
  const { requestId } = parsePayPrefill({
    get: name => (typeof search[name] === 'string' ? (search[name] as string) : null),
  });
  const [requestStatus, requestAmountBtc] = requestId
    ? await Promise.all([
        getRequestStatusFor(recipient.userId, requestId),
        // An ask made in a currency is worth today's Bitcoin, not the Bitcoin
        // frozen into a link that may be days old.
        getOpenAskBtcNow(recipient.userId, requestId),
      ])
    : [null, null];

  // Resolve "can this person receive?" here rather than from the browser. It is
  // the one thing standing between arriving and being able to type an amount,
  // and asking for it client-side meant a pay link opened on a spinner — on the
  // one surface whose entire job is to be handed to someone else.
  // Who is looking matters only for a request: the person it was sent to sees
  // the details behind "on request" and can say they paid.
  const viewerId = requestId
    ? ((await (await createServerClient()).auth.getUser()).data.user?.id ?? null)
    : null;
  const [receiveInfo, answer] = await Promise.all([
    getTipReceiveInfo(getAdminClient(), recipient.username),
    waysToAnswer(recipient.userId, requestId, viewerId),
  ]);

  return (
    <div className="mx-auto w-full max-w-md px-4 py-10">
      <header className="mb-8 text-center">
        <p className="mb-0 text-sm text-fg-tertiary">Pay</p>
        <PayeeIdentity
          asHeading
          name={recipient.displayName}
          username={recipient.username}
          avatarUrl={recipient.avatarUrl}
          profileHref={ROUTES.PROFILES.VIEW(recipient.username)}
          className="mt-2"
        />
        <p className="mb-0 mt-2 text-sm text-fg-secondary">{PAY_COPY.subtitle}</p>
      </header>

      <Suspense
        fallback={
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-fg-tertiary" />
          </div>
        }
      >
        <PayPageClient
          username={recipient.username}
          recipientName={recipient.displayName}
          recipientId={recipient.userId}
          canReceive={!!receiveInfo?.canReceive}
          requestPaid={requestStatus === 'paid'}
          requestAmountBtc={requestAmountBtc}
          methods={answer.methods}
          payerRequest={answer.request}
        />
      </Suspense>
    </div>
  );
}

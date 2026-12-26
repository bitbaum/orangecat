'use client';

import { useCallback, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { API_ROUTES } from '@/config/api-routes';
import type { GiftLists, GiftStep, GiftView } from '@/config/gifts';
import { useStep } from '@/hooks/useStep';
import { GiftCard } from './GiftCard';
import { OfferGift } from './OfferGift';

/** What came to you and what you give first, because somebody may be waiting there. */
export function GiftsScreen({ lists }: { lists: GiftLists }) {
  const router = useRouter();
  const refresh = useCallback(() => router.refresh(), [router]);
  const { send, busy } = useStep(refresh);
  const card = (gift: GiftView) => (
    <GiftCard
      key={gift.id}
      gift={gift}
      busy={busy}
      onStep={(step: GiftStep) => send(API_ROUTES.GIFTS.BY_ID(gift.id), step)}
    />
  );
  return (
    <div className="space-y-8">
      <OfferGift onOffered={refresh} />
      {lists.toMe.length > 0 && <List title="Given to you">{lists.toMe.map(card)}</List>}
      {lists.mine.length > 0 && <List title="What you give">{lists.mine.map(card)}</List>}
      <List title="What others give">
        {lists.open.length > 0 ? (
          lists.open.map(card)
        ) : (
          <p className="text-sm text-fg-secondary">Nothing right now.</p>
        )}
      </List>
    </div>
  );
}

const List = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-3">
    <h2 className="mb-0 text-lg font-semibold text-fg-primary">{title}</h2>
    {children}
  </section>
);

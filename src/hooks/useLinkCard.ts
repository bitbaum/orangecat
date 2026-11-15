'use client';

import { useEffect, useState } from 'react';
import type { LinkCardData } from '@/lib/unfurl/link-card';

/**
 * One read per link per page visit, shared by every caller: the post and its
 * share sheet ask once. A plain module cache rather than the query client, so
 * a post renders the same wherever it is mounted (a test, an embed) without a
 * provider above it.
 */
const cache = new Map<string, Promise<LinkCardData | null>>();
const settled = new Map<string, LinkCardData | null>();

function readLinkCard(url: string): Promise<LinkCardData | null> {
  let pending = cache.get(url);
  if (!pending) {
    pending = fetch(`/api/unfurl?url=${encodeURIComponent(url)}`)
      .then(async res => {
        if (!res.ok) {
          return null;
        }
        const body = (await res.json()) as { success?: boolean; data?: LinkCardData };
        return body.success && body.data ? body.data : null;
      })
      .catch(() => null)
      .then(card => {
        settled.set(url, card);
        return card;
      });
    cache.set(url, pending);
  }
  return pending;
}

/**
 * The card for a link to one of our pages (see /api/unfurl): `null` once we
 * know there is none, `undefined` while it loads.
 */
export function useLinkCard(url: string | null): {
  card: LinkCardData | null | undefined;
  isLoading: boolean;
} {
  const [card, setCard] = useState<LinkCardData | null | undefined>(() =>
    url ? settled.get(url) : null
  );

  useEffect(() => {
    if (!url) {
      setCard(null);
      return;
    }
    let live = true;
    setCard(settled.has(url) ? settled.get(url) : undefined);
    readLinkCard(url).then(result => {
      if (live) {
        setCard(result);
      }
    });
    return () => {
      live = false;
    };
  }, [url]);

  return { card: url ? card : null, isLoading: Boolean(url) && card === undefined };
}

/** Tests only: forget every card read so far. */
export function resetLinkCardCache(): void {
  cache.clear();
  settled.clear();
}

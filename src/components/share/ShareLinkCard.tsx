'use client';

import { useState } from 'react';
import { Check, Copy, ExternalLink, Share2 } from 'lucide-react';
import Link from '@/components/ui/Link';
import { ScanCode } from '@/components/ui/ScanCode';

/**
 * A page's link, ready to send: the code to scan across a table, the address
 * to read, Copy, and the phone's own share sheet where there is one.
 *
 * Shown the moment something goes live. People who raise money or sell reach
 * the ones who pay by sending them the link, far more than by being found, so
 * "it is live" without the link in hand is half a step.
 */
export function ShareLinkCard({ path, title }: { path: string; title: string }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window === 'undefined' ? path : `${window.location.origin}${path}`;
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard refused — the link is visible to select by hand */
    }
  };

  return (
    <div className="rounded-3xl border border-default bg-surface-base p-5 text-center">
      <div className="mx-auto w-fit rounded-2xl bg-white p-3">
        <ScanCode value={url} size={168} />
      </div>
      <p className="mb-0 mt-4 select-all break-all text-sm text-fg-secondary">{url}</p>
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-accent-warm px-5 text-sm font-medium text-on-accent"
        >
          {copied ? (
            <Check className="h-4 w-4" aria-hidden />
          ) : (
            <Copy className="h-4 w-4" aria-hidden />
          )}
          {copied ? 'Copied' : 'Copy link'}
        </button>
        {canShare ? (
          <button
            type="button"
            onClick={() => void navigator.share({ title, url }).catch(() => {})}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-default px-5 text-sm font-medium text-fg-primary hover:bg-surface-raised"
          >
            <Share2 className="h-4 w-4" aria-hidden /> Share
          </button>
        ) : (
          <Link
            href={path}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-default px-5 text-sm font-medium text-fg-primary hover:bg-surface-raised"
          >
            <ExternalLink className="h-4 w-4" aria-hidden /> Open the page
          </Link>
        )}
      </div>
    </div>
  );
}

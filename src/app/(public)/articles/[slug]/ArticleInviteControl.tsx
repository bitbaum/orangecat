'use client';

import { useState } from 'react';
import { Check, Copy, Link2, Loader2 } from 'lucide-react';
import { API_ROUTES } from '@/config/api-routes';
import { ARTICLE_COPY } from '@/config/articles';
import { inviteUrl } from '@/services/articles/invite-key';

/**
 * The author's invite link for a draft: on, copy, off. People with the link
 * read the draft and send notes on it before it is released; turning it off
 * makes every link sent so far stop opening it.
 */
export default function ArticleInviteControl({
  articleId,
  slug,
  initialKey,
  inviteUrlBase,
}: {
  articleId: string;
  slug: string;
  /** The site's own address; the link is shown before the browser could say. */
  inviteUrlBase: string;
  initialKey: string | null;
}) {
  const copy = ARTICLE_COPY.invite;
  const [key, setKey] = useState(initialKey);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const link = key ? inviteUrl(inviteUrlBase, slug, key) : null;

  async function set(enabled: boolean) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(API_ROUTES.ARTICLES.INVITE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ articleId, enabled }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message ?? copy.failed);
      }
      setKey(json.data.key);
      setCopied(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.failed);
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    if (!link) {
      return;
    }
    await navigator.clipboard.writeText(link).catch(() => setError(copy.copyFailed));
    setCopied(true);
  }

  const button =
    'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-default px-3.5 text-sm font-medium text-fg-primary transition-colors hover:bg-surface-raised disabled:opacity-50';

  return (
    <section
      aria-label={copy.heading}
      className="mt-6 rounded-lg border border-subtle bg-surface-raised/40 p-4"
    >
      <h2 className="mb-1 text-base font-semibold text-fg-primary">{copy.heading}</h2>
      <p className="mb-3 text-sm leading-6 text-fg-secondary">{link ? copy.on : copy.off}</p>
      {link ? (
        <>
          <p className="mb-3 break-all rounded-md border border-subtle bg-surface-page px-3 py-2 text-sm text-fg-primary">
            {link}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copyLink} className={button}>
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? copy.copied : copy.copy}
            </button>
            <button type="button" disabled={busy} onClick={() => set(false)} className={button}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {copy.stop}
            </button>
          </div>
        </>
      ) : (
        <button type="button" disabled={busy} onClick={() => set(true)} className={button}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
          {copy.start}
        </button>
      )}
      {error && (
        <p role="alert" className="mb-0 mt-3 text-sm text-status-negative">
          {error}
        </p>
      )}
    </section>
  );
}

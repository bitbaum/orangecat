'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { History, Loader2 } from 'lucide-react';
import { FormattedDate } from '@/components/ui/FormattedDate';
import ArticleSuggestion from '@/components/articles/ArticleSuggestion';
import type { ChangeArticle } from '@/components/articles/useArticleChange';
import { ARTICLE_COPY } from '@/config/articles';
import { narrowChange } from '@/lib/longform/passages';
import { updateArticle } from '@/services/articles/update';
import {
  getVersion,
  listVersions,
  type ArticleText,
  type ArticleVersionSummary,
} from '@/services/articles/versions';

/**
 * The author's earlier versions of this article. Closed until asked for; a
 * version opens as what putting it back would change, and "Use this" puts it
 * back. Putting one back is itself a save, so the text it replaces is kept too:
 * nothing here can lose words.
 */
export default function ArticleVersions({ article }: { article: ChangeArticle }) {
  const copy = ARTICLE_COPY.versions;
  const router = useRouter();
  const [versions, setVersions] = useState<ArticleVersionSummary[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [opened, setOpened] = useState<{ id: string; text: ArticleText } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function load() {
    if (versions || loading) {
      return;
    }
    setLoading(true);
    const list = await listVersions(article.id);
    setLoading(false);
    if (!list) {
      setNote(copy.failed);
      return;
    }
    setVersions(list);
  }

  async function open(id: string) {
    setNote(null);
    setBusy(id);
    const text = await getVersion(id);
    setBusy(null);
    if (!text) {
      setNote(copy.failed);
      return;
    }
    setOpened({ id, text });
  }

  async function restore(text: ArticleText) {
    setBusy('restore');
    const result = await updateArticle(
      { id: article.id, slug: article.slug },
      {
        title: text.title,
        body: text.body,
        excerpt: article.excerpt,
        coverImage: article.coverImage,
        visibility: article.visibility,
        respondTo: article.respondTo,
      }
    );
    setBusy(null);
    if (!result.success) {
      setNote(result.error);
      return;
    }
    setOpened(null);
    setVersions(null);
    setNote(copy.restored);
    router.refresh();
  }

  const change = opened ? narrowChange(article.body, opened.text.body) : null;
  const sameText = opened !== null && !change && opened.text.title === article.title;

  return (
    <details
      className="mt-4 rounded-lg border border-subtle"
      onToggle={event => {
        if (event.currentTarget.open) {
          void load();
        }
      }}
    >
      <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-4 text-sm font-medium text-fg-primary">
        <History className="h-4 w-4 text-fg-secondary" aria-hidden="true" />
        {copy.heading}
      </summary>
      <div className="space-y-3 border-t border-subtle p-4">
        <p className="mb-0 text-sm leading-6 text-fg-secondary">{copy.about}</p>
        {loading && <Loader2 className="h-4 w-4 animate-spin text-fg-secondary" />}
        {versions?.length === 0 && <p className="mb-0 text-sm text-fg-secondary">{copy.none}</p>}
        {versions && versions.length > 0 && (
          <ul className="divide-y divide-subtle rounded-md border border-subtle">
            {versions.map(version => (
              <li key={version.id}>
                <button
                  type="button"
                  disabled={busy !== null}
                  aria-expanded={opened?.id === version.id}
                  onClick={() =>
                    opened?.id === version.id ? setOpened(null) : void open(version.id)
                  }
                  className="flex min-h-12 w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-surface-raised disabled:opacity-60"
                >
                  <span className="text-fg-primary">
                    <FormattedDate value={version.createdAt} mode="datetime" />
                  </span>
                  <span className="shrink-0 text-xs text-fg-tertiary">
                    {busy === version.id ? copy.opening : copy.words(version.words)}
                  </span>
                </button>
                {opened?.id === version.id && (
                  <div className="border-t border-subtle p-3">
                    {sameText ? (
                      <p className="mb-0 text-sm text-fg-secondary">{copy.same}</p>
                    ) : (
                      <ArticleSuggestion
                        disabled={busy !== null}
                        proposal={{
                          suggestion: {
                            id: `version-${version.id}`,
                            field: 'body',
                            label: copy.putBack,
                            before: change ? change.before : article.title,
                            after: change ? change.after : opened.text.title,
                          },
                          base: {
                            title: article.title,
                            body: article.body,
                            excerpt: article.excerpt,
                          },
                        }}
                        onAccept={() => void restore(opened.text)}
                        onReject={() => setOpened(null)}
                      />
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {note && (
          <p role="status" className="mb-0 text-sm text-fg-primary">
            {note}
          </p>
        )}
      </div>
    </details>
  );
}

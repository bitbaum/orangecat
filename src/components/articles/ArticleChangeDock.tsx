'use client';

import { useState } from 'react';
import { Mic, X } from 'lucide-react';
import Button from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { cn } from '@/lib/utils';
import Link from '@/components/ui/Link';
import { ROUTES } from '@/config/routes';
import { ARTICLE_COPY } from '@/config/articles';
import { INVITE_PARAM } from '@/services/articles/invite-key';
import ArticleSuggestion from './ArticleSuggestion';
import ArticleAsk, { type AskMessage } from './ArticleAsk';
import { useArticleChange, type ChangeArticle } from './useArticleChange';

/**
 * The one way to change an article while reading it. The author says what
 * should change about the part on screen (or the words they selected), sees
 * the change, and accepts it; a reader does the same and it reaches the
 * author as a suggestion in the discussion. Speech is the text field's own
 * microphone, so it works wherever the field does.
 */
export default function ArticleChangeDock({
  article,
  isOwner,
  invite,
}: {
  article: ChangeArticle;
  isOwner: boolean;
  /** Set for a reader who opened a draft through its invite link. */
  invite?: string;
}) {
  const mode = isOwner ? 'author' : 'reader';
  const change = useArticleChange(article, mode, invite);
  const { copy, words, user, open, target, instruction, phase, error, hasSelection } = change;
  const { start, close, ask, accept, undo, setInstruction, setPhase } = change;
  // The author can also talk with the article; the talk outlives the panel closing.
  const [tab, setTab] = useState<'change' | 'ask'>('change');
  const [talk, setTalk] = useState<AskMessage[]>([]);
  const asking = isOwner && tab === 'ask';

  // A reader suggests where their note has somewhere to go: the discussion of a
  // released article, or a draft they were invited to.
  if (!isOwner && article.visibility !== 'public' && !invite) {
    return null;
  }
  if (!isOwner && !user) {
    // An invited reader who is not signed in: the note needs a name on it.
    return invite ? (
      <Link
        href={`${ROUTES.AUTH}?mode=login&from=${encodeURIComponent(
          `${ROUTES.ARTICLE(article.slug)}?${INVITE_PARAM}=${invite}`
        )}`}
        className="app-fab-anchor fixed left-4 z-40 inline-flex min-h-12 items-center gap-2 rounded-full border border-default bg-surface-page px-4 text-sm font-semibold text-fg-primary shadow-lg hover:bg-surface-raised md:left-6"
      >
        <Mic className="h-4 w-4" aria-hidden="true" />
        {ARTICLE_COPY.invite.signIn}
      </Link>
    ) : null;
  }
  const label = hasSelection ? words.openSelected : words.open;

  return (
    <>
      {!open && (
        <button
          type="button"
          // Pressing must not clear the selection the press is about.
          onMouseDown={event => event.preventDefault()}
          onClick={() => start()}
          aria-label={label}
          // On a phone it floats over the text, so it is only the microphone
          // until words are selected; a wide screen has margin for the label.
          className={cn(
            'app-fab-anchor fixed left-4 z-40 inline-flex h-12 min-w-12 items-center justify-center gap-2 rounded-full border border-default bg-surface-page text-sm font-semibold text-fg-primary shadow-lg transition-colors hover:bg-surface-raised md:left-6 md:px-4',
            hasSelection && 'px-4'
          )}
        >
          <Mic className="h-5 w-5 md:h-4 md:w-4" aria-hidden="true" />
          <span className={hasSelection ? undefined : 'hidden md:inline'}>{label}</span>
        </button>
      )}

      {open && (
        <section
          role="dialog"
          aria-label={asking ? ARTICLE_COPY.ask.heading : words.heading}
          className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-2xl border border-default bg-surface-page p-4 shadow-2xl md:inset-x-auto md:bottom-6 md:left-6 md:w-[21rem] md:rounded-2xl"
        >
          <div className="mb-3 flex items-start justify-between gap-3">
            <h2 className="mb-0 text-base font-semibold text-fg-primary">
              {asking ? ARTICLE_COPY.ask.heading : words.heading}
            </h2>
            <button
              type="button"
              onClick={close}
              aria-label={copy.close}
              className="-mr-2 -mt-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-fg-secondary hover:bg-surface-raised hover:text-fg-primary"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {isOwner && (
            <div
              role="tablist"
              className="mb-3 grid grid-cols-2 gap-1 rounded-lg bg-surface-raised p-1"
            >
              {(['change', 'ask'] as const).map(id => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={cn(
                    'min-h-11 rounded-md text-sm font-medium transition-colors',
                    tab === id
                      ? 'bg-surface-page text-fg-primary shadow-sm'
                      : 'text-fg-secondary hover:text-fg-primary'
                  )}
                >
                  {ARTICLE_COPY.ask.tabs[id]}
                </button>
              ))}
            </div>
          )}

          {asking && (
            <ArticleAsk
              article={article}
              focus={target?.before}
              messages={talk}
              onMessages={setTalk}
              onMakeChange={said => {
                setTab('change');
                setInstruction(said);
                setPhase({ at: 'ask' });
              }}
            />
          )}

          {asking ? null : target ? (
            <p className="mb-3 border-l-2 border-default pl-3 text-sm leading-6 text-fg-secondary">
              <span className="font-medium text-fg-primary">{copy.part} </span>
              {target.quote}
              {target.passages > 1 && copy.more(target.passages - 1)}
            </p>
          ) : (
            !error && <p className="mb-3 text-sm leading-6 text-fg-secondary">{copy.noTarget}</p>
          )}

          {!asking && error && (
            <p role="alert" className="mb-3 text-sm text-status-negative">
              {error}
            </p>
          )}

          {!asking && phase.at === 'ask' && target && (
            <div className="space-y-3">
              <Textarea
                aria-label={words.heading}
                value={instruction}
                onChange={event => setInstruction(event.target.value)}
                onSubmit={ask}
                placeholder={words.placeholder}
                rows={3}
              />
              <Button type="button" className="w-full" disabled={!instruction.trim()} onClick={ask}>
                {words.submit}
              </Button>
              <p className="mb-0 text-xs text-fg-tertiary">{copy.aim}</p>
            </div>
          )}

          {!asking && phase.at === 'working' && (
            <div className="flex items-center justify-between gap-3">
              <p role="status" className="mb-0 text-sm text-fg-secondary">
                {words.working}
              </p>
              {mode === 'author' && (
                <Button type="button" variant="ghost" size="sm" onClick={change.cancel}>
                  {copy.cancel}
                </Button>
              )}
            </div>
          )}

          {!asking && phase.at === 'proposal' && target && (
            <ArticleSuggestion
              proposal={{
                suggestion: {
                  id: `change-${target.range.start}-${target.range.end}`,
                  field: 'body',
                  label: instruction.trim(),
                  before: phase.change.before,
                  after: phase.change.after,
                },
                base: { title: article.title, body: article.body, excerpt: article.excerpt },
              }}
              onAccept={after => accept(phase.change, after)}
              onReject={() => setPhase({ at: 'ask' })}
            />
          )}

          {!asking && phase.at === 'done' && (
            <div className="space-y-3">
              <p role="status" className="mb-0 text-sm text-fg-primary">
                {phase.note}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {phase.undo !== null && (
                  <Button type="button" variant="outline" onClick={() => undo(phase.undo!)}>
                    {copy.author.undo}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  className={phase.undo === null ? 'col-span-2' : undefined}
                  onClick={close}
                >
                  {copy.close}
                </Button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}

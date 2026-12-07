'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';
import { isRewrite, parseChartBlock, wordDiff } from '@bitbaum/writingkit';
import { ArticleChart } from '@bitbaum/writingkit/react/chart';
import type { ArticleProposal } from './useArticleAi';

/** The fenced chart inside an inserted block, if that is what it is. */
function chartIn(text: string) {
  const match = text.match(/```chart\n([\s\S]*?)\n```/);
  if (!match) {
    return null;
  }
  const parsed = parseChartBlock(match[1]);
  return parsed.ok ? parsed.chart : null;
}

/**
 * What Cat proposes, shown as what changes: struck words go, marked words
 * come; a title arrives as a few options to pick from; a chart is drawn as
 * readers will see it. Nothing touches the draft until "Use this".
 * (The same experience as writingkit 0.3's `SuggestionCard`, in OrangeCat's
 * tokens, until the composer moves onto the package.)
 */
export default function ArticleSuggestion({
  proposal,
  onAccept,
  onReject,
  disabled,
}: {
  proposal: ArticleProposal;
  onAccept: (chosen: string) => void;
  onReject: () => void;
  disabled?: boolean;
}) {
  const { suggestion, also } = proposal;
  const options = suggestion.options?.length ? suggestion.options : [suggestion.after];
  const [chosen, setChosen] = useState(0);
  const after = options[chosen] ?? suggestion.after;
  const chart = chartIn(after);
  const parts = wordDiff(suggestion.before, after);
  // Most of the text changing (a draft, a rewrite) reads better whole.
  const whole = suggestion.before === '' || isRewrite(parts);

  return (
    <section
      aria-label={`Cat suggests: ${suggestion.label}`}
      className="space-y-3 rounded-md border border-default bg-surface-raised p-3"
    >
      <h3 className="mb-0 text-sm font-semibold text-fg-primary">
        Cat suggests: {suggestion.label}
      </h3>

      {options.length > 1 ? (
        <fieldset className="space-y-1">
          <legend className="mb-1 text-xs text-fg-secondary">Pick a title</legend>
          {options.map((option, i) => (
            <label
              key={`${i}-${option}`}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded px-2 text-sm text-fg-primary hover:bg-surface-overlay"
            >
              <input
                type="radio"
                name={`suggestion-${suggestion.id}`}
                checked={chosen === i}
                onChange={() => setChosen(i)}
                className="h-4 w-4 shrink-0"
              />
              <span className="min-w-0 break-words">{option}</span>
            </label>
          ))}
        </fieldset>
      ) : chart ? (
        <div className="oc-article-chart rounded-md border border-subtle bg-surface-base px-3">
          <ArticleChart chart={chart} />
        </div>
      ) : (
        <div className="max-h-80 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-subtle bg-surface-base p-3 text-base leading-7 text-fg-primary">
          {whole ? (
            <>
              {suggestion.before !== '' && (
                <span className="mb-1 block text-xs text-fg-secondary">Replaces your text:</span>
              )}
              <span>{after.trim()}</span>
            </>
          ) : (
            parts.map((part, i) =>
              part.kind === 'same' ? (
                <span key={i}>{part.text}</span>
              ) : part.kind === 'added' ? (
                <ins key={i} className="rounded-sm bg-status-positive-subtle no-underline">
                  {part.text}
                </ins>
              ) : (
                <del key={i} className="text-fg-tertiary">
                  {part.text}
                </del>
              )
            )
          )}
        </div>
      )}

      {also?.excerpt && (
        <p className="mb-0 text-sm text-fg-secondary">
          <span className="font-medium text-fg-primary">Summary: </span>
          {also.excerpt}
        </p>
      )}
      {also?.title && options.length === 1 && (
        <p className="mb-0 text-sm text-fg-secondary">
          <span className="font-medium text-fg-primary">Title: </span>
          {also.title}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        {/* Two equal cells; the screen's one primary action stays Publish. */}
        <Button type="button" variant="outline" disabled={disabled} onClick={() => onAccept(after)}>
          Use this
        </Button>
        <Button type="button" variant="outline" disabled={disabled} onClick={onReject}>
          Keep mine
        </Button>
      </div>
    </section>
  );
}

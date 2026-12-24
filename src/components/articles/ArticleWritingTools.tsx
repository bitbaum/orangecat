'use client';

import { useState, type RefObject } from 'react';
import Button from '@/components/ui/Button';
import AiWriterPanel from './AiWriterPanel';
import ArticleAiControls from './ArticleAiControls';
import ArticleSuggestion from './ArticleSuggestion';
import ArticleMediaIdea from './ArticleMediaIdea';
import { useArticleAi } from './useArticleAi';
import type { ArticleMediaPlan } from '@/services/cat/writing-types';

type Props = Parameters<typeof useArticleAi>[0] & {
  disabled: boolean;
  bodyRef: RefObject<HTMLTextAreaElement | null>;
  onInsertImage: () => void;
  /** Open the image picker seeded with Cat's idea: for the cover, or at a spot in the text. */
  onFindPicture: (target: 'cover' | 'inline', plan: ArticleMediaPlan) => void;
};

/** Mounted once per draft: one entry point, request state and safe Undo. */
export default function ArticleWritingTools({
  disabled,
  bodyRef,
  onInsertImage,
  onFindPicture,
  ...params
}: Props) {
  const [open, setOpen] = useState(false);
  const ai = useArticleAi({
    ...params,
    onApplied: () => {
      params.onApplied?.();
      requestAnimationFrame(() => {
        bodyRef.current?.focus({ preventScroll: true });
        bodyRef.current?.scrollIntoView?.({ block: 'nearest' });
      });
    },
  });
  // What is selected now, not what was selected when Ask Cat was last opened.
  const rewrite = (...what: Parameters<typeof ai.transform>) => {
    ai.captureSelection();
    ai.transform(...what);
  };
  const quickBtn =
    'min-h-11 shrink-0 rounded-md border border-subtle bg-surface-page px-3 text-xs font-medium text-fg-secondary transition-colors hover:bg-surface-raised hover:text-fg-primary disabled:opacity-40';

  return (
    <div className="space-y-2">
      {params.body.trim() && (
        <div aria-label="Quick rewrites" className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <button
            type="button"
            disabled={disabled || ai.busy !== null}
            onClick={() => rewrite('improve')}
            className={quickBtn}
          >
            Improve
          </button>
          <button
            type="button"
            disabled={disabled || ai.busy !== null}
            onClick={() => rewrite('tighten')}
            className={quickBtn}
          >
            Tighten
          </button>
          <button
            type="button"
            disabled={disabled || ai.busy !== null}
            onClick={() => rewrite('clarify')}
            className={quickBtn}
          >
            Clearer
          </button>
          <button
            type="button"
            disabled={disabled || ai.busy !== null}
            onClick={() => rewrite('tone', 'punchy')}
            className={quickBtn}
          >
            Punchier
          </button>
        </div>
      )}
      <details
        open={open}
        onToggle={e => setOpen(e.currentTarget.open)}
        className="rounded-md border border-default px-3"
      >
        <summary
          onClick={() => ai.captureSelection()}
          className="min-h-11 cursor-pointer py-2.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Ask Cat
        </summary>
        <div className="space-y-3 pb-3">
          {params.body.trim() ? (
            <ArticleAiControls ai={ai} disabled={disabled} onInsertImage={onInsertImage} />
          ) : (
            <AiWriterPanel title={params.title} ai={ai} disabled={disabled} />
          )}
        </div>
      </details>
      {ai.busy && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 text-sm text-fg-secondary"
        >
          <span>Cat is working on this draft…</span>
          <Button type="button" variant="ghost" onClick={ai.cancel}>
            Cancel
          </Button>
        </div>
      )}
      {ai.error && (
        <p role="alert" className="text-sm text-status-negative">
          {ai.error}
        </p>
      )}
      {ai.proposal && (
        <ArticleSuggestion
          key={ai.proposal.suggestion.id}
          proposal={ai.proposal}
          onAccept={ai.acceptProposal}
          onReject={ai.rejectProposal}
          disabled={disabled}
        />
      )}
      {ai.mediaPlan && !ai.proposal && (
        <ArticleMediaIdea
          plan={ai.mediaPlan}
          onFind={target => {
            onFindPicture(target, ai.mediaPlan!);
            ai.dismissMediaPlan();
          }}
          onDismiss={ai.dismissMediaPlan}
        />
      )}
      {ai.canUndo && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 text-sm text-fg-secondary"
        >
          <span>You used Cat’s suggestion.</span>
          <Button type="button" variant="ghost" onClick={ai.undoChange}>
            Undo
          </Button>
        </div>
      )}
    </div>
  );
}

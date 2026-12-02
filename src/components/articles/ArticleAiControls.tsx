'use client';

import { Sparkles, Loader2, ChevronDown } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import type { ArticleAi } from './useArticleAi';
import type { TonePreset } from '@/services/cat/writing-types';

const TONES: { key: TonePreset; label: string }[] = [
  { key: 'casual', label: 'More casual' },
  { key: 'formal', label: 'More formal' },
  { key: 'punchy', label: 'More punchy' },
  { key: 'warm', label: 'Warmer' },
];

/**
 * The in-editor "Ask Cat" strip: a single dropdown of writing actions that
 * operate on the current selection (or the whole body), plus whole-article
 * helpers (outline, title and summary, a picture or chart). Every answer comes
 * back as a suggestion the writer uses or keeps theirs (ArticleSuggestion).
 */
export default function ArticleAiControls({
  ai,
  disabled,
  onInsertImage,
}: {
  ai: ArticleAi;
  disabled?: boolean;
  onInsertImage?: () => void;
}) {
  const anyBusy = ai.busy !== null || !!disabled;

  const item =
    'min-h-11 cursor-pointer text-sm text-fg-primary focus:bg-surface-raised focus:text-fg-primary';

  return (
    <div className="mb-2">
      <div className="flex flex-wrap items-center gap-2">
        <DropdownMenu onOpenChange={open => open && ai.captureSelection()}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              disabled={anyBusy}
              className="inline-flex items-center gap-1.5 rounded-md border border-default bg-surface-raised/40 px-3 py-1.5 text-sm font-medium text-fg-primary transition-colors hover:bg-surface-raised disabled:opacity-50"
            >
              {ai.busy ? (
                <Loader2 className="h-4 w-4 animate-spin text-fg-secondary" />
              ) : (
                <Sparkles className="h-4 w-4 text-fg-secondary" />
              )}
              Choose an edit
              <ChevronDown className="h-3.5 w-3.5 text-fg-tertiary" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuLabel className="text-fg-tertiary">
              Selection, or the whole article
            </DropdownMenuLabel>
            <DropdownMenuItem className={item} onSelect={() => ai.transform('improve')}>
              Improve the writing
            </DropdownMenuItem>
            <DropdownMenuItem className={item} onSelect={() => ai.continueWriting()}>
              Continue writing
            </DropdownMenuItem>
            <DropdownMenuItem className={item} onSelect={() => ai.transform('tighten')}>
              Make it tighter
            </DropdownMenuItem>
            <DropdownMenuItem className={item} onSelect={() => ai.transform('expand')}>
              Expand / add depth
            </DropdownMenuItem>
            <DropdownMenuItem className={item} onSelect={() => ai.transform('clarify')}>
              Make it clearer
            </DropdownMenuItem>
            <DropdownMenuItem className={item} onSelect={() => ai.transform('grammar')}>
              Fix grammar &amp; spelling
            </DropdownMenuItem>

            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-fg-tertiary">Change tone</DropdownMenuLabel>
            {TONES.map(t => (
              <DropdownMenuItem
                key={t.key}
                className={item}
                onSelect={() => ai.transform('tone', t.key)}
              >
                {t.label}
              </DropdownMenuItem>
            ))}

            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-fg-tertiary">Whole article</DropdownMenuLabel>
            <DropdownMenuItem className={item} onSelect={() => ai.suggestHeadline()}>
              Suggest a title and summary
            </DropdownMenuItem>
            <DropdownMenuItem className={item} onSelect={() => ai.suggestMedia()}>
              Suggest a picture or chart
            </DropdownMenuItem>
            <DropdownMenuItem className={item} onSelect={() => ai.outline()}>
              Outline this topic
            </DropdownMenuItem>
            {onInsertImage && (
              <DropdownMenuItem className={item} onSelect={() => onInsertImage()}>
                Insert an image
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

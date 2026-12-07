'use client';

import { ChevronDown, Sparkles } from 'lucide-react';
import { AIPrefillBar } from '../../AIPrefillBar';
import type { AIPrefillBarProps } from '../../types';

/**
 * The AI helper on an edit form: one closed line after the fields.
 *
 * Someone editing came to change a field they already know. The open AI panel
 * sat above the first field and pushed the name off the first screen; folded
 * here it is still one tap away for "make the description shorter".
 */
export function AIEditFold(props: Omit<AIPrefillBarProps, 'mode' | 'bare'>) {
  return (
    <details className="group rounded-md border border-subtle">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-medium text-fg-secondary hover:text-fg-primary [&::-webkit-details-marker]:hidden">
        <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
        <span className="flex-1">Change with AI</span>
        <ChevronDown
          className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="border-t border-subtle p-3">
        <AIPrefillBar {...props} mode="edit" bare />
      </div>
    </details>
  );
}

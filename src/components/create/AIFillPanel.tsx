'use client';

import { Sparkles, Loader2 } from 'lucide-react';
import Button from '@/components/ui/Button';
import { AIAssistChip } from './AIAssistChip';
import { Textarea } from '@/components/ui/Textarea';
import { FEATURES } from '@/config/features';
import { CHAT_VOICE } from '@/hooks/useDictation';

interface AIFillPanelProps {
  description: string;
  onDescriptionChange: (value: string) => void;
  /** Starter descriptions for this entity type — tap instead of composing */
  examples: string[];
  onSubmit: () => void;
  busy: boolean;
  disabled: boolean;
}

/**
 * The empty-form surface: describe what you want, AI fills the fields.
 *
 * Speaking and typing are the same act here, so they share one control: the
 * box is chatkit's DictationField (via Textarea), whose microphone appends to
 * what is typed. Cmd/Ctrl+Enter fills the form (chatkit's submit keys).
 *
 * Mobile-first ordering — the textarea is the ask, examples are the shortcut
 * for anyone who does not want to compose from scratch, and the actions sit in
 * one row so the primary CTA is never a thumb-stretch to the corner.
 */
export function AIFillPanel({
  description,
  onDescriptionChange,
  examples,
  onSubmit,
  busy,
  disabled,
}: AIFillPanelProps) {
  const isBlocked = busy || disabled;

  return (
    <div className="space-y-3">
      <Textarea
        value={description}
        onValueChange={onDescriptionChange}
        onSubmit={onSubmit}
        placeholder="Describe or dictate what you want to create — AI fills the form for you."
        aria-label="What you want to create"
        disabled={isBlocked}
        rows={3}
        voice={FEATURES.voiceInput ? CHAT_VOICE : false}
      />

      {examples.length > 0 && !description && (
        <div className="space-y-2">
          <p className="text-xs text-fg-secondary">Or start from an example:</p>
          <div className="flex flex-wrap gap-2">
            {examples.slice(0, 2).map(example => (
              <AIAssistChip
                key={example}
                label={example}
                block
                disabled={isBlocked}
                onClick={() => onDescriptionChange(example)}
              />
            ))}
          </div>
        </div>
      )}

      {/* The microphone is in the box (chatkit's DictationField); fill sits
          on its own row, right, so the primary CTA is never a thumb-stretch. */}
      <div className="flex items-center justify-end gap-2">
        <Button
          type="button"
          size="lg"
          onClick={onSubmit}
          disabled={isBlocked || !description.trim()}
          className="flex-1 gap-2 sm:flex-none"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          <span>{busy ? 'Filling form…' : 'Fill form'}</span>
        </Button>
      </div>
    </div>
  );
}

export default AIFillPanel;

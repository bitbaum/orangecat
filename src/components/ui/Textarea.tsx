'use client';

/**
 * Textarea — the app's multi-line text box, which is chatkit's DictationField.
 *
 * Anywhere a person types words there is a microphone (fleet AGENTS.md, "The
 * experience belongs to the package"), so this wrapper no longer draws its own
 * <textarea>: it keeps the props the app's ~30 callers already pass (label,
 * description, error, onChange(event), react-hook-form's field / register())
 * and hands them to DictationField. Speech goes to the app's own transcription
 * route (CHAT_VOICE → /api/cat/transcribe); nothing is transcribed until the
 * person presses the microphone.
 */

import { forwardRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { DictationField } from '@bitbaum/chatkit/react';
import type {
  ComposerVoice,
  DictationFieldElement,
  DictationFieldEvent,
} from '@bitbaum/chatkit/react';
import '@bitbaum/chatkit/styles.css';
import { CHAT_VOICE } from '@/hooks/useDictation';
import { cn } from '@/lib/utils';
import { COMPONENT_STYLES } from '@/config/design-system';

export interface TextareaProps {
  label?: string;
  description?: ReactNode;
  error?: string;
  required?: boolean;
  value?: string;
  defaultValue?: string;
  onChange?: (event: DictationFieldEvent) => void;
  onValueChange?: (next: string) => void;
  onBlur?: (event: DictationFieldEvent) => void;
  onFocus?: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) => void;
  /** Cmd/Ctrl+Enter (Enter on a one-line field) — chatkit's submit keys. */
  onSubmit?: () => void;
  placeholder?: string;
  rows?: number;
  maxLength?: number;
  minLength?: number;
  disabled?: boolean;
  readOnly?: boolean;
  autoFocus?: boolean;
  name?: string;
  id?: string;
  className?: string;
  /** One line instead of a text area (titles, a single sentence). */
  multiline?: boolean;
  /** Override the microphone; `false` only where a documented rule forbids speech. */
  voice?: ComposerVoice | false;
  'aria-label'?: string;
  'data-testid'?: string;
}

const Textarea = forwardRef<DictationFieldElement, TextareaProps>(
  (
    {
      className,
      label,
      description,
      error,
      required,
      voice = CHAT_VOICE,
      minLength,
      'aria-label': ariaLabel,
      'data-testid': testId,
      ...props
    },
    ref
  ) => (
    <DictationField
      ref={ref}
      {...props}
      className={cn('oc-field', className)}
      label={
        label ? (
          <>
            {label}
            {required && <span className={COMPONENT_STYLES.field.required}>*</span>}
          </>
        ) : undefined
      }
      ariaLabel={ariaLabel}
      hint={error ? undefined : description}
      error={error || undefined}
      required={required}
      voice={voice}
      inputProps={{ minLength, ...(testId ? { 'data-testid': testId } : {}) }}
    />
  )
);

Textarea.displayName = 'Textarea';

export { Textarea };
export default Textarea;

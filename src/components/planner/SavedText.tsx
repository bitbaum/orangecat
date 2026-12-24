'use client';

/**
 * Words that are edited where they stand: leaving the field keeps them. There
 * is no Save button to forget, and closing the sheet keeps them too. Words
 * that could not be saved stay in the field with the reason under it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Textarea } from '@/components/ui/Textarea';

export function SavedText({
  label,
  value,
  onSave,
  placeholder,
  maxLength,
  multiline = false,
  /** What to say when it is left empty; leave it out where empty is fine. */
  needed,
}: {
  label: string;
  value: string;
  /** Resolves to null when kept, else to the sentence that says why not. */
  onSave: (next: string) => Promise<string | null>;
  placeholder?: string;
  maxLength: number;
  multiline?: boolean;
  needed?: string;
}) {
  const [text, setText] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(true);
  /** What is typed, what is stored, and how to store it, for the moment the field goes away. */
  const now = useRef({ text, value, onSave, sent: null as string | null, waiting: 0 });
  now.current = { ...now.current, text, value, onSave };

  // Stored in other words than were typed (a link taken out, Undo), or changed
  // elsewhere, while nothing new is being typed here.
  const stored = useRef(value);
  useEffect(() => {
    if (value === stored.current) {
      // The field just appeared: a letter typed already is not put back.
      return;
    }
    const typed = now.current.text.trim();
    // With two on their way, this is the answer to the older words.
    const answered = typed === now.current.sent && now.current.waiting < 2;
    if (typed === stored.current.trim() || answered) {
      setText(value);
      now.current.sent = null;
    }
    stored.current = value;
  }, [value]);

  const keep = useCallback(async () => {
    const { text: typed, value: kept, onSave: save, sent } = now.current;
    const next = typed.trim();
    if (next === kept.trim() || next === sent) {
      return;
    }
    if (!next && needed) {
      setError(needed);
      return;
    }
    now.current.sent = next;
    now.current.waiting += 1;
    const refused = await save(next);
    now.current.waiting -= 1;
    if (refused) {
      // Leaving the field again, or closing the sheet, tries once more.
      now.current.sent = null;
    }
    if (live.current) {
      setError(refused);
    }
  }, [needed]);

  // Escape closes the sheet without the field being left first.
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      void keep();
    };
  }, [keep]);

  return (
    <Textarea
      label={label}
      value={text}
      onValueChange={next => {
        setText(next);
        setError(null);
      }}
      onBlur={() => void keep()}
      onSubmit={() => void keep()}
      placeholder={placeholder}
      maxLength={maxLength}
      multiline={multiline}
      rows={multiline ? 3 : undefined}
      error={error ?? undefined}
    />
  );
}

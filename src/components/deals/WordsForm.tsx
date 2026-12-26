'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { DEAL_PROBLEM } from '@/config/deal-problems';

/** A few sentences and one button: what went wrong, the answer to it, the decision. */
export function WordsForm({
  label,
  description,
  action,
  busy,
  onSend,
  onCancel,
}: {
  label: string;
  description: string;
  action: string;
  busy: boolean;
  onSend: (words: string) => void;
  onCancel?: () => void;
}) {
  const [words, setWords] = useState('');
  return (
    <div className="space-y-3">
      <Textarea
        label={label}
        description={description}
        value={words}
        rows={5}
        maxLength={DEAL_PROBLEM.MAX_WORDS}
        onChange={e => setWords(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          className="min-h-11"
          onClick={() => onSend(words.trim())}
          isLoading={busy}
          disabled={busy || words.trim().length < 10}
        >
          {action}
        </Button>
        {onCancel && (
          <Button variant="ghost" className="min-h-11" onClick={onCancel} disabled={busy}>
            Not now
          </Button>
        )}
      </div>
    </div>
  );
}

'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import type { SourceConfirmation, SourceTextField } from '@/config/project-source';
import type { ProposedText } from '@/lib/source-sync';

type Choice = 'open' | 'keep' | 'accept';

const CHOICES = [
  { value: 'keep', label: 'Keep mine' },
  { value: 'accept', label: 'Use the new text' },
] as const;

function Version({ title, text }: { title: string; text: string }) {
  return (
    <div className="min-w-0 rounded-md border border-subtle bg-surface-raised p-3">
      <h5 className="mb-1 text-sm font-medium text-fg-secondary">{title}</h5>
      <p className="mb-0 whitespace-pre-wrap break-words text-fg-primary">
        {text || <span className="text-fg-secondary">Empty</span>}
      </p>
    </div>
  );
}

interface ProjectSourceChangesProps {
  changes: ProposedText[];
  saving: boolean;
  onSave: (accepted: SourceConfirmation['accepted']) => void;
  onCancel: () => void;
}

/** Old beside new for each text, one decision each. Saving waits for all of them. */
export function ProjectSourceChanges({
  changes,
  saving,
  onSave,
  onCancel,
}: ProjectSourceChangesProps) {
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const open = changes.filter(change => (choices[change.name] ?? 'open') === 'open').length;

  const save = () =>
    onSave(
      changes
        .filter(change => choices[change.name] === 'accept')
        .map(change => ({
          field: change.name as SourceTextField,
          from: change.current,
          to: change.proposed,
        }))
    );

  return (
    <div className="flex w-full flex-col gap-8">
      <p className="mb-0 text-fg-primary">
        An AI read the source and suggests this. Check it, then choose for each text.
      </p>
      {changes.map(change => (
        <section key={change.name} aria-label={change.label} className="flex flex-col gap-3">
          <h4 className="mb-0 font-semibold text-fg-primary">{change.label}</h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Version title="Now" text={change.current} />
            <Version title="New" text={change.proposed} />
          </div>
          {change.reason && <p className="mb-0 text-sm text-fg-secondary">{change.reason}</p>}
          {change.quote && (
            <p className="mb-0 break-words text-sm text-fg-secondary">
              The source says: “{change.quote}”
            </p>
          )}
          <SegmentedControl<Choice>
            items={CHOICES}
            value={choices[change.name] ?? 'open'}
            onChange={choice => setChoices(before => ({ ...before, [change.name]: choice }))}
            label={`Your choice for ${change.label}`}
          />
        </section>
      ))}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {open > 0 && (
          <p className="mb-0 text-sm text-fg-secondary">
            {open === 1 ? 'One text is still open.' : `${open} texts are still open.`}
          </p>
        )}
        <Button isLoading={saving} disabled={saving || open > 0} onClick={save}>
          Save
        </Button>
        <Button variant="ghost" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

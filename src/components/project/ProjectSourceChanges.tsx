'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import type { SourceConfirmation, SourceTextField } from '@/config/project-source';
import type { ProposedText } from '@bitbaum/bip-kit/source';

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

/**
 * Under a proposal: where it comes from, and what of the owner's text it
 * leaves out. Every word here is the page's own, the source's, or the
 * owner's. A model's remark about its own work is never shown: one read
 * "Description contains facts not in source_text." here (2026-12-31).
 */
function Basis({ change }: { change: ProposedText }) {
  return (
    <div className="flex flex-col gap-2 text-sm text-fg-secondary">
      <p className="mb-0 break-words">
        From {change.from}
        {change.quote ? `: “${change.quote}”` : '.'}
      </p>
      {change.drops.length > 0 && (
        <div>
          <p className="mb-0 font-medium text-fg-primary">
            The suggestion leaves out things your text says. Check before you take it.
          </p>
          <ul className="mb-0 mt-1 list-disc space-y-1 pl-5">
            {change.drops.map(sentence => (
              <li key={sentence} className="break-words">
                “{sentence}”
              </li>
            ))}
          </ul>
        </div>
      )}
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
          <Basis change={change} />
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

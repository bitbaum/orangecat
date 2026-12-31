'use client';

import { AiErrorNotice } from '@/components/ai/AiErrorNotice';
import { Button } from '@/components/ui/Button';
import type { SourceCheck } from '@/config/project-source';
import { useDisplayDate } from '@/hooks/useDisplayDate';
import { useProjectSource } from '@/hooks/useProjectSource';
import type { SourceState } from '@bitbaum/bip-kit/source';
import { ProjectSourceChanges } from './ProjectSourceChanges';

function standing(state: SourceState, day: (iso: string) => string): string {
  switch (state.state) {
    case 'unconfirmed':
      return 'You have not compared this page with its source yet.';
    case 'confirmed':
      return `You confirmed this page against its source on ${day(state.at)}.`;
    case 'changed':
      return `The source has changed since you confirmed this page on ${day(state.at)}. The page may be out of date.`;
  }
}

/** Said when a proposal was not good enough to offer, so an empty result is not read as "all is well". */
function LeftOut({ labels }: { labels: string[] }) {
  return labels.length === 0 ? null : (
    <p className="mb-0 text-sm text-fg-secondary">
      A suggestion for {labels.join(' and ')} was left out: it was too long, said something the
      source does not show, or dropped most of what your text says.
    </p>
  );
}

type Compared = Extract<SourceCheck, { outcome: 'compared' }>;

/** What the comparison rests on: the source, and the website with it when the project has one. */
function ReadFrom({ result }: { result: Compared }) {
  return (
    <p className="mb-0 break-words text-sm text-fg-secondary">
      Compared with {result.read.join(' and ')}.
      {result.notRead.length > 0 &&
        ` ${result.notRead.join(' and ')} did not answer, so it was not compared.`}
    </p>
  );
}

/**
 * The owner compares the page with its source, sees old beside new for each
 * text, and decides on each. Nothing on the page changes before "Save".
 */
export function ProjectSourceUpdate({ projectId }: { projectId: string }) {
  const { formatDate } = useDisplayDate();
  const { view, check, problem, busy, compare, confirm, cancel } = useProjectSource(projectId);
  if (!view) {
    return null;
  }

  const nothingToChange = (result: Compared) => (
    <>
      <p className="mb-0 text-fg-primary">
        {result.leftOut.length > 0
          ? 'There is no new text to accept.'
          : 'Nothing in the source contradicts your text.'}
      </p>
      <ReadFrom result={result} />
      <LeftOut labels={result.leftOut} />
      <Button
        size="sm"
        isLoading={busy === 'saving'}
        onClick={() => confirm({ fingerprint: result.fingerprint, accepted: [] })}
      >
        Confirm this page
      </Button>
    </>
  );

  return (
    <div className="mt-4 flex flex-col items-start gap-3 rounded-lg border border-default p-4">
      {!check && (
        <p className="mb-0 text-sm text-fg-secondary">{standing(view.state, formatDate)}</p>
      )}

      {(!check || check.outcome === 'failed') && (
        <Button
          variant="outline"
          size="sm"
          isLoading={busy === 'reading'}
          onClick={() => compare()}
        >
          {busy === 'reading' ? 'Reading the source…' : 'Update from source'}
        </Button>
      )}

      <div role="status" className="flex flex-col items-start gap-3 empty:hidden">
        {problem && <p className="mb-0 text-sm text-status-negative">{problem}</p>}
        {check?.outcome === 'failed' && (
          <AiErrorNotice code={check.code} context={{ surface: 'source-update' }} />
        )}
        {check?.outcome === 'unchanged' && (
          <>
            <p className="mb-0 text-fg-primary">
              The source has not changed since you confirmed this page.
            </p>
            <Button variant="outline" size="sm" onClick={() => compare(true)}>
              Compare anyway
            </Button>
          </>
        )}
        {check?.outcome === 'compared' && check.changes.length === 0 && nothingToChange(check)}
      </div>

      {check?.outcome === 'compared' && check.changes.length > 0 && (
        <>
          <ProjectSourceChanges
            key={check.fingerprint}
            changes={check.changes}
            saving={busy === 'saving'}
            onSave={accepted => confirm({ fingerprint: check.fingerprint, accepted })}
            onCancel={cancel}
          />
          <ReadFrom result={check} />
          <LeftOut labels={check.leftOut} />
        </>
      )}
    </div>
  );
}

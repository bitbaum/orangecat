import { cn } from '@/lib/utils';

export type DraftSaveState = 'idle' | 'saving' | 'saved' | 'error';

/** Status line reporting whether the current article draft is saved on this device. */
export default function DraftStatusNotice({ status }: { status: DraftSaveState }) {
  return (
    <p
      role="status"
      className={cn(
        'mt-4 text-sm',
        status === 'error' ? 'text-status-negative' : 'text-fg-secondary'
      )}
    >
      {status === 'error'
        ? "Couldn't update drafts on this device. Copy your writing before leaving; storage may be full."
        : status === 'saved'
          ? 'Draft saved on this device.'
          : status === 'saving'
            ? 'Saving draft…'
            : 'Drafts are saved on this device as you write.'}
    </p>
  );
}

import { ARTICLE_COPY } from '@/config/articles';
import { cn } from '@/lib/utils';
import type { SaveStatus } from './useArticleAutosave';

const copy = ARTICLE_COPY.save;
const PROBLEM = {
  offline: copy.offline,
  'signed-out': copy.signedOut,
  failed: copy.failed,
} as const;

/** Says at every moment whether what was written is kept, and where. */
export default function DraftStatusNotice({ status }: { status: SaveStatus }) {
  const failing = 'onDevice' in status;
  return (
    <p
      role="status"
      className={cn(
        'mb-0 text-sm',
        failing ? 'basis-full text-status-negative' : 'text-fg-secondary'
      )}
    >
      {failing
        ? `${PROBLEM[status.state]} ${status.onDevice ? copy.onDevice : copy.nowhere}`
        : copy[status.state]}
    </p>
  );
}

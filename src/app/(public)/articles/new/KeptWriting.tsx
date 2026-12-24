import type { ReactNode } from 'react';
import Button from '@/components/ui/Button';
import { ARTICLE_COPY } from '@/config/articles';
import { ROUTES } from '@/config/routes';
import type { AccountDraft } from '@/services/articles/drafts';

function Notice({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="mb-5 rounded-md border border-default bg-surface-raised px-3 py-2.5 text-sm text-fg-secondary">
      <p className="mb-2 [overflow-wrap:anywhere]">{text}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

/** Writing that is kept but is not what the editor or the readers show, and what to do with it. */
export default function KeptWriting({
  latestDraft,
  pending,
  onDropPending,
  hasOtherCopy,
  onTakeOther,
  onDeleteOther,
}: {
  /** The last draft, offered while the new article is still empty. */
  latestDraft?: AccountDraft;
  pending: boolean;
  onDropPending: () => void;
  hasOtherCopy: boolean;
  onTakeOther: () => void;
  onDeleteOther: () => void;
}) {
  const { edit, save, drafts } = ARTICLE_COPY;
  return (
    <>
      {latestDraft && (
        <Notice text={drafts.last(latestDraft.title)}>
          <Button
            href={ROUTES.ARTICLE_EDIT(latestDraft.slug)}
            variant="outline"
            size="sm"
            className="min-h-11"
          >
            {drafts.goOn}
          </Button>
        </Notice>
      )}
      {pending && (
        <Notice text={edit.pending}>
          <Button type="button" variant="outline" size="sm" onClick={onDropPending}>
            {edit.dropPending}
          </Button>
        </Notice>
      )}
      {hasOtherCopy && (
        <Notice text={save.otherCopy}>
          <Button type="button" variant="outline" size="sm" onClick={onTakeOther}>
            {save.useOther}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onDeleteOther}>
            {save.deleteOther}
          </Button>
        </Notice>
      )}
    </>
  );
}

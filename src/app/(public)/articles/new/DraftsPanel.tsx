'use client';

import { useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Trash2, Plus } from 'lucide-react';
import Button from '@/components/ui/Button';
import Link from '@/components/ui/Link';
import { ARTICLE_COPY, UNTITLED_ARTICLE } from '@/config/articles';
import { ROUTES } from '@/config/routes';
import type { LocalArticleDraft } from '@/services/articles/local-drafts';
import { formatRelativeTime } from '@/utils/dates';
import type { AccountDrafts } from './useAccountDrafts';

type Deleting = { from: 'current' | 'device' | 'account'; id: string; title: string };
type Outcome = boolean | Promise<boolean>;

const nameOf = (title: string | undefined) => title?.trim() || UNTITLED_ARTICLE;

/**
 * Every draft of this writer: those on the account, and those this device
 * could not send there yet. Recovery is explicit because old storage has no owner.
 */
export default function DraftsPanel({
  restored,
  otherDrafts,
  accountDrafts,
  currentId,
  onDiscard,
  onLoad,
  onDelete,
  onNew,
  hasOlderDrafts,
  onRecover,
  currentTitle,
  hasCurrentDraft,
}: {
  restored: boolean;
  /** On this device only. */
  otherDrafts: LocalArticleDraft[];
  accountDrafts?: AccountDrafts;
  /** The draft in the editor, which is not one of the others. */
  currentId?: string;
  onDiscard: () => Outcome;
  onLoad: (draft: LocalArticleDraft) => boolean;
  onDelete: (id: string) => Outcome;
  onNew: () => boolean;
  hasOlderDrafts: boolean;
  onRecover: () => void;
  currentTitle?: string;
  hasCurrentDraft?: boolean;
}) {
  const newDraftRef = useRef<HTMLButtonElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [deleting, setDeleting] = useState<Deleting | null>(null);

  const ask = (trigger: HTMLButtonElement, draft: Deleting) => {
    triggerRef.current = trigger;
    setDeleteFailed(false);
    setDeleting(draft);
  };
  const finish = (deleted: boolean) => {
    if (deleted) {
      setDeleting(null);
    } else {
      setDeleteFailed(true);
    }
  };
  const remove = () => {
    if (!deleting) {
      return;
    }
    const outcome =
      deleting.from === 'current'
        ? onDiscard()
        : deleting.from === 'device'
          ? onDelete(deleting.id)
          : (accountDrafts?.remove(deleting.id) ?? false);
    if (typeof outcome === 'boolean') {
      finish(outcome);
    } else {
      void outcome.catch(() => false).then(finish);
    }
  };

  // A draft with newer words on this device is listed once, as those words.
  const onDevice = new Set(otherDrafts.map(draft => draft.article?.id));
  const others = [
    ...otherDrafts.map(draft => ({
      from: 'device' as const,
      id: draft.id,
      title: nameOf(draft.title),
      when: `${formatRelativeTime(new Date(draft.updatedAt))}, ${ARTICLE_COPY.drafts.deviceOnly}`,
      open: () => {
        if (onLoad(draft)) {
          setLibraryOpen(false);
        }
      },
      // Changes to an article its readers have go on where that article is edited.
      href: draft.article?.published ? ROUTES.ARTICLE_EDIT(draft.article.slug) : undefined,
    })),
    ...(accountDrafts?.drafts ?? [])
      .filter(draft => draft.id !== currentId && !onDevice.has(draft.id))
      .map(draft => ({
        from: 'account' as const,
        id: draft.id,
        title: nameOf(draft.title),
        when: formatRelativeTime(new Date(draft.updatedAt)),
        open: undefined,
        href: ROUTES.ARTICLE_EDIT(draft.slug),
      })),
  ];
  const lineClass =
    'block min-h-11 min-w-0 flex-1 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          accountDrafts?.refresh();
          setLibraryOpen(true);
        }}
      >
        Drafts
      </Button>
      <Dialog open={libraryOpen} onOpenChange={setLibraryOpen}>
        <DialogContent className="[&_button]:min-h-11 [&_button]:min-w-11">
          <DialogHeader>
            <DialogTitle>Your drafts</DialogTitle>
            <DialogDescription>{ARTICLE_COPY.drafts.where}</DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] space-y-3 overflow-y-auto">
            <Button
              ref={newDraftRef}
              type="button"
              variant="outline"
              onClick={() => {
                if (onNew()) {
                  setLibraryOpen(false);
                }
              }}
            >
              <Plus className="h-4 w-4" aria-hidden /> New draft
            </Button>
            <p className="text-sm text-fg-secondary [overflow-wrap:anywhere]">
              Current draft: {nameOf(currentTitle)}
            </p>
            <Button type="button" variant="ghost" onClick={() => setLibraryOpen(false)}>
              Return to editor
            </Button>
            {(hasCurrentDraft ?? restored) && (
              <Button
                type="button"
                variant="ghost"
                onClick={event =>
                  ask(event.currentTarget, { from: 'current', id: '', title: 'current draft' })
                }
              >
                Discard current draft
              </Button>
            )}
            {accountDrafts?.failed && (
              <p role="alert" className="text-sm text-status-negative">
                {ARTICLE_COPY.drafts.unread}
              </p>
            )}
            {others.length > 0 && (
              <ul className="divide-y divide-subtle">
                {others.map(({ from, id, title, when, open, href }) => {
                  const line = (
                    <>
                      <span className="block break-words text-sm text-fg-primary">{title}</span>
                      <span className="text-xs text-fg-tertiary">{when}</span>
                    </>
                  );
                  return (
                    <li key={id} className="flex items-center gap-2 py-2">
                      {href ? (
                        <Link href={href} className={lineClass}>
                          {line}
                        </Link>
                      ) : (
                        <button type="button" onClick={open} className={lineClass}>
                          {line}
                        </button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-11 w-11 shrink-0 px-0"
                        aria-label={`Delete draft: ${title}`}
                        onClick={event => ask(event.currentTarget, { from, id, title })}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
            {hasOlderDrafts && (
              <details>
                <summary className="min-h-11 cursor-pointer py-3 text-sm text-fg-secondary">
                  Recover older device drafts
                </summary>
                <p className="mb-2 text-sm text-fg-secondary">
                  Older drafts have no account owner. Recover them into this account only if they
                  belong to you.
                </p>
                <Button type="button" variant="outline" onClick={onRecover}>
                  These are my drafts — recover
                </Button>
              </details>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={deleting !== null}
        onOpenChange={open => {
          if (!open) {
            setDeleting(null);
          }
        }}
      >
        <DialogContent
          className="[&_button]:min-h-11 [&_button]:min-w-11"
          onCloseAutoFocus={event => {
            event.preventDefault();
            (triggerRef.current?.isConnected ? triggerRef.current : newDraftRef.current)?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle className="pr-10 [overflow-wrap:anywhere]">
              Delete {deleting?.title}?
            </DialogTitle>
            <DialogDescription>This deletes the draft. It cannot be undone.</DialogDescription>
          </DialogHeader>
          {deleteFailed && (
            <p role="alert" className="text-sm text-status-negative">
              Could not delete this draft. Your writing is still here. Try again.
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleting(null)}>
              Keep draft
            </Button>
            <Button type="button" variant="danger" onClick={remove}>
              Delete draft
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

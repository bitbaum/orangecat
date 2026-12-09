'use client';

import { useCallback, useState } from 'react';
import Link from '@/components/ui/Link';
import { Loader2, MessageSquare } from 'lucide-react';
import { PostCard } from '@/components/timeline/PostCard';
import TimelineComposer from '@/components/timeline/TimelineComposer';
import { useAuth } from '@/hooks/useAuth';
import { usePostThread } from '@/hooks/usePostThread';
import { ROUTES } from '@/config/routes';
import type { TimelineDisplayEvent } from '@/types/timeline';

/**
 * The conversation under an article. Starts as a lightweight inline reply bar
 * that expands into the composer on tap, with clean vertical thread rails for
 * nested replies so discussion feels effortless to read and join.
 */
export default function ArticleDiscussion({
  articleId,
  authorName,
  articlePath,
}: {
  articleId: string;
  authorName: string;
  /** Where sign-in returns the reader: this article's comments, not the index. */
  articlePath: string;
}) {
  const { user } = useAuth();
  const [composerOpen, setComposerOpen] = useState(false);
  const {
    replies,
    isLoading,
    error,
    handlePostUpdate,
    handleReplyCreated,
    handleNestedReplyCreated,
    handleReplyDeleted,
  } = usePostThread(articleId);

  const renderReplies = useCallback(
    (items: TimelineDisplayEvent[], depth = 0): React.ReactNode =>
      items.map(reply => (
        <div
          key={reply.id}
          className={
            depth === 0
              ? 'border-b border-subtle py-1 last:border-b-0'
              : 'ml-5 border-l-2 border-subtle pl-4'
          }
        >
          <PostCard
            event={reply}
            onUpdate={updates => handlePostUpdate(reply.id, updates)}
            onReplyCreated={newReply => handleNestedReplyCreated(reply.id, newReply)}
            onDelete={() => handleReplyDeleted(reply.id)}
            compact
          />
          {reply.replies && reply.replies.length > 0 && renderReplies(reply.replies, depth + 1)}
        </div>
      )),
    [handleNestedReplyCreated, handlePostUpdate, handleReplyDeleted]
  );

  const count = replies.length;

  return (
    <section aria-labelledby="discussion-heading" className="mt-12 border-t border-subtle pt-8">
      <div className="flex items-center justify-between gap-3">
        <h2 id="discussion-heading" className="text-xl font-semibold text-fg-primary">
          {isLoading
            ? 'Discussion'
            : count === 0
              ? 'Discussion'
              : `${count} ${count === 1 ? 'comment' : 'comments'}`}
        </h2>
        {user && !composerOpen && (
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-default bg-surface-page px-3.5 text-sm font-medium text-fg-primary transition-colors hover:bg-surface-raised"
          >
            <MessageSquare className="h-4 w-4 text-fg-secondary" aria-hidden="true" />
            Add a comment
          </button>
        )}
      </div>
      {user ? (
        composerOpen ? (
          <div className="mt-4 rounded-lg border border-default bg-surface-page p-2">
            <TimelineComposer
              placeholder={`Reply to ${authorName}…`}
              buttonText="Comment"
              showBanner={false}
              onPostCreated={() => {
                handleReplyCreated();
                setComposerOpen(false);
              }}
              onCancel={() => setComposerOpen(false)}
              parentEventId={articleId}
              parentAuthorName={authorName}
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="mt-4 flex min-h-12 w-full items-center rounded-lg border border-subtle bg-surface-raised/25 px-4 text-left text-sm text-fg-tertiary transition-colors hover:border-default hover:text-fg-secondary"
          >
            Reply to {authorName}…
          </button>
        )
      ) : (
        <p className="mt-4 text-sm text-fg-secondary">
          <Link
            href={`${ROUTES.AUTH}?mode=login&from=${encodeURIComponent(`${articlePath}#discussion-heading`)}`}
            className="inline-flex min-h-11 items-center font-semibold text-fg-primary underline underline-offset-4"
          >
            Sign in
          </Link>{' '}
          to join the conversation.
        </p>
      )}
      {isLoading ? (
        <div className="flex items-center gap-2 py-6 text-sm text-fg-secondary">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading comments…
        </div>
      ) : error ? (
        <p role="alert" className="mt-4 text-sm text-status-negative">
          Comments could not be loaded. Reload the page to try again.
        </p>
      ) : (
        count > 0 && <div className="mt-6">{renderReplies(replies)}</div>
      )}
    </section>
  );
}

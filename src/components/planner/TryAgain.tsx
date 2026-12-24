'use client';

/** A read that failed says so, and offers the one thing to do about it. */
export function TryAgain({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p className="mb-0 text-sm text-status-negative">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-11 rounded-full border border-default px-4 text-sm text-fg-primary hover:bg-surface-raised"
      >
        Try again
      </button>
    </div>
  );
}

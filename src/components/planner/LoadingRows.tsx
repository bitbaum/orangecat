'use client';

/** The shape of what is coming, with the word for it: never an empty list. */
export function LoadingRows({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div role="status" className="space-y-2">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="h-14 animate-pulse rounded-2xl bg-surface-raised"
        />
      ))}
    </div>
  );
}

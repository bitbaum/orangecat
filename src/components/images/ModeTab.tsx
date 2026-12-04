import { cn } from '@/lib/utils';

/** One source tab of the image picker (Search / Generate / Upload). */
export function ModeTab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        'scroll-clear-header inline-flex min-h-8 pointer-coarse:min-h-11 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors',
        active
          ? 'border-default bg-surface-raised font-medium text-fg-primary'
          : 'border-subtle text-fg-secondary hover:border-default hover:text-fg-primary'
      )}
    >
      {children}
    </button>
  );
}

import { User } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface DefaultAvatarProps {
  size?: number;
  className?: string;
}

/**
 * Monochrome person fallback avatar (branding-design.md bans the retired
 * illustrated cat face). `size` sets a fixed inline size; omit it to size via
 * responsive `w-*` / `h-*` classes.
 */
export default function DefaultAvatar({ size, className = '' }: DefaultAvatarProps) {
  return (
    <div
      className={cn(
        'flex items-center justify-center rounded-full border border-default bg-surface-overlay text-fg-secondary',
        className
      )}
      style={size ? { width: size, height: size } : undefined}
    >
      <User
        className="h-[55%] w-[55%]"
        style={
          size ? { width: Math.round(size * 0.55), height: Math.round(size * 0.55) } : undefined
        }
        aria-hidden="true"
      />
    </div>
  );
}

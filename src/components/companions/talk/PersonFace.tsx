/**
 * A person's face on Catbot's list: a circle, as a bot is a rounded square
 * (CompanionFace). A group of people wears its first two, one over the other.
 */

import Image from 'next/image';
import DefaultAvatar from '@/components/ui/DefaultAvatar';

function One({ avatarUrl, size }: { avatarUrl: string | null; size: number }) {
  return avatarUrl ? (
    <Image
      src={avatarUrl}
      alt=""
      width={size}
      height={size}
      className="shrink-0 rounded-full object-cover"
      style={{ width: size, height: size }}
      unoptimized
    />
  ) : (
    <DefaultAvatar size={size} className="shrink-0" />
  );
}

export function PeopleFaces({
  faces,
  size = 48,
}: {
  faces: ReadonlyArray<{ name: string; avatarUrl: string | null }>;
  size?: number;
}) {
  const [a, b] = faces;
  if (!a || !b) {
    return <One avatarUrl={a?.avatarUrl ?? null} size={size} />;
  }
  const small = Math.round(size * 0.68);
  return (
    <span className="relative block shrink-0" style={{ width: size, height: size }}>
      <span className="absolute left-0 top-0">
        <One avatarUrl={a.avatarUrl} size={small} />
      </span>
      <span className="absolute bottom-0 right-0 rounded-full ring-2 ring-surface-page">
        <One avatarUrl={b.avatarUrl} size={small} />
      </span>
    </span>
  );
}

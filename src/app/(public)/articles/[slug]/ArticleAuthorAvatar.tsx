export function profileHref(username: string | undefined, id: string): string {
  return `/profiles/${username ?? id}`;
}

export function AuthorAvatar({
  url,
  name,
  size,
}: {
  url?: string;
  name: string;
  size: 'sm' | 'md';
}) {
  const cls = size === 'sm' ? 'h-9 w-9 text-xs' : 'h-11 w-11 text-sm';
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- avatar_url may live on any host
    <img src={url} alt="" className={`${cls} rounded-full border border-subtle object-cover`} />
  ) : (
    <span
      className={`flex ${cls} items-center justify-center rounded-full border border-subtle bg-surface-raised font-semibold text-fg-secondary`}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

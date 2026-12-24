import type { KeyRound } from 'lucide-react';

/** The two shapes the developer page is made of: a titled section and a piece of code. */
export function Snippet({ children, label }: { children: string; label: string }) {
  return (
    <figure className="mt-3">
      <figcaption className="mb-1 text-xs font-medium uppercase tracking-caps text-fg-tertiary">
        {label}
      </figcaption>
      {/* Focusable, so a keyboard can scroll a line that runs past the box. */}
      <pre
        tabIndex={0}
        className="overflow-x-auto rounded-lg border border-subtle bg-surface-raised p-4 text-xs leading-relaxed text-fg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fg-primary"
      >
        <code>{children}</code>
      </pre>
    </figure>
  );
}

export function Section({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof KeyRound;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-10">
      <div className="mb-5 flex items-center gap-3">
        <div className="rounded-lg border border-subtle bg-surface-raised p-2">
          <Icon className="h-5 w-5 text-fg-secondary" />
        </div>
        <h2 className="text-2xl font-semibold text-fg-primary">{title}</h2>
      </div>
      <div className="space-y-4 rounded-lg border border-default bg-surface-base p-6 text-fg-secondary leading-relaxed">
        {children}
      </div>
    </section>
  );
}

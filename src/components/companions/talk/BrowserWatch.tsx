/**
 * Under a thread in which the bot's browser is open: the way to watch it
 * work and to take the wheel. The live view is Loki's (its Terminal &
 * Browser page), where the browser runs: a page can show anything typed into
 * it, so Loki shows it only to the signed-in person, on its own address,
 * and never inside another site.
 */

import { ArrowUpRight, MonitorPlay } from 'lucide-react';
import { COMPANION_COPY } from '@/config/companions';
import { LOKI_PAGES, lokiPageUrl } from '@/config/ecosystem';

export function BrowserWatch({ name }: { name: string }) {
  const copy = COMPANION_COPY.talk.browser;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-subtle bg-surface-raised p-3 text-sm text-fg-primary">
      <MonitorPlay className="h-5 w-5 shrink-0 text-fg-secondary" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        {copy.open(name)} <span className="text-fg-secondary">{copy.where}</span>
      </span>
      <a
        href={lokiPageUrl(LOKI_PAGES.botBrowser)}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-[44px] shrink-0 items-center gap-1 font-medium underline underline-offset-4"
      >
        {copy.watch}
        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
      </a>
    </div>
  );
}

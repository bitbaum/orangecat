import type { Metadata } from 'next';
import Link from '@/components/ui/Link';
import { PUBLIC_PAGE_WIDTH, PublicPageHeader } from '@/components/layout/PublicPageHeader';
import { CATBOT_DESKTOP_COPY, CATBOT_DOWNLOADS } from '@/config/catbot-desktop';
import { ROUTES } from '@/config/routes';

export const metadata: Metadata = {
  title: CATBOT_DESKTOP_COPY.title,
  description: CATBOT_DESKTOP_COPY.lede,
};

/**
 * Where Catbot is downloaded as an app for a computer. Public on purpose: a
 * person decides to install before they sign in. The files are the newest
 * release's (config/catbot-desktop.ts).
 */
export default function DownloadPage() {
  const copy = CATBOT_DESKTOP_COPY;
  return (
    <div className="min-h-screen bg-surface-page pb-16">
      <div className={PUBLIC_PAGE_WIDTH.reading}>
        <PublicPageHeader align="start" title={copy.title} lede={copy.lede} />
        <ul className="m-0 list-none divide-y divide-border-subtle p-0">
          {CATBOT_DOWNLOADS.map(d => (
            <li key={d.id} className="py-6">
              <h2 className="mb-3 text-lg font-semibold text-fg-primary">{d.system}</h2>
              <div className="mb-3 flex flex-wrap gap-3">
                {d.files.map((f, i) => (
                  <a
                    key={f.href}
                    href={f.href}
                    className={
                      i === 0
                        ? 'inline-flex min-h-11 items-center rounded-full bg-fg-primary px-5 text-base font-medium text-fg-inverted'
                        : 'inline-flex min-h-11 items-center rounded-full bg-surface-raised px-5 text-base font-medium text-fg-primary'
                    }
                  >
                    {f.label}
                  </a>
                ))}
              </div>
              <p className="mb-0 text-base text-fg-secondary">{d.then}</p>
            </li>
          ))}
          <li className="py-6">
            <h2 className="mb-3 text-lg font-semibold text-fg-primary">{copy.phoneTitle}</h2>
            <p className="mb-3 text-base text-fg-secondary">{copy.phone}</p>
            <Link
              href={ROUTES.AI_ASSISTANTS.TALK}
              className="inline-flex min-h-11 items-center rounded-full bg-surface-raised px-5 text-base font-medium text-fg-primary"
            >
              {copy.openInBrowser}
            </Link>
          </li>
        </ul>
        <p className="mb-0 mt-6 text-sm text-fg-tertiary">
          {copy.same} {copy.source}
        </p>
      </div>
    </div>
  );
}

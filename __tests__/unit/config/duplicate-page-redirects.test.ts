/**
 * One page per subject. /company/about, /technology, /donations and
 * /onboarding each served the same page as another URL (found by a walk of
 * orangecat.ch on 2026-12-07). The second URL is a permanent redirect in
 * next.config.js, and no page file is left behind to answer it instead.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require_ = createRequire(__filename);
const ROOT = process.cwd();

const DUPLICATES: Array<[from: string, to: string, pageFile: string]> = [
  ['/company/about', '/about', 'src/app/(public)/company/about/page.tsx'],
  ['/technology', '/docs', 'src/app/(public)/technology/page.tsx'],
  ['/donations', '/support', 'src/app/(public)/donations/page.tsx'],
  ['/onboarding', '/onboarding/intelligent', 'src/app/onboarding/page.tsx'],
];

describe('duplicate pages redirect to the one that stays', async () => {
  const config = require_(join(ROOT, 'next.config.js')) as {
    redirects: () => Promise<Array<{ source: string; destination: string; permanent: boolean }>>;
  };
  const redirects = await config.redirects();

  it.each(DUPLICATES)('%s is a permanent redirect to %s', (from, to) => {
    expect(redirects).toContainEqual({ source: from, destination: to, permanent: true });
  });

  it.each(DUPLICATES)('%s has no page file left to answer it', (_from, _to, pageFile) => {
    expect(existsSync(join(ROOT, pageFile))).toBe(false);
  });
});

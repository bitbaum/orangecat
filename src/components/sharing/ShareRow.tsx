'use client';

import { ShareRow as BipShareRow, type ShareRowProps } from '@bitbaum/bip-kit/react';
import '@bitbaum/bip-kit/styles.css';
import '@/lib/longform/longform.css';

/**
 * The one way anything on OrangeCat is spread — a wall post, an article, a
 * profile, a project, any entity: `ShareRow` from `@bitbaum/bip-kit/react`
 * (the cross-post first, the device sheet, "Copy link", every service). The behaviour and layout are the package's;
 * this file only loads its stylesheet and OrangeCat's token mapping
 * (`longform.css`), which draws the row monochrome in OrangeCat's ink.
 *
 * Content that is not public passes `audience="restricted"`: outside services
 * would show a dead link, so the row keeps the cross-post and "Copy link" and
 * says who can open it.
 */
/**
 * `text`: the words beside the link on X, Bluesky, WhatsApp and Telegram
 * (bip-kit 0.10). On an older bip-kit it is passed through and ignored, and
 * those services take `title` as before.
 */
export function ShareRow({
  className,
  ...row
}: ShareRowProps & { className?: string; text?: string }) {
  return (
    <div className={className ? `oc-share ${className}` : 'oc-share'}>
      <BipShareRow {...row} />
    </div>
  );
}

export type { CrossPost, ShareRowProps } from '@bitbaum/bip-kit/react';

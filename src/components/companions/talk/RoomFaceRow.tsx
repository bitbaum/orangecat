'use client';

/**
 * The row in a group chat's details that gives it a picture of its own: a
 * disc, an upload or one made from words, as for a bot, or back to its
 * members' faces. Opens inline under the row, like every other setting in the
 * sheet.
 */

import { useState } from 'react';
import { parseFaceUrl } from '@/config/companion-avatars';
import { COMPANION_COPY } from '@/config/companions';
import Button from '@/components/ui/Button';
import { Face } from './CompanionFace';
import { PicturePicker } from './PicturePicker';
import { previewUrl, type PictureChoice } from './picture-choice';
import { DetailRow } from './TalkDetailsSheet';

/** The choice a stored URL stands for, so the sheet opens on it. */
export function choiceOf(url: string | null): PictureChoice | null {
  if (!url) {
    return null;
  }
  const disc = parseFaceUrl(url)?.disc;
  return disc ? { disc } : { url };
}

export function RoomFaceRow({
  title,
  avatarUrl,
  onSet,
}: {
  title: string;
  avatarUrl: string | null;
  /** Resolves true when the server took it. */
  onSet: (face: PictureChoice | null) => Promise<boolean>;
}) {
  const copy = COMPANION_COPY.talk.room.face;
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<PictureChoice | null>(() => choiceOf(avatarUrl));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function apply(face: PictureChoice | null) {
    setBusy(true);
    setFailed(false);
    const ok = await onSet(face).catch(() => false);
    setBusy(false);
    if (ok) {
      setOpen(false);
    } else {
      setFailed(true);
    }
  }

  return (
    <>
      <DetailRow onClick={() => setOpen(v => !v)}>{copy.row}</DetailRow>
      {open && (
        <div className="flex flex-col gap-4 px-4 pb-3">
          <div className="flex justify-center">
            <Face name={title} avatarUrl={previewUrl(choice)} size={96} />
          </div>
          <PicturePicker name={title} value={choice} onChange={setChoice} />
          {failed && <p className="mb-0 text-sm text-status-negative">{copy.failed}</p>}
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="primary"
              size="sm"
              // A group without a picture wears its members' faces: nothing
              // to save until one is picked.
              disabled={busy || !choice}
              onClick={() => void apply(choice)}
            >
              {busy ? copy.saving : copy.save}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || !avatarUrl}
              onClick={() => void apply(null)}
            >
              {copy.reset}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

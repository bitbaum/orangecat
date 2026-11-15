'use client';

/**
 * The row in a bot's details that changes its picture (owner only): the same
 * three tabs as a new bot, saved by itself so nothing else about the bot moves.
 */

import { useState } from 'react';
import { API_ROUTES } from '@/config/api-routes';
import { COMPANION_COPY } from '@/config/companions';
import Button from '@/components/ui/Button';
import { Face } from './CompanionFace';
import { PicturePicker } from './PicturePicker';
import { previewUrl, type PictureChoice } from './picture-choice';
import { choiceOf } from './RoomFaceRow';
import { DetailRow } from './TalkDetailsSheet';

export function BotPictureRow({
  id,
  name,
  avatarUrl,
  onSaved,
}: {
  id: string;
  name: string;
  avatarUrl: string | null;
  onSaved: () => void;
}) {
  const copy = COMPANION_COPY.talk.picture;
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<PictureChoice | null>(() => choiceOf(avatarUrl));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function save() {
    setBusy(true);
    setFailed(false);
    const ok = await fetch(API_ROUTES.AI_ASSISTANTS.PICTURE(id), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ picture: choice }),
    })
      .then(r => r.ok)
      .catch(() => false);
    setBusy(false);
    if (ok) {
      setOpen(false);
      onSaved();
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
            <Face name={name} avatarUrl={previewUrl(choice)} size={96} />
          </div>
          <PicturePicker name={name} value={choice} onChange={setChoice} />
          {failed && <p className="mb-0 text-sm text-status-negative">{copy.saveFailed}</p>}
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={busy}
            onClick={() => void save()}
          >
            {busy ? copy.saving : copy.save}
          </Button>
        </div>
      )}
    </>
  );
}

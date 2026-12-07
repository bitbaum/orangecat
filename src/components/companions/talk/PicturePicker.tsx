'use client';

/**
 * Choosing a bot's (or a group chat's) picture: three tabs.
 *
 *   Generated  the disc its name draws, and seven more; Shuffle for others
 *   Upload     a picture of the person's own, into our storage
 *   Describe   a picture made from words with the person's own AI key, as in
 *              the Studio; without a key the tab says so and offers Upload
 *
 * Whatever is chosen is shown in the rounded square, so it still reads as a
 * bot beside people. The parent saves the choice.
 */

import { useEffect, useRef, useState } from 'react';
import { Loader2, Shuffle, Upload } from 'lucide-react';
import { newDiscToken } from '@/config/companion-avatars';
import { COMPANION_COPY } from '@/config/companions';
import Button from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { useAuth } from '@/hooks/useAuth';
import { fetchImageGenCapability, generateImage } from '@/services/images/generate-client';
import {
  IMAGE_UPLOAD_ACCEPT,
  IMAGE_UPLOAD_FORMATS_LABEL,
  uploadUserImage,
} from '@/services/images/upload';
import { Face } from './CompanionFace';
import { previewUrl, sameChoice, type PictureChoice } from './picture-choice';

type Tab = 'generated' | 'upload' | 'describe';
const VARIATIONS = 7;

const fresh = () => Array.from({ length: VARIATIONS }, newDiscToken);

export function PicturePicker({
  name,
  value,
  onChange,
}: {
  /** Whose picture: its name draws the default disc and the initial. */
  name: string;
  /** null = the disc its name draws. */
  value: PictureChoice | null;
  onChange: (choice: PictureChoice | null) => void;
}) {
  const copy = COMPANION_COPY.talk.picture;
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>(value && 'url' in value ? 'upload' : 'generated');
  // Drawn once mounted, never during render: the sheet holding this picker is
  // server-rendered (closed) with the talk home, and random discs drawn on
  // both sides hydrated as different SVGs — React #418 on /companions/talk.
  const [tokens, setTokens] = useState<string[]>([]);
  useEffect(() => setTokens(fresh()), []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [canGenerate, setCanGenerate] = useState<boolean | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (tab === 'describe' && canGenerate === null) {
      void fetchImageGenCapability().then(c => setCanGenerate(c.canGenerate));
    }
  }, [tab, canGenerate]);

  async function upload(file: File) {
    if (!user?.id) {
      return;
    }
    setBusy(true);
    setError(null);
    const res = await uploadUserImage(user.id, file, 'bot-picture').catch(() => null);
    setBusy(false);
    if (res?.success && res.url) {
      onChange({ url: res.url });
    } else {
      setError(res?.error || copy.failed);
    }
  }

  async function describe() {
    if (!prompt.trim()) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const made = await generateImage(prompt.trim());
      onChange({ url: made.url });
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.failed);
    } finally {
      setBusy(false);
    }
  }

  const option = (choice: PictureChoice | null, label: string) => {
    const on = sameChoice(value, choice);
    return (
      <button
        key={choice && 'disc' in choice ? choice.disc : 'own'}
        type="button"
        role="radio"
        aria-checked={on}
        aria-label={label}
        title={label}
        onClick={() => onChange(choice)}
        className={`flex items-center justify-center rounded-2xl p-1.5 ${
          on ? 'ring-2 ring-fg-primary' : 'hover:bg-surface-hover'
        }`}
      >
        <Face name={name || '?'} avatarUrl={previewUrl(choice)} size={56} />
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" className="flex gap-1 rounded-xl bg-surface-raised p-1">
        {(Object.keys(copy.tabs) as Tab[]).map(t => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => {
              setTab(t);
              setError(null);
            }}
            className={`min-h-11 flex-1 rounded-lg px-2 text-sm ${
              tab === t
                ? 'bg-surface-base font-semibold text-fg-primary shadow-sm'
                : 'text-fg-secondary'
            }`}
          >
            {copy.tabs[t]}
          </button>
        ))}
      </div>

      {tab === 'generated' && (
        <>
          <div role="radiogroup" aria-label={copy.choose} className="grid grid-cols-4 gap-2">
            {option(null, copy.own)}
            {tokens.map((t, i) => option({ disc: t }, copy.variation(i + 1)))}
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => setTokens(fresh())}>
            <Shuffle className="mr-2 h-4 w-4" aria-hidden="true" />
            {copy.shuffle}
          </Button>
        </>
      )}

      {tab === 'upload' && (
        <div className="flex flex-col items-center gap-3">
          {value && 'url' in value && <Face name={name || '?'} avatarUrl={value.url} size={96} />}
          <input
            ref={fileRef}
            id="bot-picture-upload"
            type="file"
            accept={IMAGE_UPLOAD_ACCEPT}
            className="hidden"
            onChange={e => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) {
                void upload(file);
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={busy || !user?.id}
            onClick={() => fileRef.current?.click()}
          >
            {busy ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
            )}
            {busy ? copy.uploading : copy.tabs.upload}
          </Button>
          <p className="mb-0 text-center text-sm text-fg-secondary">
            {copy.uploadHint(IMAGE_UPLOAD_FORMATS_LABEL)}
          </p>
        </div>
      )}

      {tab === 'describe' &&
        (canGenerate === false ? (
          <div className="flex flex-col items-start gap-3">
            <p className="mb-0 text-sm text-fg-secondary">{copy.describeNoKey}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => setTab('upload')}>
              {copy.tabs.upload}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {value && 'url' in value && (
              <div className="flex justify-center">
                <Face name={name || '?'} avatarUrl={value.url} size={96} />
              </div>
            )}
            <Textarea
              id="bot-picture-prompt"
              aria-label={copy.tabs.describe}
              value={prompt}
              onValueChange={setPrompt}
              placeholder={copy.describePlaceholder}
              rows={3}
              maxLength={500}
            />
            <p className="mb-0 text-sm text-fg-secondary">{copy.describeHint}</p>
            <Button
              type="button"
              variant="primary"
              disabled={busy || !prompt.trim() || canGenerate === null}
              onClick={() => void describe()}
            >
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              {busy ? copy.making : copy.describe}
            </Button>
          </div>
        ))}

      {error && <p className="mb-0 text-sm text-status-negative">{error}</p>}
    </div>
  );
}

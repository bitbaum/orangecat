'use client';

import { useCallback, useState } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiErrorMessage } from '@/lib/api/errorMessage';
import ImageSuggestPicker from '@/components/images/ImageSuggestPicker';
import { uploadUserImage } from '@/services/images/upload';
import { MAX_POST_IMAGES, toPostImageMeta, type PostImageMeta } from '@/types/timeline';
import type { StockImage } from '@/services/images/types';
import { TIMELINE_SURFACE } from '@/config/timeline';
import { cn } from '@/lib/utils';

/**
 * Multi-image attachment (up to 4 photos) for the wall post composer:
 * picker toggle state, paste-upload flow, chip, grid preview, and picker panel.
 */
export function useComposerImage({
  userId,
  addImage,
  imageCount,
}: {
  userId: string | undefined;
  addImage: (image: PostImageMeta) => void;
  imageCount: number;
}) {
  const [showPicker, setShowPicker] = useState(false);
  const [isPasting, setIsPasting] = useState(false);

  const handlePick = useCallback(
    (img: StockImage) => {
      addImage(toPostImageMeta(img));
      setShowPicker(false);
    },
    [addImage]
  );

  const handlePasteFiles = useCallback(
    async (files: File[]) => {
      const remaining = MAX_POST_IMAGES - imageCount;
      if (!userId || isPasting || remaining <= 0) {
        return;
      }
      const batch = files.slice(0, remaining);
      if (batch.length === 0) {
        return;
      }
      setIsPasting(true);
      for (const file of batch) {
        const result = await uploadUserImage(userId, file, 'post-image');
        if (result.success && result.url) {
          addImage(
            toPostImageMeta({
              fullUrl: result.url,
              title: file.name.replace(/\.[^.]+$/, ''),
              creator: null,
              license: '',
              sourceUrl: null,
            })
          );
        } else {
          toast.error(apiErrorMessage(result, 'Could not attach that image.'));
        }
      }
      setIsPasting(false);
    },
    [userId, addImage, imageCount, isPasting]
  );

  return {
    showPicker,
    isPasting,
    togglePicker: () => setShowPicker(v => !v),
    closePicker: () => setShowPicker(false),
    handlePick,
    handlePasteFiles,
  };
}

export function ComposerImageChip({
  active,
  disabled,
  count = 0,
  onToggle,
}: {
  active: boolean;
  disabled: boolean;
  count?: number;
  onToggle: () => void;
}) {
  const atLimit = count >= MAX_POST_IMAGES;
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled || (atLimit && !active)}
      className={cn(TIMELINE_SURFACE.chip, active && TIMELINE_SURFACE.chipActive, 'gap-1.5')}
      title={
        atLimit
          ? `Up to ${MAX_POST_IMAGES} images per post`
          : 'Add an image — search free photos, generate, or upload'
      }
      aria-expanded={active}
    >
      <ImagePlus className="h-4 w-4" />
      {count > 0 ? `Images (${count}/${MAX_POST_IMAGES})` : 'Image'}
    </button>
  );
}

export function ComposerImageAttachment({
  images,
  isPasting,
  showPicker,
  content,
  disabled,
  onPick,
  onRemove,
  onClosePicker,
}: {
  images: PostImageMeta[];
  isPasting: boolean;
  showPicker: boolean;
  content: string;
  disabled: boolean;
  onPick: (img: StockImage) => void;
  onRemove: (index: number) => void;
  onClosePicker: () => void;
}) {
  return (
    <>
      {isPasting && (
        <div className="mt-3 inline-flex items-center gap-1.5 text-xs text-fg-tertiary">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Adding photo…
        </div>
      )}

      {images.length > 0 && (
        <div
          className={cn(
            'mt-3 grid gap-2',
            images.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
          )}
        >
          {images.map((img, idx) => (
            <div key={`${img.url}-${idx}`} className="relative overflow-hidden rounded-lg border border-subtle">
              {/* eslint-disable-next-line @next/next/no-img-element -- external or uploaded host */}
              <img
                src={img.url}
                alt={img.alt}
                className={cn(
                  'w-full object-cover',
                  images.length === 1 ? 'max-h-64' : 'aspect-[4/3]'
                )}
              />
              <button
                type="button"
                onClick={() => onRemove(idx)}
                disabled={disabled}
                aria-label={`Remove image ${idx + 1}`}
                className="absolute right-2 top-2 flex min-h-11 min-w-11 items-center justify-center rounded-full border border-subtle bg-surface-base/90 p-1 text-fg-primary transition-colors hover:bg-surface-base"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {showPicker && images.length < MAX_POST_IMAGES && (
        <div className="mt-3">
          <ImageSuggestPicker
            title=""
            body={content}
            heading={images.length > 0 ? 'Add another image' : 'Add an image'}
            onPick={onPick}
            onClose={onClosePicker}
          />
        </div>
      )}
    </>
  );
}

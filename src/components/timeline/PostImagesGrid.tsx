'use client';

import type { PostImageMeta } from '@/types/timeline';

/** Renders 1 photo as a full figure or 2–4 photos in an X-style responsive grid. */
export default function PostImagesGrid({ images }: { images: PostImageMeta[] }) {
  if (images.length === 0) {
    return null;
  }

  if (images.length === 1) {
    const [img] = images;
    return (
      <figure className="mt-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- external or uploaded host */}
        <img
          src={img.url}
          alt={img.alt || ''}
          loading="lazy"
          className="max-h-[28rem] w-auto max-w-full rounded-lg border border-subtle object-contain"
        />
        {(img.credit || img.license) && (
          <figcaption className="mt-1 text-xs text-fg-tertiary">
            {[img.credit, img.license?.toUpperCase()].filter(Boolean).join(' · ')}
          </figcaption>
        )}
      </figure>
    );
  }

  return (
    <div className="mt-3 grid grid-cols-2 gap-1.5 overflow-hidden rounded-lg">
      {images.map((img, idx) => (
        // eslint-disable-next-line @next/next/no-img-element -- external or uploaded host
        <img
          key={`${img.url}-${idx}`}
          src={img.url}
          alt={img.alt || ''}
          loading="lazy"
          className={
            images.length === 3 && idx === 0
              ? 'col-span-2 max-h-72 w-full rounded-md border border-subtle object-cover'
              : 'aspect-[4/3] w-full rounded-md border border-subtle object-cover'
          }
        />
      ))}
    </div>
  );
}

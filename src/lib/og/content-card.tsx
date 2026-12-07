/**
 * Shared share-card layout for long-form content (blog posts + articles).
 *
 * One layout, two thin routes — a reader scrolling a feed should see blog
 * posts and community articles as cards from the same product. Satori/next-og
 * only understands inline styles, so tokens come from OG_COLOR (the OG-side
 * SSOT that mirrors globals.css).
 *
 * What a card in someone's X or WhatsApp feed has to do is make a stranger
 * want to read it. The first version was a kicker, the title and a date on a
 * black plate with half the canvas empty (orangecat.ch, 2026-11-15). Now it
 * says what the piece is about (the dek), who wrote it (face and name), and
 * — when the piece has a cover picture — shows the picture beside the words.
 */

import { ImageResponse } from 'next/og';
import { APP_NAME, APP_KICKER } from '@/config/brand';
import { OG_SIZE, OG_COLOR, BrandFooter, BrandMarkSvg } from '@/lib/og/branding';
import { cardAsShareJpeg } from '@/lib/og/share-photo';

export interface ContentCardProps {
  /** Small uppercase label above the title, e.g. "Blog" or "Article". */
  kicker: string;
  title: string;
  /** The one or two lines under the title that say what the piece argues. */
  dek?: string | null;
  /** Meta line: date, read time, author. */
  meta: string[];
  tags?: string[];
  /** The author's face, a data URI from loadCardImage() (or null: initial). */
  bylineFace?: string | null;
  /** The author's name, printed beside the face. */
  bylineName?: string | null;
  /** The cover picture, a data URI from loadCardImage(), or null. */
  cover?: string | null;
}

const COVER_WIDTH = 440;

/** Long headlines shrink rather than overflow the fixed canvas. */
export function contentTitleSize(title: string, narrow: boolean): number {
  const n = title.length;
  if (narrow) {
    return n > 70 ? 40 : n > 45 ? 48 : 56;
  }
  return n > 70 ? 48 : n > 45 ? 56 : 64;
}

/** A dek fits two lines on the card: cut on a word, never mid-word. */
export function clipDek(dek: string | null | undefined, max = 150): string {
  const text = (dek ?? '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) {
    return text;
  }
  return `${text
    .slice(0, max - 1)
    .replace(/\s+\S*$/, '')
    .replace(/[\s,;:—–-]+$/, '')}…`;
}

function Byline({
  face,
  name,
  meta,
}: {
  face?: string | null;
  name?: string | null;
  meta: string;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      {name &&
        (face ? (
          // eslint-disable-next-line @next/next/no-img-element -- Satori/ImageResponse renders plain elements only
          <img
            src={face}
            alt=""
            width={52}
            height={52}
            style={{ width: 52, height: 52, borderRadius: 26, objectFit: 'cover' }}
          />
        ) : (
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 52,
              height: 52,
              borderRadius: 26,
              background: OG_COLOR.glass,
              border: `1px solid ${OG_COLOR.border}`,
              fontSize: 24,
              fontWeight: 700,
            }}
          >
            {name.trim().charAt(0).toUpperCase()}
          </span>
        ))}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {name && <span style={{ display: 'flex', fontSize: 26, fontWeight: 600 }}>{name}</span>}
        {meta && (
          <span style={{ display: 'flex', fontSize: 22, color: OG_COLOR.textMuted }}>{meta}</span>
        )}
      </div>
    </div>
  );
}

/** Render the 1200×630 share card as an ImageResponse (PNG). */
export async function contentCardResponse({
  kicker,
  title,
  dek = null,
  meta,
  tags = [],
  bylineFace = null,
  bylineName = null,
  cover = null,
}: ContentCardProps): Promise<Response> {
  const narrow = Boolean(cover);
  const line = clipDek(dek, narrow ? 120 : 150);
  // The byline carries the author; the meta line keeps what is left.
  const metaLine = meta.filter(m => m && m !== bylineName).join('  ·  ');

  const card = new ImageResponse(
    <div
      style={{
        display: 'flex',
        width: '100%',
        height: '100%',
        background: OG_COLOR.surface,
        fontFamily: 'system-ui, sans-serif',
        color: OG_COLOR.text,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          padding: 64,
          paddingRight: narrow ? 48 : 64,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, gap: 20 }}>
          <span
            style={{
              display: 'flex',
              fontSize: 22,
              fontWeight: 600,
              letterSpacing: 4,
              textTransform: 'uppercase',
              color: OG_COLOR.accent,
            }}
          >
            {kicker}
          </span>
          <span
            style={{
              display: 'flex',
              fontSize: contentTitleSize(title, narrow),
              fontWeight: 700,
              letterSpacing: '-0.02em',
              lineHeight: 1.1,
            }}
          >
            {title}
          </span>
          {line && (
            <span
              style={{
                display: 'flex',
                fontSize: 28,
                lineHeight: 1.35,
                color: OG_COLOR.textMuted,
              }}
            >
              {line}
            </span>
          )}
          {tags.length > 0 && !line && (
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              {tags.slice(0, 4).map(tag => (
                <span
                  key={tag}
                  style={{
                    display: 'flex',
                    fontSize: 20,
                    color: OG_COLOR.textMuted,
                    background: OG_COLOR.glass,
                    border: `1px solid ${OG_COLOR.border}`,
                    borderRadius: 999,
                    padding: '8px 20px',
                  }}
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
        {narrow ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingTop: 24,
              borderTop: `1px solid ${OG_COLOR.border}`,
            }}
          >
            <Byline face={bylineFace} name={bylineName} meta={metaLine} />
            <BrandMarkSvg size={40} />
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
            <Byline face={bylineFace} name={bylineName} meta={metaLine} />
            <BrandFooter wordmark={APP_NAME} tagline={APP_KICKER} />
          </div>
        )}
      </div>
      {cover && (
        // eslint-disable-next-line @next/next/no-img-element -- Satori/ImageResponse renders plain elements only
        <img
          src={cover}
          alt=""
          width={COVER_WIDTH}
          height={OG_SIZE.height}
          style={{ width: COVER_WIDTH, height: OG_SIZE.height, objectFit: 'cover' }}
        />
      )}
    </div>,
    { ...OG_SIZE, headers: { 'cache-control': 'public, max-age=3600, s-maxage=3600' } }
  );
  // A photo makes the PNG heavier than WhatsApp will show (894 KB measured);
  // text-only cards stay small PNGs.
  return cover ? cardAsShareJpeg(card, OG_COLOR.surface) : card;
}

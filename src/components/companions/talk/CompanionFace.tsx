'use client';

/**
 * A bot's face in the list, the header and the thread. A bot is a rounded
 * square, a person a circle, everywhere. Inside the square: its picture when
 * it has one (a product's mark, an upload, one made for it), otherwise its
 * rotorelief (config/companion-avatars.ts), with its initial in the disc's
 * eye. While the bot answers, the disc turns, as the Cat's rings do while it
 * thinks.
 *
 * A group chat wears the face its owner picked for it, otherwise the faces of
 * its first two members, one over the other.
 */

import Image from 'next/image';
import { useId } from 'react';
import {
  BOT_TILE_D,
  DISC_SCALE,
  INITIAL_MIN_SIZE,
  botFace,
  botInitials,
  eyeGeometry,
  eyePoint,
  parseFaceUrl,
} from '@/config/companion-avatars';

/** The rounded square, for pictures drawn as images (CSS can't take the path). */
const TILE_CLASS = 'rounded-[30%]';

export function Face({
  name,
  avatarUrl,
  size = 48,
  working = false,
  className = '',
}: {
  name: string;
  avatarUrl?: string | null;
  size?: number;
  /** The bot is answering: its disc turns. */
  working?: boolean;
  className?: string;
}) {
  const clipId = useId();
  const ours = parseFaceUrl(avatarUrl);
  if (avatarUrl && !ours) {
    return (
      <Image
        src={avatarUrl}
        alt=""
        width={size}
        height={size}
        className={`shrink-0 object-cover ${TILE_CLASS} ${className}`}
        style={{ width: size, height: size }}
        unoptimized
      />
    );
  }
  const { hue, disc } = botFace(ours?.disc ?? name);
  const initials = size >= INITIAL_MIN_SIZE ? botInitials(name) : '';
  const [ex, ey] = eyePoint(disc);
  const eye = initials ? eyeGeometry(initials) : null;
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={`shrink-0 ${className}`}
      aria-hidden="true"
      focusable="false"
      data-figure={disc.figure}
    >
      <clipPath id={clipId}>
        <path d={BOT_TILE_D} />
      </clipPath>
      <g clipPath={`url(#${clipId})`}>
        <rect width="100" height="100" fill={hue.ground} />
        <g className={working ? 'oc-disc-turn' : undefined} data-working={working || undefined}>
          <g
            transform={`translate(50 50) scale(${DISC_SCALE}) translate(-50 -50)${
              disc.mirror ? ' translate(100 0) scale(-1 1)' : ''
            }`}
          >
            {disc.shapes.map((s, i) =>
              s.paint === 'fill' ? (
                <path key={i} d={s.d} fill={hue.ink} fillRule="evenodd" />
              ) : (
                <path
                  key={i}
                  d={s.d}
                  fill="none"
                  stroke={hue.ink}
                  strokeWidth={s.strokeWidth ?? 2.4}
                />
              )
            )}
          </g>
        </g>
        {eye && (
          <>
            <circle cx={ex} cy={ey} r={eye.r} fill={hue.ground} />
            <text
              x={ex}
              y={ey}
              dy=".36em"
              textAnchor="middle"
              fontWeight={700}
              fontSize={eye.fontSize}
              fill={hue.ink}
              className="font-heading"
            >
              {initials}
            </text>
          </>
        )}
      </g>
    </svg>
  );
}

/** A group: its own face when it has one, else two members' faces, one over the other. */
export function GroupFaces({
  members,
  avatarUrl,
  size = 48,
}: {
  members: ReadonlyArray<{ name: string; avatarUrl?: string | null }>;
  /** The face the group was given; absent or null = its members' faces. */
  avatarUrl?: string | null;
  size?: number;
}) {
  const [a, b] = members;
  if (avatarUrl) {
    return <Face name="?" avatarUrl={avatarUrl} size={size} />;
  }
  const small = Math.round(size * 0.68);
  if (!a) {
    return <Face name="?" size={size} />;
  }
  if (!b) {
    return <Face name={a.name} avatarUrl={a.avatarUrl} size={size} />;
  }
  return (
    <span className="relative block shrink-0" style={{ width: size, height: size }}>
      <span className="absolute left-0 top-0">
        <Face name={a.name} avatarUrl={a.avatarUrl} size={small} />
      </span>
      <span className={`absolute bottom-0 right-0 ${TILE_CLASS} ring-2 ring-surface-page`}>
        <Face name={b.name} avatarUrl={b.avatarUrl} size={small} />
      </span>
    </span>
  );
}

/**
 * A bot's face — SSOT.
 *
 * Every bot is one more rotorelief in the Cat's family (OrangeCat's mark is a
 * Duchamp disc in a cat's head; Loki's is the coil): a disc of its own figure
 * and colour, in a rounded square. The shape says what it is: a person is a
 * circle, a bot a rounded square, everywhere. The disc says who: the figure
 * and colour come from a key, the bot's name unless its owner picked another
 * variation, and its initial sits in the disc's eye.
 *
 * Where a bot's picture comes from, in order:
 *   1. a fleet product's bot wears its product's own mark (fleet-bots.ts);
 *   2. a picture its owner uploaded or had made (our own storage only);
 *   3. a disc its owner picked (`?disc=<token>`), or the one its name draws.
 *
 * A disc is served as SVG by /api/ai-assistants/avatar?disc=<token>, so a
 * picked one lives in `avatar_url` like any picture. Faces stored before the
 * discs (`?shape=…&hue=…`, a shape with two eyes) are drawn as the disc their
 * old pair keys, so two bots told apart then stay apart.
 *
 * No disc is orange. Orange says Bitcoin, or the one action that brings a
 * visitor in; the Cat alone wears it, as its name's colour. `check:one-orange`
 * fails on an orange pigment in AVATAR_HUES.
 */

import { botColourIndex, botDisc, type BotDisc } from '@/config/marks/generators/bot-rotorelief';

export interface AvatarHue {
  id: string;
  /** The tile, deep like the Cat's near-black. */
  ground: string;
  /** The disc. */
  ink: string;
}

export const AVATAR_HUES: readonly AvatarHue[] = [
  { id: 'night', ground: '#1B2B6B', ink: '#9DB2FF' },
  { id: 'pine', ground: '#0F3F35', ink: '#7EE0B5' },
  { id: 'plum', ground: '#4A1648', ink: '#F2A4E3' },
  { id: 'harbour', ground: '#0E3550', ink: '#7FD4F5' },
  { id: 'rose', ground: '#5A1730', ink: '#FF9DB6' },
  { id: 'violet', ground: '#2B1D63', ink: '#C4B0FF' },
  { id: 'lagoon', ground: '#0B4146', ink: '#6FE6DA' },
  { id: 'moss', ground: '#26391A', ink: '#C2E58A' },
  { id: 'iris', ground: '#3C1A66', ink: '#8EE3F0' },
  { id: 'ink', ground: '#1A2A3D', ink: '#F3A1C4' },
  { id: 'fern', ground: '#1C2F2A', ink: '#D5C7FA' },
  { id: 'slate', ground: '#22252C', ink: '#E9ECF2' },
] as const;

/** The rounded square a bot sits in (a continuous corner, in a 100 box). */
export const BOT_TILE_D = 'M50 2C88 2 98 12 98 50S88 98 50 98 2 88 2 50 12 2 50 2Z';

/** The disc sits a little inside the tile. */
export const DISC_SCALE = 0.9;

export const AVATAR_PATH = '/api/ai-assistants/avatar';

/** A picked variation's key: short, URL-safe, and never a name. */
export const DISC_TOKEN_RE = /^[a-z0-9-]{1,40}$/;

export interface BotFace {
  hue: AvatarHue;
  disc: BotDisc;
}

/** The face a key draws: the bot's name, or a picked variation's token. */
export function botFace(key: string): BotFace {
  return { hue: AVATAR_HUES[botColourIndex(key, AVATAR_HUES.length)], disc: botDisc(key) };
}

/** A fresh variation for the picker's Shuffle. */
export function newDiscToken(): string {
  return `v-${Math.floor(Math.random() * 36 ** 8).toString(36)}`;
}

/** The token a face stored before the discs keys: shape and colour kept apart. */
export function legacyDiscToken(shape: string, hue: string): string {
  return `legacy-${shape}-${hue}`
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 40);
}

/** The path a picked disc is served at (relative: the app's own origin). */
export function discPath(token: string): string {
  return `${AVATAR_PATH}?disc=${encodeURIComponent(token)}`;
}

/**
 * Is this `avatar_url` one of our own discs? Its token when it is; a face
 * from before the discs answers with the token its old pair keys.
 */
export function parseFaceUrl(url: string | null | undefined): { disc: string } | null {
  if (!url) {
    return null;
  }
  const i = url.indexOf(`${AVATAR_PATH}?`);
  if (i < 0) {
    return null;
  }
  const params = new URLSearchParams(url.slice(i + AVATAR_PATH.length + 1));
  const disc = params.get('disc');
  if (disc && DISC_TOKEN_RE.test(disc)) {
    return { disc };
  }
  const shape = params.get('shape');
  const hue = params.get('hue');
  return shape && hue ? { disc: legacyDiscToken(shape, hue) } : null;
}

const STOP_WORDS = new Set(['the', 'and', '&', 'of', 'a', 'an', 'for']);

/**
 * The letters in a bot's eye: two words give two (OrangeCat Guide → OG),
 * one gives one (Thinker → T), a short all-caps name keeps two (QA).
 */
export function botInitials(name: string): string {
  const words = name
    .split(/\s+/)
    .filter(w => w && !STOP_WORDS.has(w.toLowerCase()))
    .map(w => w.replace(/^[^\p{L}\p{N}]+/u, ''))
    .filter(Boolean);
  if (words.length === 0) {
    return '';
  }
  if (words.length === 1) {
    const w = words[0];
    return /^[A-Z0-9]{2,3}$/.test(w) ? w.slice(0, 2) : [...w][0].toUpperCase();
  }
  return ([...words[0]][0] + [...words[1]][0]).toUpperCase();
}

/** Under this size the initial gives way to the disc: it would be a speck. */
export const INITIAL_MIN_SIZE = 28;

const esc = (s: string) =>
  s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** The eye: a dot of the tile's colour, and the initial in the disc's. */
export function eyeGeometry(initials: string): { r: number; fontSize: number } {
  return initials.length > 1 ? { r: 18, fontSize: 22 } : { r: 16, fontSize: 27 };
}

/**
 * The face as SVG markup, for wherever a picture is a URL (the avatar route,
 * a fleet bot whose mark could not be read). The initial is drawn in the
 * app's font where it loads, a system sans where it does not.
 */
export function botFaceSvg(key: string, opts: { size?: number; name?: string } = {}): string {
  const { size = 96, name } = opts;
  const { hue, disc } = botFace(key);
  const flip = disc.mirror ? ' translate(100 0) scale(-1 1)' : '';
  const shapes = disc.shapes
    .map(s =>
      s.paint === 'fill'
        ? `<path d="${s.d}" fill="${hue.ink}" fill-rule="evenodd"/>`
        : `<path d="${s.d}" fill="none" stroke="${hue.ink}" stroke-width="${s.strokeWidth ?? 2.4}"/>`
    )
    .join('');
  const ini = name ? botInitials(name) : '';
  const eye = ini
    ? (() => {
        const { r, fontSize } = eyeGeometry(ini);
        const [x, y] = eyePoint(disc);
        return `<circle cx="${x}" cy="${y}" r="${r}" fill="${hue.ground}"/><text x="${x}" y="${y}" dy=".36em" text-anchor="middle" font-family="Space Grotesk, Inter, system-ui, sans-serif" font-weight="700" font-size="${fontSize}" fill="${hue.ink}">${esc(ini)}</text>`;
      })()
    : '';
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="Bot">`,
    `<clipPath id="t"><path d="${BOT_TILE_D}"/></clipPath>`,
    `<g clip-path="url(#t)"><rect width="100" height="100" fill="${hue.ground}"/>`,
    `<g transform="translate(50 50) scale(${DISC_SCALE}) translate(-50 -50)${flip}">${shapes}</g>`,
    `${eye}</g></svg>`,
  ].join('');
}

/** Where the eye lands once the disc is scaled into its tile. */
export function eyePoint(disc: BotDisc): [number, number] {
  const [x, y] = disc.eye;
  const k = DISC_SCALE;
  return [Number((50 + (x - 50) * k).toFixed(2)), Number((50 + (y - 50) * k).toFixed(2))];
}

/**
 * The picture a share card may carry: an uploaded one, never one of our faces
 * (served as SVG, which link previews do not render). Undefined lets the page
 * fall back to its generated entity card.
 */
export function shareImageFor(url: string | null | undefined): string | undefined {
  if (!url || parseFaceUrl(url) || url.includes(`${AVATAR_PATH}?`) || /\.svg(\?|$)/i.test(url)) {
    return undefined;
  }
  return url;
}

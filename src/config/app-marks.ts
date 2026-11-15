/**
 * The marks of OrangeCat's separate apps (config/own-apps.ts). Each is the
 * OrangeCat cat head (generators/cat-rotorelief.ts) with its own face: a spark
 * for the Studio, a page with a tick for Calendar and To-do, a speech bubble
 * for Messages. On a home screen they read as one family beside OrangeCat.
 * Not in MARKS: that index is one mark per fleet project.
 *
 * Icons: node scripts/generate-own-app-assets.mjs
 */

import { CAT_ROTORELIEF, catHeadPathD } from './marks/generators/cat-rotorelief';
import { circlePathD } from './marks/generators/rotorelief-coil';
import type { MarkDefinition, MarkShape } from './marks/types';

const n = (v: number) => Number(v.toFixed(2));
const { cx, cy, headRadius } = CAT_ROTORELIEF;

/** A four-point spark: long points, a pinched waist. */
function sparkPathD(x: number, y: number, reachX: number, reachY: number): string {
  const waist = Math.min(reachX, reachY) * 0.16;
  return [
    `M${n(x)} ${n(y - reachY)}`,
    `Q${n(x + waist)} ${n(y - waist)} ${n(x + reachX)} ${n(y)}`,
    `Q${n(x + waist)} ${n(y + waist)} ${n(x)} ${n(y + reachY)}`,
    `Q${n(x - waist)} ${n(y + waist)} ${n(x - reachX)} ${n(y)}`,
    `Q${n(x - waist)} ${n(y - waist)} ${n(x)} ${n(y - reachY)}Z`,
  ].join(' ');
}

/** A rectangle with rounded corners, drawn clockwise. */
function roundedRectPathD(x: number, y: number, w: number, h: number, r: number): string {
  return [
    `M${n(x + r)} ${n(y)}H${n(x + w - r)}`,
    `Q${n(x + w)} ${n(y)} ${n(x + w)} ${n(y + r)}V${n(y + h - r)}`,
    `Q${n(x + w)} ${n(y + h)} ${n(x + w - r)} ${n(y + h)}H${n(x + r)}`,
    `Q${n(x)} ${n(y + h)} ${n(x)} ${n(y + h - r)}V${n(y + r)}`,
    `Q${n(x)} ${n(y)} ${n(x + r)} ${n(y)}Z`,
  ].join(' ');
}

/** The head with its face open: every app mark starts here. */
const HEAD: MarkShape = { paint: 'fill', fillRule: 'evenodd', d: catHeadPathD() };

const appMark = (slug: string, name: string, face: MarkShape[]): MarkDefinition => ({
  slug,
  name,
  source: 'generated — src/config/app-marks.ts (cat head + app face)',
  viewBox: [0, 0, CAT_ROTORELIEF.viewBox, CAT_ROTORELIEF.viewBox],
  strokeWidth: 6,
  motion: 'none',
  shapes: [HEAD, ...face],
});

/** The Studio: a large spark and a small one, where the rings would be. */
export const STUDIO_MARK = appMark('studio', 'OrangeCat Studio', [
  {
    paint: 'fill',
    d: [
      sparkPathD(
        cx - headRadius * 0.08,
        cy + headRadius * 0.06,
        headRadius * 0.5,
        headRadius * 0.62
      ),
      sparkPathD(
        cx + headRadius * 0.47,
        cy - headRadius * 0.4,
        headRadius * 0.15,
        headRadius * 0.19
      ),
    ].join(' '),
  },
]);

/** Calendar and To-do: a calendar page, its two rings, and a tick cut into it. */
export const CALENDAR_MARK = appMark('calendar', 'OrangeCat Calendar', [
  {
    paint: 'fill',
    fillRule: 'evenodd',
    d: [
      roundedRectPathD(cx - 16, cy - 13, 32, 30, 4.5),
      // The tick, cut out of the page.
      `M${n(cx - 9)} ${n(cy + 2)}L${n(cx - 3)} ${n(cy + 8.5)}L${n(cx + 9.5)} ${n(cy - 4)}` +
        `L${n(cx + 7)} ${n(cy - 6.5)}L${n(cx - 3)} ${n(cy + 3.5)}L${n(cx - 6.5)} ${n(cy - 0.5)}Z`,
    ].join(' '),
  },
  {
    paint: 'fill',
    d: [
      roundedRectPathD(cx - 10, cy - 19, 4.5, 8, 2),
      roundedRectPathD(cx + 5.5, cy - 19, 4.5, 8, 2),
    ].join(' '),
  },
]);

/** Messages: a speech bubble with three dots cut into it. */
export const MESSAGES_MARK = appMark('messages', 'OrangeCat Messages', [
  {
    paint: 'fill',
    fillRule: 'evenodd',
    d: [
      roundedRectPathD(cx - 17, cy - 13, 34, 24, 8),
      // The tail, from the bubble's lower edge.
      `M${n(cx - 9)} ${n(cy + 11)}L${n(cx - 1)} ${n(cy + 11)}L${n(cx - 12)} ${n(cy + 19)}Z`,
      circlePathD(cx - 8.5, cy - 1, 2.6),
      circlePathD(cx, cy - 1, 2.6),
      circlePathD(cx + 8.5, cy - 1, 2.6),
    ].join(' '),
  },
]);

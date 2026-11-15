/**
 * The Studio's mark: OrangeCat's cat head with a spark for a face. A sibling of
 * the OrangeCat mark (same head, generators/cat-rotorelief.ts), so on a home
 * screen the two read as one family; the light ink and the spark say it is the
 * place you make things. Not in MARKS: that index is one mark per fleet project.
 *
 * Icons: node scripts/generate-studio-icons.mjs
 */

import { CAT_ROTORELIEF, catHeadPathD } from './marks/generators/cat-rotorelief';
import type { MarkDefinition } from './marks/types';

/** A four-point spark: long points, a pinched waist. */
function sparkPathD(cx: number, cy: number, reachX: number, reachY: number): string {
  const waist = Math.min(reachX, reachY) * 0.16;
  const n = (v: number) => Number(v.toFixed(2));
  return [
    `M${n(cx)} ${n(cy - reachY)}`,
    `Q${n(cx + waist)} ${n(cy - waist)} ${n(cx + reachX)} ${n(cy)}`,
    `Q${n(cx + waist)} ${n(cy + waist)} ${n(cx)} ${n(cy + reachY)}`,
    `Q${n(cx - waist)} ${n(cy + waist)} ${n(cx - reachX)} ${n(cy)}`,
    `Q${n(cx - waist)} ${n(cy - waist)} ${n(cx)} ${n(cy - reachY)}Z`,
  ].join(' ');
}

const { cx, cy, headRadius } = CAT_ROTORELIEF;

export const STUDIO_MARK: MarkDefinition = {
  slug: 'studio',
  name: 'OrangeCat Studio',
  source: 'generated — src/config/studio-mark.ts (cat head + spark)',
  viewBox: [0, 0, CAT_ROTORELIEF.viewBox, CAT_ROTORELIEF.viewBox],
  strokeWidth: 6,
  motion: 'none',
  shapes: [
    {
      paint: 'fill',
      fillRule: 'evenodd',
      // The head's open face (catHeadPathD cuts it) holds a large spark and a
      // small one: evenodd fills them again inside the hole.
      d: [
        catHeadPathD(),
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
  ],
};

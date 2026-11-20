/**
 * A bot's rotorelief: one more of Duchamp's discs in the Cat's family. The Cat
 * is the ring that holds still in a cat's head, Loki the coil; every other bot
 * gets a disc of its own, drawn from a key (its name, or the variation its
 * owner picked), the same disc for the same key on every screen.
 *
 * Four figures, all after the discs Duchamp turned in Anémic Cinéma (1926):
 *   rings    the Cat's face as a whole disc: eccentric rings, thinner inward
 *   coil     Loki's spiral (generators/rotorelief-coil.ts), retuned, either hand
 *   corolla  equal circles set round a centre, drawn as lines; petals appear
 *   lantern  circles that all touch one point of the rim: a cone you look into
 *
 * Geometry only, in a 100×100 box. Colours and the tile the disc sits in are
 * the bot face's business (config/companion-avatars.ts).
 */

import { circlePathD, rotoreliefCoilPathD } from './rotorelief-coil';

export const BOT_FIGURES = ['rings', 'coil', 'corolla', 'lantern'] as const;
export type BotFigure = (typeof BOT_FIGURES)[number];

/** One shape of a disc: a filled evenodd path, or a line. */
export interface DiscShape {
  paint: 'fill' | 'stroke';
  d: string;
  strokeWidth?: number;
}

export interface BotDisc {
  figure: BotFigure;
  shapes: DiscShape[];
  /** Mirror the figure (a coil's hand). */
  mirror: boolean;
  /** Where the disc's eye is: the initial sits there. */
  eye: [number, number];
}

const C = 50;
/** The disc's radius: the tile around it keeps a margin. */
const R = 40;
const f = (n: number) => Number(n.toFixed(2));

/** FNV-1a, the same hash the faces have always used. */
export function hashKey(key: string): number {
  let h = 2166136261;
  for (const ch of key.normalize('NFKC').toLowerCase()) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/** Spread the bits (murmur3's finaliser): close keys land far apart. */
export function mixBits(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** A small seeded generator (mulberry32): the disc's details, in order. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rings(r: () => number, drift: number): Omit<BotDisc, 'figure' | 'mirror'> {
  const n = 5 + Math.floor(r() * 4);
  const depth = 7 + r() * 7;
  const perspective = 1.05 + r() * 0.3;
  let d = circlePathD(C, C, R + 4);
  for (let k = 1; k < n; k++) {
    const rr = R * Math.pow(1 - k / n, perspective);
    const off = depth * (1 - rr / R);
    d += circlePathD(C + off * Math.cos(drift), C + off * Math.sin(drift), rr);
  }
  return {
    shapes: [{ paint: 'fill', d }],
    eye: [f(C + depth * Math.cos(drift)), f(C + depth * Math.sin(drift))],
  };
}

function coil(r: () => number, drift: number): Omit<BotDisc, 'figure' | 'mirror'> {
  const depth = 7 + r() * 6;
  const d = rotoreliefCoilPathD({
    discRadius: R + 4,
    turns: 2.4 + r() * 1.8,
    depth,
    drift,
    perspective: 1.3 + r() * 0.5,
    pupil: 4,
  });
  return {
    shapes: [{ paint: 'fill', d }],
    eye: [f(C + depth * Math.cos(drift)), f(C + depth * Math.sin(drift))],
  };
}

function corolla(r: () => number, drift: number): Omit<BotDisc, 'figure' | 'mirror'> {
  const n = 5 + Math.floor(r() * 4);
  const petal = 15 + r() * 6;
  const ring = 13 + r() * 6;
  const shapes: DiscShape[] = [{ paint: 'stroke', d: circlePathD(C, C, R + 2), strokeWidth: 2.4 }];
  for (let i = 0; i < n; i++) {
    const a = drift + (i / n) * Math.PI * 2;
    shapes.push({
      paint: 'stroke',
      d: circlePathD(C + ring * Math.cos(a), C + ring * Math.sin(a), petal),
      strokeWidth: 2.4,
    });
  }
  return { shapes, eye: [C, C] };
}

function lantern(r: () => number, drift: number): Omit<BotDisc, 'figure' | 'mirror'> {
  const n = 6 + Math.floor(r() * 4);
  const outer = R + 4;
  const tx = C + outer * Math.cos(drift);
  const ty = C + outer * Math.sin(drift);
  let d = '';
  for (let k = 0; k < n; k++) {
    const rr = outer * Math.pow(1 - k / n, 1.25);
    d += circlePathD(tx - rr * Math.cos(drift), ty - rr * Math.sin(drift), rr);
  }
  // The cone's own eye is at the rim, where a letter would be cut off: the
  // initial sits in the middle instead.
  return { shapes: [{ paint: 'fill', d }], eye: [C, C] };
}

const BUILD: Record<BotFigure, typeof rings> = { rings, coil, corolla, lantern };

/** The disc a key draws: its figure, its shapes and where its eye is. */
export function botDisc(key: string): BotDisc {
  const h = mixBits(hashKey(key || '?'));
  const figure = BOT_FIGURES[(h >>> 8) % BOT_FIGURES.length];
  const r = seeded(h);
  const drift = r() * Math.PI * 2;
  const mirror = figure === 'coil' && r() < 0.5;
  const built = BUILD[figure](r, drift);
  // A mirrored coil's eye mirrors with it.
  const eye: [number, number] = mirror ? [f(100 - built.eye[0]), built.eye[1]] : built.eye;
  return { figure, mirror, shapes: built.shapes, eye };
}

/** Which of `count` colours a key wears (bits the figure does not use). */
export function botColourIndex(key: string, count: number): number {
  return mixBits(hashKey(key || '?')) % count;
}

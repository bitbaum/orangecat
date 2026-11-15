#!/usr/bin/env node
/**
 * The Studio's app icons: a white spark on the app's dark ground, so on a home
 * screen it reads as its own app beside OrangeCat. Run after changing the mark:
 *   node scripts/generate-studio-icons.mjs
 */
import sharp from 'sharp';

const SPARK =
  'M256 76 C 270 190 322 242 436 256 C 322 270 270 322 256 436 C 242 322 190 270 76 256 C 190 242 242 190 256 76 Z';
const SMALL =
  'M392 92 C 397 128 412 143 448 148 C 412 153 397 168 392 204 C 387 168 372 153 336 148 C 372 143 387 128 392 92 Z';

/** padding: share of the side left empty around the mark (maskable needs ~20%). */
const svg = (radius, scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${radius}" fill="#0a0a0a"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)" fill="#fafafa">
    <path d="${SPARK}"/><path d="${SMALL}" opacity="0.7"/>
  </g>
</svg>`;

const out = [
  ['public/icons/studio-192.png', 192, svg(96, 1)],
  ['public/icons/studio-512.png', 512, svg(96, 1)],
  ['public/icons/studio-512-maskable.png', 512, svg(0, 0.72)],
  ['public/icons/studio-apple.png', 180, svg(0, 0.86)],
];
for (const [path, size, source] of out) {
  await sharp(Buffer.from(source)).resize(size, size).png().toFile(path);
  process.stdout.write(`${path}\n`);
}

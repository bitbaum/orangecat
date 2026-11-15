#!/usr/bin/env node
/**
 * The Studio's app icons, drawn from its mark (src/config/studio-mark.ts) with
 * the same tile as OrangeCat's own icons (iconSvg), so the two sit side by side
 * on a home screen as one family. Run after changing the mark:
 *   node scripts/generate-studio-icons.mjs
 */
import './lib/register-ts.mjs';

import sharp from 'sharp';

const { STUDIO_MARK } = await import('../src/config/studio-mark.ts');
const { iconSvg } = await import('../src/lib/brand/mark-svg.ts');

const tile = iconSvg(STUDIO_MARK);
const maskable = iconSvg(STUDIO_MARK, { maskable: true });

const out = [
  ['public/icons/studio-192.png', 192, tile],
  ['public/icons/studio-512.png', 512, tile],
  ['public/icons/studio-512-maskable.png', 512, maskable],
  ['public/icons/studio-apple.png', 180, maskable],
];
for (const [path, size, source] of out) {
  await sharp(Buffer.from(source), { density: 300 }).resize(size, size).png().toFile(path);
  process.stdout.write(`${path}\n`);
}

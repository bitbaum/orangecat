#!/usr/bin/env node
/**
 * Every separate app's install manifest and icons, from its entry in
 * src/config/own-apps.ts and its mark in src/config/app-marks.ts, drawn on the
 * same tile as OrangeCat's own icons (iconSvg). Run after changing either:
 *   node scripts/generate-own-app-assets.mjs
 * __tests__/unit/config/own-apps.test.ts fails when a file is missing or its
 * manifest no longer matches the config.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import sharp from 'sharp';

// own-apps.ts reaches React components through routes.ts, which plain node
// cannot load (the brand scripts' type stripping stops at .tsx), so the two
// modules this needs are bundled first. Nothing of React runs.
// Inside the repo, so the bundle's external imports resolve from node_modules.
const dir = join(process.cwd(), 'node_modules', '.cache', 'own-apps');
mkdirSync(dir, { recursive: true });
const entry = join(dir, 'entry.ts');
writeFileSync(
  entry,
  `export * from '${process.cwd()}/src/config/own-apps';\n` +
    `export { ICON_STYLE, iconSvg } from '${process.cwd()}/src/lib/brand/mark-svg';\n`
);
const outfile = join(dir, 'own-apps.mjs');
await build({
  entryPoints: [entry],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile,
  logLevel: 'error',
  tsconfig: 'tsconfig.json',
  external: ['react', 'react-dom', 'next', 'lucide-react', 'next/*'],
  jsx: 'automatic',
});
const {
  OWN_APPS,
  ownAppFullName,
  ownAppIconPath,
  ownAppLaunchUrl,
  ownAppManifestPath,
  ICON_STYLE,
  iconSvg,
} = await import(pathToFileURL(outfile).href);
rmSync(dir, { recursive: true, force: true });

const write = (path, text) => {
  writeFileSync(`public${path}`, text);
  process.stdout.write(`public${path}\n`);
};

for (const app of Object.values(OWN_APPS)) {
  const tile = iconSvg(app.mark);
  const maskable = iconSvg(app.mark, { maskable: true });
  for (const [variant, size, svg] of [
    ['192', 192, tile],
    ['512', 512, tile],
    ['512-maskable', 512, maskable],
    ['apple', 180, maskable],
  ]) {
    const path = ownAppIconPath(app.id, variant);
    await sharp(Buffer.from(svg), { density: 300 })
      .resize(size, size)
      .png()
      .toFile(`public${path}`);
    process.stdout.write(`public${path}\n`);
  }
  const manifest = {
    id: app.startUrl,
    name: ownAppFullName(app),
    short_name: app.name,
    description: app.description,
    start_url: ownAppLaunchUrl(app),
    scope: app.scope,
    display: 'standalone',
    background_color: ICON_STYLE.canvas,
    theme_color: ICON_STYLE.canvas,
    lang: 'en',
    categories: app.categories,
    icons: [
      { src: ownAppIconPath(app.id, '192'), sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: ownAppIconPath(app.id, '512'), sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: ownAppIconPath(app.id, '512-maskable'),
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
  write(ownAppManifestPath(app.id), `${JSON.stringify(manifest, null, 2)}\n`);
}

#!/usr/bin/env node
/**
 * Screenshots of the site chrome (header, menu, footer) on real pages, for a
 * person to compare before and after a change to it. Not a check: it never
 * fails on what it sees, only when a page cannot be opened at all.
 *
 *   node scripts/ci/chrome-screenshots.mjs <out-dir> [base-url]
 *
 * Home and Discover at 360, 390, 1024, 1280 and 1440px, light and dark, with
 * the menu closed and open, plus the footer. It opens the menu the way a
 * person does: the Menu button on a narrow screen, the first section's button
 * on a wide one. It knows both the sitekit markup and the header it replaced,
 * so the same script photographs the live site and a build of a branch.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const out = process.argv[2] || 'chrome-screenshots';
const base = (process.argv[3] || process.env.BASE_URL || 'http://localhost:3000').replace(
  /\/$/,
  ''
);
const pages = [
  ['home', '/'],
  ['discover', '/discover'],
];
const widths = [360, 390, 1024, 1280, 1440];
const themes = ['light', 'dark'];

mkdirSync(out, { recursive: true });

/** The control that opens the header's menu at this width, if there is one. */
async function menuOpener(page) {
  const candidates = [
    // sitekit: the phone sheet's button, then a section panel's button.
    'header details.sk-grouped-menu > summary',
    'header details[data-sitekit-panel] > summary',
    // The header sitekit replaced: the visitor menu button, then a dropdown.
    'header button[aria-controls="visitor-menu"]',
    'header nav button[aria-haspopup], header nav button[aria-expanded]',
  ];
  for (const selector of candidates) {
    const all = page.locator(selector);
    const count = await all.count();
    for (let i = 0; i < count; i++) {
      const item = all.nth(i);
      if (await item.isVisible().catch(() => false)) {
        return item;
      }
    }
  }
  return null;
}

const browser = await chromium.launch();
let failed = 0;
for (const theme of themes) {
  for (const width of widths) {
    const context = await browser.newContext({
      viewport: { width, height: width < 768 ? 844 : 900 },
      colorScheme: theme,
      reducedMotion: 'reduce',
    });
    await context.addInitScript(value => {
      try {
        localStorage.setItem('orangecat-theme', value);
      } catch {
        /* storage unavailable: the colour scheme above still applies */
      }
    }, theme);
    const page = await context.newPage();
    for (const [name, path] of pages) {
      const stem = join(out, `${name}-${width}-${theme}`);
      try {
        await page.goto(base + path, { waitUntil: 'networkidle', timeout: 60000 });
      } catch (error) {
        console.error(`could not open ${path} at ${width}px: ${error.message}`);
        failed++;
        continue;
      }
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${stem}-closed.png` });

      const opener = await menuOpener(page);
      if (opener) {
        await opener.click();
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${stem}-open.png` });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
      } else {
        console.log(`no menu control at ${width}px on ${path}`);
      }

      const footer = page.locator('footer').last();
      if (await footer.count()) {
        await footer.scrollIntoViewIfNeeded();
        await page.waitForTimeout(300);
        await footer.screenshot({ path: `${stem}-footer.png` });
      }
      console.log(`${name} ${width} ${theme}: ${opener ? 'closed, open' : 'closed'}, footer`);
    }
    await context.close();
  }
}
await browser.close();
process.exit(failed > 0 ? 1 : 0);

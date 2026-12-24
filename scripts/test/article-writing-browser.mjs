import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import tailwind from '@tailwindcss/postcss';
import { chromium } from 'playwright';

const root = process.cwd();
const output = path.resolve(
  process.env.ARTICLE_WRITING_ARTIFACTS ?? 'test-results/article-writing'
);
fs.mkdirSync(output, { recursive: true });
const require = createRequire(import.meta.url);
const { build } = require('esbuild');
const postcss = createRequire(require.resolve('@tailwindcss/postcss'))('postcss');
const from = path.join(root, 'src/app/globals.css');
const css = await postcss([tailwind()]).process(fs.readFileSync(from, 'utf8'), { from });
const bundle = await build({
  absWorkingDir: root,
  stdin: {
    resolveDir: root,
    loader: 'jsx',
    contents: `import React from 'react';import{createRoot}from'react-dom/client';
      import ArticleComposer from './src/app/(public)/articles/new/ArticleComposer';
      const root=createRoot(document.getElementById('app'));
      window.published=[];window.paths=[];
      let mountId=0;window.mount=(id='fixture-account-a',prefill,projectParam)=>root.render(<ArticleComposer key={id+':'+mountId++} user={{id}} prefill={prefill} projectParam={projectParam}/>);
      window.mount();`,
  },
  bundle: true,
  write: false,
  outfile: 'article-writing-fixture.js',
  jsx: 'automatic',
  format: 'iife',
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [
    {
      name: 'article-runtime-boundaries',
      setup(b) {
        b.onResolve(
          {
            filter:
              /^(next\/(navigation|link|image)|@\/hooks\/useAuth|@\/lib\/supabase\/browser|@\/services\/articles\/(create|update|drafts|pending-edits|release)|@\/services\/images\/upload|@\/services\/timeline\/utils\/post-composer)$/,
          },
          a => ({ path: a.path, namespace: 'boundary' })
        );
        b.onLoad({ filter: /.*/, namespace: 'boundary' }, a => ({
          resolveDir: root,
          loader: 'jsx',
          contents:
            a.path === '@/hooks/useAuth'
              ? 'export const useAuth=()=>({user:{id: "fixture-account-a"}});'
              : a.path === '@/lib/supabase/browser'
                ? 'export default {};'
                : a.path === 'next/navigation'
                  ? 'export const useRouter=()=>({push:path=>window.paths.push(path)});'
                  : a.path === 'next/link'
                    ? 'import React from "react";export default function Link({children,...props}){return <a {...props}>{children}</a>}'
                    : a.path === 'next/image'
                      ? 'import React from "react";export default function Image(props){return <img {...props}/>}'
                      : a.path.includes('/post-composer')
                        ? 'export const fetchUserProjects=async()=>window.ownProjects??[];'
                        : a.path.includes('/articles/')
                          ? 'export async function publishArticle(user,input){window.published.push({user,input});return {success:true,slug:"fixture-article"}};export const updateArticle=publishArticle;export const releaseDraft=(user,draft,input)=>publishArticle(user,input);' +
                            // The account: a list in this browser, out of reach while "fixture-offline" is set.
                            'const rows=()=>JSON.parse(localStorage.getItem("fixture-account")??"[]");const put=list=>localStorage.setItem("fixture-account",JSON.stringify(list));' +
                            'export async function saveDraft(_owner,fields,{ref}){if(localStorage.getItem("fixture-offline"))return {success:false,problem:"offline"};const id=ref?.id??"draft-"+rows().length+"-"+Date.now();put([{id,slug:id,title:fields.title,updatedAt:new Date().toISOString()},...rows().filter(r=>r.id!==id)]);return {success:true,ref:{id,slug:id},mark:"saved"}};' +
                            'export const listAccountDrafts=async()=>rows();export const deleteArticle=async id=>{put(rows().filter(r=>r.id!==id));return {success:true}};' +
                            'export const savePendingEdit=async()=>({success:false,problem:"failed"});export const dropPendingEdit=async()=>true;'
                          : 'export const IMAGE_UPLOAD_ACCEPT="image/png,image/jpeg,image/webp,image/gif";export const IMAGE_UPLOAD_FORMATS_LABEL="Images";export const uploadUserImage=async()=>{throw Error("Upload not exercised in this fixture")};',
        }));
        b.onResolve({ filter: /^@\// }, a => {
          const target = path.join(root, 'src', a.path.slice(2));
          const found = ['', '.tsx', '.ts', '.js', '.json', '/index.ts', '/index.tsx']
            .map(ext => target + ext)
            .find(p => fs.existsSync(p) && fs.statSync(p).isFile());
          if (!found) {
            throw Error('Unresolved app fixture import ' + a.path);
          }
          return { path: found };
        });
      },
    },
  ],
});
const code = bundle.outputFiles.find(f => f.path.endsWith('.js') || f.path === '<stdout>').text;
const styles =
  css.css +
  (bundle.outputFiles.find(f => f.path.endsWith('.css'))?.text ?? '') +
  `
@font-face{font-family:Inter;src:url('/fonts/inter.woff2');font-weight:100 900}@font-face{font-family:SpaceGrotesk;src:url('/fonts/heading.woff2');font-weight:300 700}
:root{--font-inter:Inter;--font-heading:SpaceGrotesk}body{margin:0}`;
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_EXECUTABLE || undefined,
  args: ['--no-sandbox'],
});
try {
  for (const width of [320, 390, 834, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      hasTouch: width <= 390,
      isMobile: width <= 390,
    });
    const errors = [];
    page.on('pageerror', e => {
      errors.push(e.message);
      console.error('PAGE ERROR', e.message);
    });
    let held = null;
    await page.route('**/*', async route => {
      const p = new URL(route.request().url()).pathname;
      if (p === '/fonts/inter.woff2' || p === '/fonts/heading.woff2') {
        return route.fulfill({
          contentType: 'font/woff2',
          body: fs.readFileSync(
            path.join(
              root,
              'node_modules/@bitbaum/design-tokens/fonts',
              p.includes('inter')
                ? 'inter/hinted/inter-latin.woff2'
                : 'space-grotesk/hinted/space-grotesk-latin.woff2'
            )
          ),
        });
      }
      if (p === '/api/ai/writing/draft') {
        await new Promise(resolve => {
          held = resolve;
        });
        return route
          .fulfill({
            json: {
              success: true,
              data: {
                draft: {
                  title: 'A generated article',
                  body: 'Generated article body.',
                  excerpt: 'A generated summary.',
                },
              },
            },
          })
          .catch(() => {});
      }
      if (p.startsWith('/api/')) {
        throw Error('Unexpected API request ' + p);
      }
      return route.fulfill({
        contentType: 'text/html',
        body: `<meta name="viewport" content="width=device-width,initial-scale=1"><style>${styles}</style><div id="app"></div>`,
      });
    });
    await page.goto('http://writing.fixture/articles/new');
    await page.evaluate(() =>
      Object.assign(window, { process: { env: { NODE_ENV: 'production' } } })
    );
    await page.addScriptTag({ content: code });
    const title = page.getByRole('textbox', { name: 'Title', exact: true });
    // Visual mode is the default: writers type directly in formatted blocks without Markdown syntax.
    const visualPara = page.getByRole('textbox', { name: 'Paragraph', exact: true }).first();
    await visualPara.waitFor({ timeout: 10000 }).catch(async error => {
      console.error(await page.locator('body').innerText());
      throw error;
    });
    await page.evaluate(() => document.fonts.ready);
    // AI-first (owner, 15 Nov 2026): an empty article leads with "Write with
    // Cat" — throw everything in, Cat writes it. The visual editor stays on the page.
    const pile = page.getByRole('textbox', { name: 'Your material', exact: true });
    assert.ok((await pile.boundingBox()).y < 650, 'Write with Cat visible near the top');
    assert.ok(await visualPara.isVisible(), 'the visual editor is on the page by default');
    // Switch to Markdown mode to exercise raw markdown assertions as well.
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    const body = page.getByRole('textbox', { name: 'Article body', exact: true });
    await body.waitFor({ timeout: 5000 });
    assert.ok(await body.isVisible(), 'markdown mode stays one tap away');
    const assertFits = async () => {
      const overflow = await page.evaluate(() =>
        [...document.querySelectorAll('#app *, [role=dialog], [role=dialog] *')]
          .filter(el => el.getClientRects().length && el.clientWidth > 0 && !el.closest('.sr-only'))
          .filter(el => {
            const r = el.getBoundingClientRect();
            return (
              r.left < -1 ||
              r.right > innerWidth + 1 ||
              (el.tagName !== 'INPUT' && el.scrollWidth > el.clientWidth + 1)
            );
          })
          .map(el => el.tagName + '.' + el.className)
      );
      assert.deepEqual(overflow, [], 'overflow at ' + width);
    };
    const assertTargets = async () => {
      const small = await page.evaluate(() =>
        [...document.querySelectorAll('#app button, [role=dialog] button')]
          .filter(el => el.getClientRects().length)
          .filter(el => {
            const r = el.getBoundingClientRect();
            return r.width < 43.9 || r.height < 43.9;
          })
          .map(el => el.getAttribute('aria-label') || el.textContent)
      );
      assert.deepEqual(small, [], 'small targets at ' + width);
    };
    await assertFits();
    await assertTargets();
    await page.getByText('Ask Cat', { exact: true }).click();
    await assertFits();
    await assertTargets();
    await page.getByRole('button', { name: 'Write a draft', exact: true }).click();
    await page.getByRole('button', { name: 'Cancel', exact: true }).waitFor();
    assert.equal(
      await page.getByRole('button', { name: 'Publish', exact: true }).isDisabled(),
      true
    );
    held();
    held = null;
    await page.getByRole('button', { name: 'Use this', exact: true }).click();
    await title.filter({ visible: true }).waitFor();
    await page.waitForFunction(
      () => document.querySelector('input[placeholder="Title"]').value === 'A generated article'
    );
    assert.equal(await body.inputValue(), 'Generated article body.');
    await page.getByRole('button', { name: 'Undo', exact: true }).waitFor();
    await assertFits();
    await page.getByRole('button', { name: 'Drafts', exact: true }).click();
    await page.getByRole('button', { name: 'New draft', exact: true }).click();
    assert.equal(await body.inputValue(), '');
    assert.equal(await page.getByRole('button', { name: 'Undo', exact: true }).count(), 0);
    await page.getByText('Ask Cat', { exact: true }).click();
    await page.getByRole('button', { name: 'Write a draft', exact: true }).click();
    await page.getByRole('button', { name: 'Cancel', exact: true }).waitFor();
    held();
    held = null;
    await page.getByRole('button', { name: 'Use this', exact: true }).click();
    await page.getByRole('button', { name: 'Undo', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    assert.equal(await body.inputValue(), '');
    await page.getByRole('button', { name: 'Drafts', exact: true }).click();
    await page.getByRole('dialog', { name: 'Your drafts', exact: true }).waitFor();
    await page.getByRole('button', { name: 'New draft', exact: true }).click({ trial: true });
    await assertFits();
    await assertTargets();
    await page.getByRole('button', { name: 'New draft', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Undo', exact: true }).count(), 0);
    assert.equal(await body.inputValue(), '');
    await title.fill('Human article');
    await body.fill('Human writing.');
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.getByRole('heading', { name: 'Human article', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Write', exact: true }).click();
    assert.equal(await body.inputValue(), 'Human writing.');
    await assertFits();
    const longTitle = 'A'.repeat(130);
    await title.fill(longTitle);
    const longSource = 'https://example.test/source/' + 'reference'.repeat(30);
    await body.fill(longSource);
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.getByRole('heading', { name: longTitle, exact: true }).waitFor();
    await page
      .getByRole('heading', { name: longTitle, exact: true })
      .locator('..')
      .getByText(longSource, { exact: true })
      .first()
      .waitFor();
    await assertFits();
    await page.getByRole('button', { name: 'Write', exact: true }).click();
    await page.getByRole('button', { name: 'Drafts', exact: true }).click();
    await page.getByRole('button', { name: 'New draft', exact: true }).click({ trial: true });
    await assertFits();
    await assertTargets();
    await page.getByRole('button', { name: 'Return to editor', exact: true }).click();
    await page.getByText('Saved', { exact: true }).waitFor();
    // The connection goes: the editor says so and keeps a copy here, which a
    // reload brings back.
    const keptHere = page.getByText('Not saved: no connection. A copy is kept on this device.', {
      exact: true,
    });
    await page.evaluate(() => localStorage.setItem('fixture-offline', '1'));
    await title.fill('Human article');
    await body.fill('Human writing.');
    await keptHere.waitFor();
    await assertFits();
    page.once('dialog', dialog => dialog.accept());
    await page.reload();
    await page.evaluate(() =>
      Object.assign(window, { process: { env: { NODE_ENV: 'production' } } })
    );
    await page.addScriptTag({ content: code });
    await page.waitForFunction(
      () => document.querySelector('input[placeholder="Title"]')?.value === 'Human article'
    );
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    assert.equal(await body.inputValue(), 'Human writing.');
    await page.evaluate(() =>
      window.mount('fixture-account-a', {
        title: 'Imported article',
        body: 'Imported source text.',
        host: 'biaslens.orangecat.ch',
      })
    );
    await page.getByText('Brought over from biaslens.orangecat.ch.', { exact: false }).waitFor();
    await keptHere.waitFor();
    assert.equal(await title.inputValue(), 'Imported article');
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    assert.equal(await body.inputValue(), 'Imported source text.');
    await page.getByRole('button', { name: 'Drafts', exact: true }).click();
    await page.getByRole('button', { name: /^Human article/ }).waitFor();
    await page.getByRole('button', { name: 'New draft', exact: true }).click();
    assert.equal(await body.inputValue(), '');
    assert.equal(await page.getByText('Brought over from', { exact: false }).count(), 0);
    await page.getByRole('button', { name: 'Drafts', exact: true }).click();
    await page.getByRole('button', { name: /^Human article/ }).click();
    assert.equal(await title.inputValue(), 'Human article');
    assert.equal(await body.inputValue(), 'Human writing.');
    assert.equal(await page.getByText('Brought over from', { exact: false }).count(), 0);
    // "Also post on a project": a link's ?project= preselects the writer's own
    // project; one that is not theirs is not chosen and the editor says so.
    await page.evaluate(() => {
      window.ownProjects = [{ id: 'project-solon', title: 'Solon', status: 'active' }];
      window.mount('fixture-account-a', undefined, 'someone-elses');
    });
    await page.getByText('not one of yours', { exact: false }).waitFor();
    await page.getByRole('button', { name: 'Also post on a project', exact: true }).waitFor();
    await page.evaluate(() => window.mount('fixture-account-a', undefined, 'solon'));
    const walls = page.getByRole('button', { name: 'Also posting on Solon', exact: true });
    await walls.waitFor();
    await assertFits();
    await assertTargets();
    await walls.click();
    await page.getByRole('button', { name: 'Deselect Solon', exact: true }).waitFor();
    await assertFits();
    await assertTargets();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: 'Markdown', exact: true }).click();
    await title.fill('Article for Solon');
    await body.fill('Posted on the project too.');
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await page.waitForFunction(() =>
      window.published.some(p => p.input.title === 'Article for Solon')
    );
    assert.deepEqual(
      await page.evaluate(
        () => window.published.find(p => p.input.title === 'Article for Solon').input.projectIds
      ),
      ['project-solon']
    );
    // The connection is back: what was kept here goes to the account by itself.
    await page.evaluate(() => {
      localStorage.removeItem('fixture-offline');
      window.ownProjects = [];
      window.mount('fixture-account-a');
    });
    // No projects, nothing to choose: the control is not there at all.
    await page.getByText('Also post', { exact: false }).waitFor({ state: 'detached' });
    await page.getByText('Saved', { exact: true }).waitFor();
    await page.evaluate(() => {
      document.activeElement?.blur();
      scrollTo({ top: 0, behavior: 'instant' });
    });
    await page.screenshot({ path: path.join(output, `editor-${width}.png`) });
    // Real key presses. Every letter lands where it was typed, at any speed and on
    // a slow machine: letters once jumped to the front of the line, and no test
    // without a browser could see it.
    const cdp = await page.context().newCDPSession(page);
    const lines = () =>
      page.$$eval('[contenteditable=true]', els => els.map(el => el.innerText.trimEnd()));
    for (const { slower, delay } of [
      { slower: 1, delay: 0 },
      { slower: 6, delay: 0 },
      { slower: 6, delay: 40 },
    ]) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: slower });
      // Another writer each time: an editor that closes keeps its text for its own.
      await page.evaluate(id => window.mount(id), `writer-${slower}-${delay}`);
      await visualPara.click();
      await page.keyboard.type('A bike that works is a small freedom.', { delay });
      await page.keyboard.press('Enter');
      await page.keyboard.type('The second one.', { delay });
      await page.keyboard.press('Enter');
      await page.keyboard.type('- milk', { delay });
      await page.keyboard.press('Enter');
      await page.keyboard.type('bread', { delay });
      await page.waitForTimeout(300);
      assert.deepEqual(
        await lines(),
        ['A bike that works is a small freedom.', 'The second one.', 'milk', 'bread'],
        `typing at ${width}, ${slower}x slower, ${delay} ms between keys`
      );
    }
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    assert.deepEqual(errors, []);
    process.stdout.write(`PASS actual article editor ${width}\n`);
    await page.close();
  }
} finally {
  await browser.close();
}

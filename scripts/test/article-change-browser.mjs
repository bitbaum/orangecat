/**
 * "Change this" on the article reading page, in a real browser.
 *
 * Mounts the published-page renderer and the change panel over a fixture
 * article, with the network and the save replaced, and walks the two ways
 * in: the author says what to change about the part on screen (or the words
 * they selected), sees it and accepts; a reader sends a suggestion, and the
 * author acts on it from the discussion's event.
 *
 *   pnpm run test:article-change-browser
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import tailwind from '@tailwindcss/postcss';
import { chromium } from 'playwright';

const root = process.cwd();
const output = path.resolve(process.env.ARTICLE_CHANGE_ARTIFACTS ?? 'test-results/article-change');
fs.mkdirSync(output, { recursive: true });
const require = createRequire(import.meta.url);
const { build } = require('esbuild');
const postcss = createRequire(require.resolve('@tailwindcss/postcss'))('postcss');
const from = path.join(root, 'src/app/globals.css');
const css = await postcss([tailwind()]).process(fs.readFileSync(from, 'utf8'), { from });

const FILLER = Array.from(
  { length: 14 },
  (_, i) =>
    `Filler paragraph ${i + 1} keeps the page long enough to scroll on a phone and a laptop alike.`
).join('\n\n');
const BODY = `An explanation used to be the expensive part of an education.

## Why online courses failed

The apps that do hold attention have a different problem, and it is a hard one.

- Recall beats rereading for long-term memory.
- Spacing beats cramming every single time.

${FILLER}

The closing paragraph says what a reader can do about it this week.`;

const bundle = await build({
  absWorkingDir: root,
  stdin: {
    resolveDir: root,
    loader: 'jsx',
    contents: `import React from 'react';import{createRoot}from'react-dom/client';
      import LongformPreviewBody from './src/lib/longform/LongformPreviewBody';
      import ArticleChangeDock from './src/components/articles/ArticleChangeDock';
      import '@bitbaum/bip-kit/styles.css';import './src/lib/longform/longform.css';
      const root=createRoot(document.getElementById('app'));
      window.saved=[];window.sent=[];window.inviteKey='a1'.repeat(16);
      window.mount=(mode,body)=>{window.body=body;root.render(
        <div className="mx-auto max-w-[680px] px-4 pb-40">
          <div data-article-body><LongformPreviewBody body={body}/></div>
          <ArticleChangeDock key={mode} isOwner={mode==="author"} invite={mode==="invited"?window.inviteKey:undefined} article={{id:'a1',slug:'fixture',title:'Fixture',body,excerpt:"Summary",visibility:mode==="reader"?"public":"private"}}/>
        </div>)};
      window.mount('author',${JSON.stringify(BODY)});`,
  },
  bundle: true,
  write: false,
  outfile: 'article-change-fixture.js',
  jsx: 'automatic',
  format: 'iife',
  define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.css': 'css' },
  plugins: [
    {
      name: 'article-change-boundaries',
      setup(b) {
        b.onResolve(
          {
            filter:
              /^(next\/(navigation|link|image)|@\/hooks\/useAuth|@\/services\/articles\/update|@\/services\/timeline)$/,
          },
          a => ({ path: a.path, namespace: 'boundary' })
        );
        b.onLoad({ filter: /.*/, namespace: 'boundary' }, a => ({
          resolveDir: root,
          loader: 'jsx',
          contents:
            a.path === '@/hooks/useAuth'
              ? 'export const useAuth=()=>({user:{id:"fixture-reader"}});'
              : a.path === 'next/navigation'
                ? 'export const useRouter=()=>({push(){},refresh(){window.mount("author",window.saved.at(-1).body)}});'
                : a.path === '@/services/articles/update'
                  ? 'export async function updateArticle(article,input){window.saved.push(input);return {success:true}}'
                  : a.path === '@/services/timeline'
                    ? 'export const timelineService={createEvent:async request=>{window.sent.push(request);return {success:true}}};'
                    : a.path === 'next/link'
                      ? 'import React from "react";export default function Link({children,...props}){return <a {...props}>{children}</a>}'
                      : 'import React from "react";export default function Image(props){return <img {...props}/>}',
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
const code = bundle.outputFiles.find(f => f.path.endsWith('.js')).text;
const styles =
  css.css +
  (bundle.outputFiles.find(f => f.path.endsWith('.css'))?.text ?? '') +
  `
@font-face{font-family:Inter;src:url('/fonts/inter.woff2');font-weight:100 900}@font-face{font-family:SpaceGrotesk;src:url('/fonts/heading.woff2');font-weight:300 700}
:root{--font-inter:Inter;--font-heading:SpaceGrotesk}body{margin:0}`;

const REWRITE = 'The apps that hold attention measure the wrong thing.';
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_EXECUTABLE || undefined,
  args: ['--no-sandbox'],
});
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 844 },
      hasTouch: width <= 390,
      isMobile: width <= 390,
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const asked = [];
    const notes = [];
    const questions = [];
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
      if (p === '/api/ai/writing/revise') {
        const request = route.request().postDataJSON();
        asked.push(request);
        // What a careful model returns: the passage, with only the asked part changed.
        const result = request.text.replace(
          'The apps that do hold attention have a different problem, and it is a hard one.',
          REWRITE
        );
        return route.fulfill({ json: { success: true, data: { result } } });
      }
      if (p === '/api/ai/writing/discuss') {
        questions.push(route.request().postDataJSON());
        return route.fulfill({
          json: {
            success: true,
            data: {
              answer: 'The second paragraph claims more than it shows.',
              change: 'Add one concrete example to the second paragraph.',
            },
          },
        });
      }
      if (p === '/api/articles/invite/notes') {
        notes.push(route.request().postDataJSON());
        return route.fulfill({ json: { success: true, data: { id: 'note-1' } } });
      }
      if (p.startsWith('/api/')) {
        throw Error('Unexpected API request ' + p);
      }
      return route.fulfill({
        contentType: 'text/html',
        body: `<meta name="viewport" content="width=device-width,initial-scale=1"><style>${styles}</style><div id="app"></div>`,
      });
    });
    await page.goto('http://change.fixture/articles/fixture');
    await page.evaluate(() =>
      Object.assign(window, { process: { env: { NODE_ENV: 'production' } } })
    );
    await page.addScriptTag({ content: code });
    await page.getByText('An explanation used to be').waitFor({ timeout: 10000 });
    await page.evaluate(() => document.fonts.ready);

    // 1. The author, reading the top of the article, says what to change.
    const open = page.getByRole('button', { name: 'Change something', exact: true });
    const box = await open.boundingBox();
    assert.ok(box.height >= 44, 'the button is a full touch target');
    assert.ok(box.x >= 0 && box.x + box.width <= width, 'the button is on screen');
    await open.click();
    const panel = page.getByRole('dialog', { name: 'What should change here?' });
    await panel.waitFor();
    assert.match(await panel.innerText(), /This part: An explanation used to be/);
    // Speech is the field's own microphone.
    assert.equal(
      await panel.getByRole('button', { name: /dictat|microphone|speak|voice/i }).count(),
      1
    );
    const submit = panel.getByRole('button', { name: 'Show me the change', exact: true });
    assert.ok(await submit.isDisabled(), 'nothing to send until something is said');
    await panel.getByRole('textbox').fill('Say the attention problem in one short sentence.');
    await submit.click();
    await panel.getByRole('button', { name: 'Use this', exact: true }).waitFor();
    assert.equal(asked.at(-1).action, 'instruct');
    assert.ok(asked.at(-1).text.startsWith('An explanation used to be'));
    assert.ok(!asked.at(-1).text.includes('closing paragraph'), 'only the part on screen is sent');
    assert.equal(
      await page.evaluate(() => window.saved.length),
      0,
      'nothing is saved before accepting'
    );
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(scroll <= 0, 'no sideways scroll with the panel open');
    await page.screenshot({ path: path.join(output, `proposal-${width}.png`) });
    await panel.getByRole('button', { name: 'Use this', exact: true }).click();
    await panel.getByText('Changed. The article is updated.').waitFor();
    let saved = await page.evaluate(() => window.saved.at(-1));
    assert.ok(saved.body.includes(REWRITE));
    assert.ok(
      saved.body.includes('The closing paragraph says'),
      'the rest of the article is untouched'
    );
    assert.ok(!saved.body.includes('and it is a hard one'));
    assert.equal(saved.visibility, 'private', 'a private draft stays private');
    // The page now shows the change, and one step puts it back.
    await page.getByText(REWRITE).first().waitFor();
    await panel.getByRole('button', { name: 'Undo', exact: true }).click();
    await panel.getByText('Put back as it was.').waitFor();
    saved = await page.evaluate(() => window.saved.at(-1));
    assert.ok(saved.body.includes('and it is a hard one'));
    await panel.getByRole('button', { name: 'Close', exact: true }).last().click();

    // 2. Selecting words aims at exactly that passage, wherever the screen is.
    await page.evaluate(() => {
      const li = [...document.querySelectorAll('[data-article-body] li')].find(el =>
        el.textContent.includes('Spacing beats cramming')
      );
      const range = document.createRange();
      range.selectNodeContents(li);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    });
    await page.getByRole('button', { name: 'Change this', exact: true }).click();
    assert.match(await panel.innerText(), /This part: Recall beats rereading/);
    assert.doesNotMatch(await panel.innerText(), /more paragraphs|next paragraph/);
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'detached' });

    // 3. A reader suggests; it is sent as a reply that remembers its place.
    await page.evaluate(() => {
      getSelection().removeAllRanges();
      window.mount('reader', window.body);
      scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    });
    await page.waitForTimeout(5200); // past the grace period of the earlier selection
    await page.getByRole('button', { name: 'Suggest a change', exact: true }).click();
    const readerPanel = page.getByRole('dialog', { name: 'What would you change here?' });
    await readerPanel.getByRole('textbox').fill('Name one thing a reader can do today.');
    await readerPanel.getByRole('button', { name: 'Send to the author', exact: true }).click();
    await readerPanel.getByText('Sent. The author sees it', { exact: false }).waitFor();
    const sent = await page.evaluate(() => window.sent.at(-1));
    assert.equal(sent.parentEventId, 'a1');
    assert.equal(sent.description, 'Name one thing a reader can do today.');
    assert.ok(
      sent.metadata.article_suggestion.anchors.some(a => a.startsWith('The closing paragraph'))
    );
    assert.equal(
      await page.evaluate(() => window.saved.length),
      2,
      'a reader never saves the article'
    );
    await page.screenshot({ path: path.join(output, `reader-sent-${width}.png`) });

    // 4. The author acts on it: the same panel, aimed and filled in, nothing saved yet.
    await page.evaluate(
      detail => {
        window.mount('author', window.body);
        setTimeout(
          () => dispatchEvent(new CustomEvent('oc:article-apply-suggestion', { detail })),
          50
        );
      },
      { ...sent.metadata.article_suggestion, note: sent.description }
    );
    await panel.waitFor();
    assert.match(
      await panel.innerText(),
      /This part: Filler paragraph \d+/,
      'aimed where the reader was'
    );
    assert.equal(
      await panel.getByRole('textbox').inputValue(),
      'Name one thing a reader can do today.'
    );

    // 5. Someone invited to a draft sends a note: it goes through the server
    //    with the key from their link, never straight to the timeline.
    await page.evaluate(() => {
      window.mount('invited', window.body);
      scrollTo({ top: 0, behavior: 'instant' });
    });
    await page.getByRole('button', { name: 'Suggest a change', exact: true }).click();
    await readerPanel.getByRole('textbox').fill('Open with the number, not the claim.');
    await readerPanel.getByRole('button', { name: 'Send to the author', exact: true }).click();
    await readerPanel.getByText('Sent. Only you and the author can see it.').waitFor();
    assert.equal(notes.length, 1);
    assert.equal(notes[0].slug, 'fixture');
    assert.equal(notes[0].invite, 'a1'.repeat(16));
    assert.equal(notes[0].note, 'Open with the number, not the claim.');
    assert.ok(notes[0].anchors[0].startsWith('An explanation used to be'));
    assert.equal(
      await page.evaluate(() => window.sent.length),
      1,
      'nothing was posted to the timeline'
    );

    // 6. The author talks with the article: Cat gets the whole text and the
    //    part on screen, changes nothing, and its advice becomes a change on a press.
    await page.evaluate(() => {
      window.mount('author', window.body);
      scrollTo({ top: 0, behavior: 'instant' });
    });
    const savedBefore = await page.evaluate(() => window.saved.length);
    await page.getByRole('button', { name: 'Change something', exact: true }).click();
    await page.getByRole('tab', { name: 'Ask', exact: true }).click();
    const talk = page.getByRole('dialog', { name: 'Ask about this article' });
    await talk.getByRole('button', { name: 'What is the weakest part of this?' }).click();
    await talk.getByText('The second paragraph claims more than it shows.').waitFor();
    assert.equal(questions.length, 1);
    assert.equal(questions[0].text, await page.evaluate(() => window.body));
    assert.ok(questions[0].focus.startsWith('An explanation used to be'));
    assert.deepEqual(questions[0].messages, [
      { role: 'user', content: 'What is the weakest part of this?' },
    ]);
    assert.equal(
      await talk.evaluate(el => el.scrollWidth <= el.clientWidth),
      true,
      'the talk fits the panel'
    );
    await page.screenshot({ path: path.join(output, `ask-${width}.png`) });
    await talk.getByRole('button', { name: 'Make this change', exact: true }).click();
    assert.equal(
      await panel.getByRole('textbox').inputValue(),
      'Add one concrete example to the second paragraph.'
    );
    assert.equal(
      await page.evaluate(() => window.saved.length),
      savedBefore,
      'asking saved nothing'
    );
    await page.screenshot({ path: path.join(output, `ask-to-change-${width}.png`) });

    assert.deepEqual(errors, []);
    process.stdout.write(`PASS article change ${width}\n`);
    await page.close();
  }
} finally {
  await browser.close();
}

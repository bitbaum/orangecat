// Temporary: what does the live sign-in page say when the E2E account signs in?
const { chromium } = require('@playwright/test');
(async () => {
  const base = process.env.E2E_BASE_URL;
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const seen = [];
  page.on('response', async r => {
    const u = r.url();
    if (/auth|token|captcha|verify/i.test(u) && r.request().method() !== 'GET') {
      let body = '';
      try { body = (await r.text()).slice(0, 300); } catch {}
      // Never print tokens: keep only error-shaped fields.
      const safe = body.replace(/"(access_token|refresh_token|provider_token)":"[^"]*"/g, '"$1":"<hidden>"').replace(/eyJ[A-Za-z0-9._-]{20,}/g, '<jwt>');
      seen.push(`${r.status()} ${r.request().method()} ${u.split('?')[0]} ${r.status() >= 400 ? safe : ''}`);
    }
  });
  page.on('console', m => { if (m.type() === 'error') seen.push('console: ' + m.text().slice(0, 200)); });
  await page.goto(`${base}/auth?mode=login`, { waitUntil: 'domcontentloaded' });
  await page.locator('input[type="email"]:visible').first().waitFor({ timeout: 20000 });
  console.log('[probe] form text:', (await page.locator('form').first().innerText()).replace(/\s+/g, ' ').slice(0, 300));
  await page.locator('input[type="email"]:visible').first().fill(process.env.E2E_USER_EMAIL);
  await page.locator('input[type="password"]:visible').first().fill(process.env.E2E_USER_PASSWORD);
  await page.locator('form button[type="submit"]:visible').first().click();
  await page.waitForTimeout(12000);
  console.log('[probe] url after:', page.url().split('?')[0]);
  console.log('[probe] alerts:', (await page.locator('[role="alert"], [role="status"], [aria-live]').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').slice(0, 200)).filter(Boolean).join(' | ') || '(none)');
  console.log('[probe] page text:', (await page.locator('main, body').first().innerText()).replace(/\s+/g, ' ').slice(0, 500));
  for (const s of seen) console.log('[probe] net:', s);
  await browser.close();
})().catch(e => { console.log('[probe] crashed:', e.message); process.exit(0); });

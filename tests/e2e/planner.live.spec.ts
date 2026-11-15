/**
 * The planner, checked on the live site, signed in as the E2E account: the
 * calendar and the to-do list as one, a calendar linked by its iCal address,
 * a service's free times, and a task handed to a bot.
 *
 * Why live: on 15 Nov 2026 linking a calendar had been off for a day and the
 * unit tests were green throughout, because what was broken was a switch in
 * production, not a function. Only a signed-in run against what is deployed
 * says whether a person can do the thing.
 *
 * It writes one task and one entry named "E2E planner …", and removes them.
 * The linked calendar is the account's own OrangeCat feed, so the real fetch
 * and the real reader run with no outside service to depend on.
 */
import { test, expect, type Page } from '@playwright/test';
import { requireE2ECredentials } from './helpers/credentials';

const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const ZONE = 'Europe/Zurich';

async function signIn(page: Page) {
  const { email, password } = requireE2ECredentials();
  await page.goto(`${baseURL}/auth?mode=login`, { waitUntil: 'domcontentloaded' });
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForURL(/\/(dashboard|timeline|onboarding)/, { timeout: 20000 });
}

interface Answer {
  status: number;
  body: { success?: boolean; data?: unknown; error?: { message?: string } } | null;
}

/** A call made by the page itself, so it carries the person's session. */
async function api(page: Page, method: string, path: string, json?: unknown): Promise<Answer> {
  return page.evaluate(
    async ({ method, path, json }) => {
      const res = await fetch(path, {
        method,
        headers: json === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: json === undefined ? undefined : JSON.stringify(json),
      });
      return { status: res.status, body: await res.json().catch(() => null) };
    },
    { method, path, json }
  );
}

const say = (what: string, detail: unknown = '') =>
  console.log(
    `[planner.live] ${what}`,
    typeof detail === 'string' ? detail : JSON.stringify(detail)
  );

test.describe('Planner (live)', () => {
  test.setTimeout(240_000);

  test('calendar, to-do, a linked calendar, free times and a handover work for a signed-in person', async ({
    page,
  }) => {
    await page.goto(`${baseURL}/dashboard/calendar`, { waitUntil: 'domcontentloaded' });
    if (/\/auth/.test(page.url())) {
      await signIn(page);
      await page.goto(`${baseURL}/dashboard/calendar`, { waitUntil: 'domcontentloaded' });
    }
    const stamp = Date.now().toString(36);
    const taskTitle = `E2E planner task ${stamp}`;
    const entryTitle = `E2E planner entry ${stamp}`;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date());
    const calendar = () =>
      api(page, 'GET', `/api/calendar?from=${today}&to=${today}&zone=${encodeURIComponent(ZONE)}`);
    type Row = {
      title: string;
      source: string;
      taskId?: string;
      entryId?: string;
      calendarName?: string;
    };
    const rowsOf = (a: Answer) =>
      ((a.body?.data as { byDay?: Array<{ rows: Row[] }> } | undefined)?.byDay ?? []).flatMap(
        d => d.rows
      );

    let taskId: string | undefined;
    let entryId: string | undefined;
    let linkedId: string | undefined;
    let shareMadeHere = false;
    let madeBotId: string | undefined;
    try {
      // ---- 1. A to-do for today shows in the calendar, with the id that acts on it.
      await test.step('a task due today is in the calendar and can be acted on there', async () => {
        const added = await api(page, 'POST', '/api/planner/tasks', {
          title: taskTitle,
          day: today,
          zone: ZONE,
        });
        expect(added.status, JSON.stringify(added.body)).toBeLessThan(300);
        const row = rowsOf(await calendar()).find(r => r.title === taskTitle);
        expect(row, 'the task is on today in the calendar').toBeTruthy();
        expect(row?.taskId, 'its row carries the task id').toBeTruthy();
        taskId = row?.taskId;
        say('task in calendar', row);
      });

      // ---- 2. An entry of one's own, late today so it is still ahead.
      await test.step('an entry is added to the calendar', async () => {
        const added = await api(page, 'POST', '/api/calendar', {
          title: entryTitle,
          start: `${today}T23:00`,
          minutes: 30,
          zone: ZONE,
        });
        expect(added.status, JSON.stringify(added.body)).toBeLessThan(300);
        entryId = (added.body?.data as { id?: string } | undefined)?.id;
        expect(entryId).toBeTruthy();
      });

      // ---- 3. The page: the to-do line, and a task's sheet with its actions.
      await test.step('the calendar page offers the to-do list and acts on a task', async () => {
        await page.reload({ waitUntil: 'domcontentloaded' });
        const line = page.locator('a[href="/dashboard/tasks"]', { hasText: 'To-do' }).first();
        await expect(line).toBeVisible({ timeout: 30000 });
        say('to-do line', (await line.innerText()).replace(/\s+/g, ' '));
        await page.getByText(taskTitle).last().click();
        await expect(page.getByRole('button', { name: 'Done', exact: true })).toBeVisible({
          timeout: 15000,
        });
        await page.getByRole('button', { name: 'Give it a time' }).click();
        const lineInput = page
          .locator(
            'input[aria-label="Add to your calendar"], textarea[aria-label="Add to your calendar"]'
          )
          .first();
        await expect(lineInput).toHaveValue(taskTitle, { timeout: 15000 });
        await page.keyboard.press('Escape');
      });

      // ---- 4. Link a calendar by its iCal address: the account's own feed.
      await test.step('a calendar linked by its iCal address is read and shown', async () => {
        const before = await api(page, 'GET', '/api/calendar/share');
        let https = (before.body?.data as { links?: { https?: string } | null } | undefined)?.links
          ?.https;
        if (!https) {
          const made = await api(page, 'POST', '/api/calendar/share');
          expect(made.status, JSON.stringify(made.body)).toBeLessThan(300);
          https = (made.body?.data as { links?: { https?: string } } | undefined)?.links?.https;
          shareMadeHere = true;
        }
        expect(https, 'the account has a feed address').toBeTruthy();
        const feed = await page.request.get(https as string);
        expect(feed.status(), 'the feed answers').toBe(200);
        expect(await feed.text()).toContain(entryTitle);

        const linked = await api(page, 'POST', '/api/calendar/linked', {
          url: https,
          name: 'E2E self',
        });
        say('link answer', { status: linked.status, body: linked.body });
        expect(linked.status, linked.body?.error?.message ?? '').toBe(201);
        const data = linked.body?.data as { calendar?: { id?: string }; events?: number };
        linkedId = data?.calendar?.id;
        expect(data?.events ?? 0, 'the linked file was read and has the entry').toBeGreaterThan(0);
        const shown = rowsOf(await calendar()).find(
          r => r.source === 'linked' && r.title === entryTitle
        );
        expect(shown, 'the linked calendar’s event shows in the calendar').toBeTruthy();
        say('linked event shown', shown);
      });

      // ---- 5. Free times of a real service, when one is public.
      await test.step('a public service says when it is free', async () => {
        const list = await api(page, 'GET', '/api/services?limit=5');
        const rows = (Array.isArray(list.body?.data) ? list.body?.data : []) as Array<{
          id?: string;
          status?: string;
        }>;
        const service = rows.find(s => s.id && s.status === 'active');
        if (!service) {
          say(
            'free times',
            `no active service to ask (list answered ${list.status}, ${rows.length} rows)`
          );
          return;
        }
        const tomorrow = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(
          new Date(Date.now() + 2 * 86_400_000)
        );
        const free = await api(
          page,
          'GET',
          `/api/bookings/slots?bookable_id=${service.id}&day=${tomorrow}&zone=${ZONE}`
        );
        say('free times', { status: free.status, data: free.body?.data });
        expect(free.status).toBe(200);
        expect(Array.isArray((free.body?.data as { times?: unknown })?.times)).toBe(true);
      });

      // ---- 6. Hand the task to a bot, when the account has one.
      await test.step('a task is handed to a bot, or the reason it cannot be is said', async () => {
        const profile = await api(page, 'GET', '/api/profile');
        const userId = (profile.body?.data as { id?: string } | undefined)?.id ?? null;
        const listed = userId
          ? await api(
              page,
              'GET',
              `/api/ai-assistants?limit=50&user_id=${encodeURIComponent(userId)}`
            )
          : null;
        const bots = {
          userId,
          rows: (Array.isArray(listed?.body?.data) ? listed?.body?.data : []) as Array<{
            id: string;
          }>,
        };
        say('own bots', { known: !!bots.userId, count: bots.rows.length });
        expect(taskId && userId, 'a task and a signed-in person to hand it over for').toBeTruthy();
        let botId = bots.rows[0]?.id;
        if (!botId) {
          // No bot of its own yet: a private one, made for this check and removed after.
          const made = await api(page, 'POST', '/api/ai-assistants', {
            title: `E2E planner bot ${stamp}`,
            system_prompt: 'You are a test bot. Answer in one short sentence.',
          });
          say('bot made', { status: made.status, error: made.body?.error?.message });
          expect(made.status, JSON.stringify(made.body)).toBeLessThan(300);
          botId = (made.body?.data as { id?: string } | undefined)?.id;
          madeBotId = botId;
        }
        expect(botId).toBeTruthy();
        const handed = await api(page, 'POST', `/api/planner/tasks/${taskId}/delegate`, {
          assistantId: botId,
        });
        say('handover answer', { status: handed.status, body: handed.body });
        if (handed.status === 400) {
          // No AI key of its own: refused in words, and the task is untouched.
          expect(handed.body?.error?.message ?? '').toMatch(/own AI key|already working/);
          return;
        }
        expect(handed.status).toBe(200);
        // The bot works after the answer: look for what it reports.
        let state = 'working';
        let note: string | null = null;
        for (let i = 0; i < 20 && state === 'working'; i++) {
          await page.waitForTimeout(6000);
          const list = await api(
            page,
            'GET',
            `/api/planner/tasks?zone=${encodeURIComponent(ZONE)}`
          );
          const task = (
            (
              list.body?.data as {
                tasks?: Array<{
                  id: string;
                  delegate?: { state: string; note: string | null } | null;
                }>;
              }
            )?.tasks ?? []
          ).find(t => t.id === taskId);
          state = task?.delegate?.state ?? 'gone';
          note = task?.delegate?.note ?? null;
        }
        say('handover result', { state, note });
        expect(['reported', 'failed', 'gone']).toContain(state);
      });
    } finally {
      // Leave the account as it was found.
      if (madeBotId) {
        say('cleanup bot', (await api(page, 'DELETE', `/api/ai-assistants/${madeBotId}`)).status);
      }
      if (linkedId) {
        say(
          'cleanup linked',
          (await api(page, 'DELETE', `/api/calendar/linked/${linkedId}`)).status
        );
      }
      if (shareMadeHere) {
        say('cleanup share', (await api(page, 'DELETE', '/api/calendar/share')).status);
      }
      if (entryId) {
        say('cleanup entry', (await api(page, 'DELETE', `/api/calendar/${entryId}`)).status);
      }
      if (taskId) {
        say('cleanup task', (await api(page, 'POST', `/api/planner/tasks/${taskId}/done`)).status);
      }
    }
  });
});

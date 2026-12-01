import { test, expect, type Page } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';

const data = (f: string) => JSON.parse(readFileSync(`src/data/${f}`, 'utf8'));
const selection = data('selection.json') as Record<string, { included: boolean; status?: string; featured?: boolean }>;
const raw = data('repos.raw.json') as { repos: { name: string }[] };
const site = data('site.json');
const included = Object.entries(selection).filter(([, s]) => s.included).map(([n]) => n);
const excluded = raw.repos.map((r) => r.name).filter((n) => selection[n]?.included !== true);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  return problems;
}

for (const path of ['/', ...included.map((n) => `/projects/${slug(n)}/`), '/404.html']) {
  test(`${path} loads with no console errors and no sideways scroll`, async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto(path, { waitUntil: 'networkidle' });
    await expect(page.locator('h1').first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(problems).toEqual([]);
  });
}

test('the home page says who, what and how to get in touch', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#hero-name')).toContainText('Davis');
  await expect(page.getByRole('link', { name: /See my projects/ })).toBeVisible();
  await expect(page.locator('#contact a[href^="https://mail.google.com/"]')).toBeVisible();
  await expect(page.locator(`#contact a[href="mailto:${site.email}"]`)).toBeVisible();
  await expect(page.locator(`#contact a[href="${site.linkedin}"]`)).toBeVisible();
  await expect(page.locator(`#contact a[href="${site.github}"]`)).toBeVisible();
});

test('every included project is on the home page and links to its write-up', async ({ page }) => {
  await page.goto('/');
  for (const name of included) {
    const link = page.locator(`#work a[href$="/projects/${slug(name)}/"]`).first();
    await expect(link, name).toBeAttached();
  }
  await expect(page.locator('#work [data-groups]')).toHaveCount(included.length);
});

test('featured projects show a real screenshot that loads', async ({ page }) => {
  await page.goto('/');
  const imgs = page.locator('.row .shot img');
  const n = await imgs.count();
  expect(n).toBeGreaterThan(2);
  for (let i = 0; i < n; i++) {
    await imgs.nth(i).scrollIntoViewIfNeeded();
    await expect.poll(() => imgs.nth(i).evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  }
});

test('without JavaScript every project is still visible', async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.locator('#work [data-groups]:visible')).toHaveCount(included.length);
  await ctx.close();
});

test('unfinished and unpublished work is labelled', async ({ page }) => {
  for (const name of included.filter((n) => selection[n].status === 'in-progress')) {
    await page.goto(`/projects/${slug(name)}/`);
    await expect(page.locator('.badge', { hasText: 'In progress' })).toBeVisible();
    await expect(page.getByText('still being built', { exact: false })).toBeVisible();
  }
  const local = Object.keys(data('local-sources.json')).filter((n) => included.includes(n));
  for (const name of local) {
    await page.goto(`/projects/${slug(name)}/`);
    await expect(page.locator('.badge', { hasText: 'Source code unpublished' })).toBeVisible();
  }
});

test('no placeholder text and no excluded repo anywhere in the built site', async () => {
  const files: string[] = [];
  const walk = (d: string) => readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : /\.(html|js|json|xml|txt)$/.test(e.name) && files.push(`${d}/${e.name}`)));
  walk('dist');
  const all = files.map((f) => readFileSync(f, 'utf8')).join('\n');
  expect(all).not.toMatch(/needs input/i);
  for (const name of excluded) expect(all.includes(name), `${name} leaked into dist`).toBe(false);
});

test('keyboard users get a skip link first', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip')).toBeFocused();
});

test('the toolbox lists every detected skill and its tabs filter by area', async ({ page }) => {
  const sel = data('selection.json');
  const hidden = ['Slack integrations', 'Jira', 'Excel automation']; // left out of the toolbox on purpose
  const detected = data('skills.generated.json').skills.filter((s: any) => Object.keys(s.repos).some((r) => sel[r]?.included) && !hidden.includes(s.name));
  await page.goto('/');
  await page.locator('#toolbox .tools > summary').click();
  await page.locator('#toolbox .tb__rest summary').click();
  const tiles = page.locator('#toolbox .tile');
  const chips = page.locator('#toolbox .tb__box .chip');
  expect((await tiles.count()) + (await chips.count())).toBe(detected.length);
  await page.locator('#toolbox').getByRole('button', { name: /^Security/ }).click();
  const shown = page.locator('#toolbox .tile:visible');
  const n = await shown.count();
  expect(n).toBeGreaterThan(5);
  for (let i = 0; i < n; i++) await expect(shown.nth(i)).toHaveAttribute('data-groups', 'security');
});

test('every project page opens with a summary', async ({ page }) => {
  const pitches = data('pitches.json');
  for (const name of included) {
    expect(pitches[name], `${name} has no pitch`).toBeTruthy();
    await page.goto(`/projects/${slug(name)}/`);
    await expect(page.locator('.proj__tldr')).toHaveText(pitches[name].hook);
    await expect(page.getByRole('heading', { name: 'What I built' })).toBeVisible();
  }
});

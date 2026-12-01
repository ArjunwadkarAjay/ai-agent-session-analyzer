import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';

test.use({ locale: 'en-US' });

async function loadSamples(page: Page) {
  await page.goto('/#/sources');
  await page.getByRole('button', { name: 'Load sample sessions' }).click();
  await expect(page).toHaveURL(/#\/sessions/);
}

test('get started → samples → inspect a session → export HTML/PDF → import back', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Understand how your coding agents/ })).toBeVisible();
  await page.getByRole('button', { name: 'Try with sample sessions' }).click();
  await expect(page).toHaveURL(/#\/sessions/);
  await expect(page.locator('a[href^="#/sessions/"]')).toHaveCount(8);

  await page.getByText('Add rate limiting to the login endpoint').click();
  await expect(page.getByRole('tree', { name: 'Span tree' })).toBeVisible();
  await expect(page.getByRole('treeitem').filter({ hasText: 'Find existing rate limit utilities' }).first()).toBeVisible();
  for (const tab of ['Timeline', 'Conversation', 'Files', 'Metrics', 'Evals', 'Insights']) {
    await page.getByRole('tab', { name: new RegExp(tab) }).click();
  }
  await page.getByRole('tab', { name: /Metrics/ }).click();
  await expect(page.getByText('Quality score ·')).toBeVisible();

  await page.getByRole('button', { name: /Export & share/ }).click();
  await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
  await expect(page.getByText('Summary only', { exact: true })).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^HTML report/ }).click()]);
  const html = fs.readFileSync((await download.path())!, 'utf8');
  expect(html).toContain('asa-session-data');
  const [pdf] = await Promise.all([page.waitForEvent('download', { timeout: 30_000 }), page.getByRole('button', { name: /^PDF report/ }).click()]);
  expect(fs.readFileSync((await pdf.path())!).subarray(0, 4).toString()).toBe('%PDF');
  await page.keyboard.press('Escape');

  page.once('dialog', (d) => d.accept());
  await page.goto('/#/sessions');
  await page.getByRole('button', { name: /Clear all local data/ }).click();
  await page.goto('/#/import');
  await page.locator('input[type=file]').setInputFiles({ name: 'shared.html', mimeType: 'text/html', buffer: Buffer.from(html) });
  await expect(page.getByRole('heading', { level: 1, name: 'Add rate limiting to the login endpoint' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('select sessions → floating compare bar → compare and dashboard', async ({ page }) => {
  await loadSamples(page);
  const boxes = page.getByRole('checkbox', { name: 'Select for comparison' });
  await boxes.nth(0).click();
  await boxes.nth(1).click();
  const bar = page.getByRole('region', { name: '2 selected' });
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: 'Compare' }).click();
  await expect(page.getByText('Score profile')).toBeVisible();
  await expect(page.getByText('Tool-call sequences')).toBeVisible();
  await page.goto('/#/dashboard');
  await expect(page.getByText('Repeated workflows')).toBeVisible();
  await page.goto('/#/lab');
  await expect(page.getByText('Bundled analysis skills')).toBeVisible();
});

test('theme mode and accent persist across reloads', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Appearance & language' }).click();
  await page.getByRole('radio', { name: 'Dark' }).click();
  await page.getByRole('radio', { name: 'Teal' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'teal');
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'teal');
  // Graphite (default) removes the attribute
  await page.getByRole('button', { name: 'Appearance & language' }).click();
  await page.getByRole('radio', { name: 'Graphite' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-accent', /.+/);
});

test('language switching: Arabic is RTL, Japanese is translated, choice persists', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Appearance & language' }).click();
  await page.getByTestId('language-select').selectOption('ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'الجلسات', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.getByRole('button', { name: 'المظهر واللغة' }).click();
  await page.getByTestId('language-select').selectOption('ja');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'セッション', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goto('/#/sources');
  await page.getByRole('button', { name: 'サンプルセッションを読み込む' }).click();
  await expect(page).toHaveURL(/#\/sessions/);
  await expect(page.getByRole('heading', { level: 1, name: 'セッション' })).toBeVisible();
});

import { test, expect } from '@playwright/test';
import fs from 'node:fs';

test('load samples, inspect a session, export HTML and import it back', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Load sample sessions' }).click();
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

  await page.getByRole('button', { name: /Export \/ Share/ }).click();
  await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
  await expect(page.getByText('Summary only.')).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^HTML report/ }).click()]);
  const file = await download.path();
  const html = fs.readFileSync(file!, 'utf8');
  expect(html).toContain('asa-session-data');
  const [pdf] = await Promise.all([page.waitForEvent('download', { timeout: 30_000 }), page.getByRole('button', { name: /^PDF report/ }).click()]);
  expect(fs.readFileSync((await pdf.path())!).subarray(0, 4).toString()).toBe('%PDF');
  await page.keyboard.press('Escape');

  // remove all data, then import the exported HTML
  page.once('dialog', (d) => d.accept());
  await page.goto('/#/sessions');
  await page.getByRole('button', { name: /Clear all local data/ }).click();
  await page.goto('/#/import');
  await page.locator('input[type=file]').setInputFiles({ name: 'shared.html', mimeType: 'text/html', buffer: Buffer.from(html) });
  await expect(page.getByRole('heading', { level: 1, name: 'Add rate limiting to the login endpoint' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('compare two sessions and view the dashboard', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Load sample sessions' }).click();
  const boxes = page.getByRole('checkbox', { name: 'Select for comparison' });
  await boxes.nth(0).click();
  await boxes.nth(1).click();
  await page.getByRole('button', { name: /Compare \(2\)/ }).click();
  await expect(page.getByText('Score profile')).toBeVisible();
  await expect(page.getByText('Tool-call sequences')).toBeVisible();
  await page.goto('/#/dashboard');
  await expect(page.getByText('Repeated workflows')).toBeVisible();
  await page.goto('/#/lab');
  await expect(page.getByText('Bundled analysis skills')).toBeVisible();
});

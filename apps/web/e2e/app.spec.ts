import { test, expect, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_ZIP = path.join(here, '.fixtures', 'sessions.zip');

test.use({ locale: 'en-US' });

/** LiteLLM's price list is fetched on every load; serve a small, fixed copy so tests are deterministic. */
const PRICES = {
  sample_spec: { input_cost_per_token: 0, output_cost_per_token: 0 },
  'claude-sonnet-4-5-20250929': { input_cost_per_token: 3e-6, output_cost_per_token: 1.5e-5, cache_read_input_token_cost: 3e-7, cache_creation_input_token_cost: 3.75e-6, mode: 'chat' },
  'claude-sonnet-4-5': { input_cost_per_token: 3e-6, output_cost_per_token: 1.5e-5, mode: 'chat' },
  'gpt-5': { input_cost_per_token: 1.25e-6, output_cost_per_token: 1e-5, cache_read_input_token_cost: 1.25e-7, mode: 'chat' },
  ...Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`filler-model-${i}`, { input_cost_per_token: 1e-6, output_cost_per_token: 2e-6, mode: 'chat' }])),
};
test.beforeEach(async ({ page }) => {
  await page.route('https://raw.githubusercontent.com/BerriAI/litellm/**', (r) => r.fulfill({ json: PRICES }));
});

async function importFixtures(page: Page) {
  await page.goto('/#/import');
  await page.locator('input[type=file]').setInputFiles(FIXTURE_ZIP);
  await expect(page).toHaveURL(/#\/sessions/);
}

test('get started → import sessions → inspect a session → export HTML/PDF → import back', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Understand how your coding agents/ })).toBeVisible();
  // sample data is gone from the website
  await expect(page.getByRole('button', { name: /sample/i })).toHaveCount(0);
  await page.getByRole('button', { name: 'Import a shared report' }).click();
  await expect(page).toHaveURL(/#\/import/);
  await page.locator('input[type=file]').setInputFiles(FIXTURE_ZIP);
  await expect(page).toHaveURL(/#\/sessions/);
  await expect(page.getByText('Add rate limiting to the login endpoint')).toBeVisible();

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
  await page.goto('/#/settings');
  await page.getByRole('tab', { name: 'Data & backup' }).click();
  await page.getByRole('button', { name: /Clear all local data/ }).click();
  await page.goto('/#/import');
  await page.locator('input[type=file]').setInputFiles({ name: 'shared.html', mimeType: 'text/html', buffer: Buffer.from(html) });
  await expect(page.getByRole('heading', { level: 1, name: 'Add rate limiting to the login endpoint' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('importing the same sessions twice never adds a second copy', async ({ page }) => {
  await importFixtures(page);
  const first = await page.getByText(/^Imported: \d+ new/).textContent();
  const total = Number(/(\d+) new/.exec(first!)![1]);
  expect(total).toBeGreaterThan(1);
  await page.goto('/#/import');
  await page.locator('input[type=file]').setInputFiles(FIXTURE_ZIP);
  await expect(page.getByText(`Nothing new: ${total} already loaded and up to date`)).toBeVisible();
  await page.goto('/#/sources');
  const rows = page.getByRole('listitem').filter({ hasText: 'imported files' });
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(`${total} sessions`);
});

test('select sessions → floating compare bar → compare and dashboard', async ({ page }) => {
  await importFixtures(page);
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
});

test('pricing comes from LiteLLM; methodology explains the score in steps', async ({ page }) => {
  await importFixtures(page);
  await page.goto('/#/settings');
  await expect(page.getByTestId('price-status')).toContainText('Live from LiteLLM');
  const row = page.getByRole('row').filter({ hasText: 'claude-sonnet-4-5-20250929' });
  await expect(row).toContainText('$3');
  await expect(row).toContainText('LiteLLM');
  await page.getByPlaceholder('Look up any model id…').fill('gpt-5');
  await expect(page.getByRole('row').filter({ hasText: /^gpt-5/ }).first()).toContainText('$1.25');

  await page.goto('/#/methodology');
  await expect(page.getByText('How the quality score works')).toBeVisible();
  // details are collapsed until opened
  await expect(page.getByText('Starts at 85')).toHaveCount(0);
  await page.getByRole('button', { name: /^Efficiency/ }).click();
  await expect(page.getByText('Starts at 85')).toBeVisible();
  await expect(page.getByText('Up to +15 for a high cache-hit ratio')).toBeVisible();
});

test('data source warnings stay compact until expanded', async ({ page }) => {
  await page.goto('/#/sources');
  await page.getByRole('radio', { name: 'macOS' }).click();
  await page.getByRole('button', { name: /VS Code Copilot Chat/ }).click();

  const firstRowHeights = await page.getByTestId('agent-source-card').evaluateAll((cards) => cards.slice(0, 3).map((card) => card.getBoundingClientRect().height));
  expect(new Set(firstRowHeights).size).toBe(1);

  const warning = page.getByTestId('picker-warning-toggle');
  await expect(warning).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('picker-warning-details')).toHaveCount(0);

  await warning.click();
  const details = page.getByTestId('picker-warning-details');
  await expect(warning).toHaveAttribute('aria-expanded', 'true');
  await expect(details).toContainText('Chrome blocks ~/Library in the folder picker');
  await expect(details.getByText(/rsync -a/)).toBeVisible();
});

test('Agent Lab: npx skills command follows agent and scope; project scope warns about folders', async ({ page }) => {
  await page.goto('/#/lab');
  const cmd = page.getByTestId('skills-command');
  await expect(cmd).toHaveText('npx skills add ArjunwadkarAjay/ai-agent-session-analyzer -a claude-code -g -y');
  await page.getByRole('button', { name: 'Codex', exact: true }).click();
  await expect(cmd).toHaveText('npx skills add ArjunwadkarAjay/ai-agent-session-analyzer -a claude-code -a codex -g -y');
  await page.getByRole('radio', { name: 'This project only' }).click();
  await expect(cmd).toHaveText('npx skills add ArjunwadkarAjay/ai-agent-session-analyzer -a claude-code -a codex -y');
  await expect(page.getByTestId('project-scope-warning')).toContainText('same folder');
  await page.getByRole('radio', { name: 'Local agent' }).click();
  const bridgeAppUrl = new URL('/#/lab', page.url()).toString();
  await expect(page.getByTestId('bridge-command')).toHaveText(`npx -y github:ArjunwadkarAjay/ai-agent-session-analyzer --app ${bridgeAppUrl}`);
});

test('assistant panel answers about the open session and citations jump to the span', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('asa-settings', JSON.stringify({ provider: 'openai', model: 'gpt-5' })));
  await page.route('https://api.openai.com/v1/chat/completions', async (route) => {
    const body = route.request().postDataJSON();
    const system = body.messages[0].content as string;
    const id = system.match(/\[#([^\]]+)\] TOOL /)![1];
    const chunks = ['The agent ', `first searched [#${id}] `, 'and then edited the router.'];
    const sse = chunks.map((c) => `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`).join('') + 'data: [DONE]\n\n';
    await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: sse });
  });
  await importFixtures(page);
  await page.getByText('Add rate limiting to the login endpoint').click();
  await page.getByRole('tab', { name: /Metrics/ }).click();
  await page.keyboard.press('ControlOrMeta+j');
  const panel = page.getByTestId('assistant-panel');
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId('assistant-context')).toContainText('Add rate limiting');
  await panel.getByRole('radio', { name: 'API key' }).click();
  await panel.getByLabel('API key').fill('sk-test');
  await panel.getByRole('button', { name: 'Summarize what happened in this session' }).click();
  const answer = panel.getByTestId('assistant-message');
  await expect(answer).toContainText('and then edited the router.');
  await answer.getByTestId('citation').click();
  await expect(page).toHaveURL(/tab=trace/);
  await expect(page.getByRole('treeitem', { selected: true })).toBeVisible();
});

test('bridge: one-click pairing link connects; agent runs in the launch folder and chats', async ({ page }) => {
  const port = 47500 + Math.floor(Math.random() * 300);
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'asa-e2e-proj-'));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'asa-e2e-home-'));
  fs.mkdirSync(path.join(home, '.claude', 'skills', 'asa-run-job'), { recursive: true });
  fs.writeFileSync(path.join(home, '.claude', 'skills', 'asa-run-job', 'SKILL.md'), '---\nname: asa-run-job\n---\n');
  const stub = path.join(here, '../../../packages/bridge/test/stub-agent.mjs');
  const proc: ChildProcess = spawn('node', [path.join(here, '../../../packages/bridge/bin/bridge.mjs'), '--port', String(port), '--token', 'e2e-token', '--no-open', '--no-record', '--app', 'http://localhost:4173/'], {
    cwd: project,
    env: { ...process.env, ASA_HOME: home, ASA_ACP_CLAUDE_CODE: `node ${stub}` },
  });
  try {
    const pairUrl = await new Promise<string>((res, rej) => {
      let out = '';
      proc.stdout!.on('data', (d) => {
        out += d.toString();
        const m = out.match(/(http:\/\/localhost:4173\/#\/\?bridge=\S+)/);
        if (m) res(m[1]);
      });
      proc.on('exit', () => rej(new Error(out)));
    });
    await page.goto(pairUrl.replace('http://localhost:4173/', '/'));
    await expect(page.getByText('Local bridge connected')).toBeVisible();
    await expect(page).not.toHaveURL(/token=/);
    await page.goto('/#/lab');
    const connected = page.getByTestId('bridge-connected');
    await expect(connected).toContainText(fs.realpathSync(project).split(path.sep).pop()!);
    await expect(connected.getByTestId('skills-visible')).toContainText('globally');

    await page.getByRole('button', { name: 'Assistant' }).click();
    const panel = page.getByTestId('assistant-panel');
    await panel.getByPlaceholder('Ask about this session…').fill('hello');
    await panel.getByRole('button', { name: 'Send' }).click();
    await expect(panel.getByTestId('assistant-message')).toContainText('verdict');
  } finally {
    proc.kill();
  }
});

test('deployed GitHub Pages app: bridge WebSocket needs Local Network Access, then ACP chat works', async ({ page, context }) => {
  // Serve this build at the real GitHub Pages origin so Chrome applies the same rules as the
  // deployed site: an HTTPS public origin opening ws://localhost needs Local Network Access.
  const ORIGIN = 'https://arjunwadkarajay.github.io';
  await context.route(`${ORIGIN}/ai-agent-session-analyzer/**`, async (route) => {
    const p = new URL(route.request().url()).pathname.replace('/ai-agent-session-analyzer/', '/');
    await route.fulfill({ response: await route.fetch({ url: `http://localhost:4173${p}` }) });
  });
  const port = 47100 + Math.floor(Math.random() * 300);
  const stub = path.join(here, '../../../packages/bridge/test/stub-agent.mjs');
  const proc: ChildProcess = spawn('node', [path.join(here, '../../../packages/bridge/bin/bridge.mjs'), '--port', String(port), '--token', 'gh-token', '--no-open', '--no-record'], {
    cwd: fs.mkdtempSync(path.join(os.tmpdir(), 'asa-e2e-gh-')),
    env: { ...process.env, ASA_HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'asa-e2e-ghh-')), ASA_ACP_CLAUDE_CODE: `node ${stub}` },
  });
  try {
    const pairUrl = await new Promise<string>((res, rej) => {
      let out = '';
      proc.stdout!.on('data', (d) => {
        out += d.toString();
        const m = out.match(/(https:\/\/arjunwadkarajay\.github\.io\/ai-agent-session-analyzer\/#\/lab\?bridge=ws%3A%2F%2Flocalhost\S+)/);
        if (m) res(m[1]);
      });
      proc.on('exit', () => rej(new Error(out)));
    });
    // Without the permission the browser refuses the socket. Depending on the Chrome build the
    // permission starts as "ask" (generic error that says to choose Allow) or "denied" (callout
    // explaining where to allow it); either way the user is told what to do.
    await page.goto(pairUrl);
    await expect(page.getByTestId('lna-denied').or(page.getByRole('alert'))).toContainText(/Allow/);
    // When access was already blocked, the app shows this site's settings page address to copy
    // (websites can't open chrome:// pages themselves).
    if (await page.getByTestId('lna-denied').isVisible()) {
      await expect(page.getByTestId('lna-settings-url')).toHaveText('chrome://settings/content/siteDetails?site=https%3A%2F%2Farjunwadkarajay.github.io');
    }
    // The user allows access ("Apps on this device"); the app notices and reconnects on its own.
    await context.grantPermissions(['local-network-access'], { origin: ORIGIN });
    const connected = page.getByTestId('bridge-connected');
    await expect(connected).toBeVisible({ timeout: 20_000 });
    // ACP over the WebSocket: the assistant's message reaches the agent and the reply streams back.
    await page.getByRole('button', { name: 'Assistant' }).click();
    const panel = page.getByTestId('assistant-panel');
    await panel.getByPlaceholder('Ask about this session…').fill('hello');
    await panel.getByRole('button', { name: 'Send' }).click();
    await expect(panel.getByTestId('assistant-message')).toContainText('verdict');
  } finally {
    proc.kill();
  }
});

test('Safari and iPhone/iPad browsers are told to use another browser or an API key', async ({ browser }) => {
  const UAS: [string, string, boolean][] = [
    ['Safari (Mac)', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15', true],
    ['Chrome on iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.7499.92 Mobile/15E148 Safari/604.1', true],
    ['Firefox (Mac)', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 15.6; rv:146.0) Gecko/20100101 Firefox/146.0', false],
  ];
  for (const [name, userAgent, blocked] of UAS) {
    const ctx = await browser.newContext({ userAgent, locale: 'en-US' });
    await ctx.route('https://raw.githubusercontent.com/BerriAI/litellm/**', (r) => r.fulfill({ json: {} }));
    const page = await ctx.newPage();
    await page.goto('/#/lab');
    await page.getByRole('radio', { name: 'Local agent' }).click();
    const notice = page.getByTestId('safari-unsupported');
    if (blocked) {
      await expect(notice, name).toContainText('Chrome, Edge or Firefox');
      await page.getByRole('button', { name: 'Use an API key instead' }).click();
      await expect(page.getByRole('radio', { name: 'API key' })).toHaveAttribute('aria-checked', 'true');
    } else {
      await expect(page.getByTestId('bridge-command'), name).toBeVisible();
      await expect(notice, name).toHaveCount(0);
    }
    await ctx.close();
  }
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
  await expect(page.getByRole('navigation', { name: 'الرئيسية' }).getByRole('link', { name: 'الجلسات', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.getByRole('button', { name: 'المظهر واللغة' }).click();
  await page.getByTestId('language-select').selectOption('ja');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('navigation', { name: 'メイン' }).getByRole('link', { name: 'セッション', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await importFixtures(page);
  await expect(page.getByRole('heading', { level: 1, name: 'セッション' })).toBeVisible();
  // Settings is fully translated, including the AI controls tab
  await page.goto('/#/settings');
  await page.getByRole('tab', { name: 'AI 設定' }).click();
  await expect(page.getByText('タスク別のシステムプロンプト')).toBeVisible();
  await expect(page.getByText('Per-task system prompts')).toHaveCount(0);
  await page.getByRole('tab', { name: 'データとバックアップ' }).click();
  await expect(page.getByRole('button', { name: 'ローカルデータをエクスポート' })).toBeVisible();
});

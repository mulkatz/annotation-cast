import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { build } from 'esbuild';

// Synthetic UI contracts only. Actual toolbar/capture lifecycle has its own suite.
await mkdir('.local/ui', { recursive: true });
const work = await mkdtemp(resolve('.local/ui/run-'));
const profile = resolve(work, 'profile');
const extension = resolve(work, 'extension');
await cp(resolve('dist'), extension, { recursive: true });
// The public website (site/, deployed by wrangler.json) is served as static files.
const siteRoot = resolve('site');
await readFile(resolve(siteRoot, 'index.html'));
const failures = [];
const checked = [];
const manualReview = [];
let fatalError;
let blockedWorkerProbe = false;
let probingNetwork = false;
const server = createServer(async (request, response) => {
  // This server also acts as a deny-all HTTP proxy, covering extension workers.
  if (!request.url?.startsWith('/')) {
    response.writeHead(403).end();
    return;
  }
  try {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (url.pathname === '/fixture') {
      response.setHeader('Content-Type', 'text/html');
      response.end(
        '<!doctype html><html lang="en"><title>Synthetic target</title><h1>Synthetic target</h1></html>',
      );
      return;
    }
    const requested = resolve(
      siteRoot,
      `.${decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)}`,
    );
    if (!requested.startsWith(siteRoot + sep)) {
      response.writeHead(403).end();
      return;
    }
    // Like the Cloudflare assets host, serve /privacy from privacy.html.
    const path = extname(requested) ? requested : `${requested}.html`;
    const types = {
      '.html': 'text/html',
      '.css': 'text/css',
      '.js': 'text/javascript',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
    };
    response.setHeader('Content-Type', types[extname(path)] ?? 'text/plain');
    response.end(await readFile(path));
  } catch {
    response.writeHead(404).end();
  }
});
server.on('connect', (request, socket) => {
  // Browsers can reset a deliberately refused proxy tunnel before its reply.
  socket.on('error', (error) => {
    if (error.code !== 'ECONNRESET')
      failures.push(`Proxy socket failed: ${error.code ?? 'unknown'}`);
  });
  if (request.url === 'openrouter.ai:443') {
    if (probingNetwork) blockedWorkerProbe = true;
    else
      failures.push('Unexpected provider connection blocked by browser proxy.');
  }
  socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const address = server.address();
assert.ok(address && typeof address !== 'string');
const origin = `http://127.0.0.1:${address.port}`;
let context;

async function scan(page, name) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const violations = result.violations.map(({ id, impact, nodes }) => ({
    id,
    impact,
    targets: nodes.map((node) => node.target),
  }));
  if (violations.length) failures.push({ name, violations });
  if (result.incomplete.length)
    manualReview.push({
      name,
      rules: result.incomplete.map(({ id, nodes }) => ({
        id,
        targets: nodes.map((node) => node.target),
      })),
    });
  checked.push(name);
  // Screenshots are review artifacts, not visual regression baselines.
  await page.screenshot({ path: resolve(work, `${name}.png`), fullPage: true });
}
async function noOverflow(page, name) {
  const sizes = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    viewport: innerWidth,
  }));
  if (sizes.content > sizes.viewport) failures.push({ name, overflow: sizes });
}
async function keyboardReach(page, selector) {
  await page.locator('body').click({ position: { x: 2, y: 2 } });
  for (let attempt = 0; attempt < 50; attempt++) {
    await page.keyboard.press('Tab');
    if (
      await page
        .locator(selector)
        .evaluate((node) => node === document.activeElement)
    )
      return;
  }
  assert.fail(`Keyboard could not reach ${selector}.`);
}
async function idle(page) {
  await page.locator('[data-view="record"][aria-disabled="false"]').waitFor();
}

try {
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    proxy: { server: origin, bypass: '127.0.0.1,localhost' },
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
      '--enable-unsafe-extension-debugging',
    ],
  });
  context.setDefaultTimeout(10_000);
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (
      url.origin === origin ||
      url.protocol === 'chrome-extension:' ||
      url.protocol === 'data:' ||
      url.protocol === 'blob:'
    ) {
      await route.continue();
      return;
    }
    if (probingNetwork && url.hostname === 'openrouter.ai')
      blockedWorkerProbe = true;
    else failures.push(`Unexpected external request blocked: ${url.origin}`);
    await route.abort();
  });
  context.on('weberror', (event) =>
    failures.push(`Browser error: ${event.error().message}`),
  );
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent('serviceworker'));
  const extensionOrigin = `chrome-extension://${new URL(worker.url()).host}`;
  probingNetwork = true;
  const escapedNetworkBlock = await worker.evaluate(async () => {
    try {
      await fetch('https://openrouter.ai/__synthetic_network_block_probe__', {
        signal: AbortSignal.timeout(5000),
      });
      return true;
    } catch {
      return false;
    }
  });
  probingNetwork = false;
  assert.equal(escapedNetworkBlock, false, 'Worker network must be blocked.');
  assert.equal(
    blockedWorkerProbe,
    true,
    'Observe the worker request at the deny-all proxy or route.',
  );

  const page = await context.newPage();
  const badAssets = [];
  page.on('response', (response) => {
    if (response.url().startsWith(origin) && response.status() >= 400)
      badAssets.push(response.url());
  });
  await page.goto(origin);
  assert.ok(await page.title());
  await keyboardReach(page, '.skip');
  await page.keyboard.press('Enter');
  assert.equal(new URL(page.url()).hash, '#main');
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await noOverflow(page, `site-${width}`);
    await scan(page, `site-${width}`);
  }
  const anchors = await page.locator('a[href^="#"]').evaluateAll((links) =>
    links.map((link) => ({
      href: link.getAttribute('href'),
      exists: !!document.getElementById(link.hash.slice(1)),
    })),
  );
  assert.ok(
    anchors.every((anchor) => anchor.exists),
    'Every local anchor must resolve.',
  );
  for (const link of await page.locator('a[href^="https://github.com/"]').all())
    assert.match(
      await link.getAttribute('href'),
      /^https:\/\/github\.com\/[^/]+\/annotation-cast(\/|$)/,
    );
  await page.getByRole('link', { name: 'Privacy policy' }).click();
  await page.locator('main').waitFor();
  await page.setViewportSize({ width: 360, height: 800 });
  await noOverflow(page, 'privacy-mobile');
  await scan(page, 'privacy-mobile');
  assert.deepEqual(badAssets, [], 'Local website assets must load.');

  const target = await context.newPage();
  await target.goto(`${origin}/fixture?synthetic=${'long-target-'.repeat(24)}`);
  const browserCdp = await context.browser().newBrowserCDPSession();
  const { targetInfos } = await browserCdp.send('Target.getTargets', {
    filter: [{}],
  });
  const targetInfo = targetInfos.find(
    (entry) => entry.type === 'tab' && entry.url === target.url(),
  );
  assert.ok(targetInfo);
  // Grant activeTab through the actual toolbar action before reading the target.
  await browserCdp.send('Extensions.triggerAction', {
    id: new URL(worker.url()).host,
    targetId: targetInfo.targetId,
  });
  const tabId = await worker.evaluate(
    async (prefix) =>
      (await chrome.tabs.query({})).find((tab) => tab.url?.startsWith(prefix))
        ?.id,
    `${origin}/fixture`,
  );
  assert.ok(tabId);
  const app = await context.newPage();
  await app.goto(
    `${extensionOrigin}/app.html?surface=compact&tab=${tabId}#record`,
  );
  await idle(app);
  assert.equal(await app.locator('#start').isDisabled(), true);
  for (const view of ['record', 'settings', 'sessions']) {
    await app.locator(`[data-view="${view}"]`).click();
    for (const width of [500, 320]) {
      await app.setViewportSize({ width, height: width === 500 ? 780 : 600 });
      await noOverflow(app, `compact-${view}-${width}`);
      await scan(app, `compact-${view}-${width}`);
    }
  }

  // Seed only persisted synthetic provider verification; production UI still renders it.
  await app.evaluate(async () => {
    const key = 'synthetic-ui-key';
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(key),
    );
    const keyFingerprint = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
    await chrome.storage.local.set({
      settings: { key, diagnostics: false, shiftTapIntervalMs: 180 },
      providerVerification: {
        checkedAt: Date.now(),
        keyFingerprint,
        transcription: 'openai/whisper-large-v3',
        analysis: 'google/gemini-3.8-flash',
        version: 2,
      },
    });
  });
  await app.goto(
    `${extensionOrigin}/app.html?surface=compact&tab=${tabId}#record`,
  );
  await app.reload();
  await idle(app);
  assert.equal(await app.locator('#start').isEnabled(), true);
  await keyboardReach(app, '#start');
  await scan(app, 'compact-ready');

  // Stub only the provider boundary. Keep the production verification/cancel/navigation path.
  await app.evaluate(() => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      if (!url.startsWith('https://openrouter.ai/'))
        return originalFetch(input, init);
      document.documentElement.dataset.pendingSyntheticProvider = 'true';
      return new Promise((_resolve, reject) => {
        const abort = () => {
          delete document.documentElement.dataset.pendingSyntheticProvider;
          reject(
            new DOMException('Synthetic verification canceled', 'AbortError'),
          );
        };
        if (init?.signal?.aborted) abort();
        else init?.signal?.addEventListener('abort', abort, { once: true });
      });
    };
  });
  await app.locator('[data-view="settings"]').click();
  if (!(await app.locator('#readiness').isVisible()))
    await app.locator('#connection-settings > summary').click();
  await app.locator('#readiness').click();
  await app.waitForFunction(
    () => document.documentElement.dataset.pendingSyntheticProvider === 'true',
  );
  await app.goBack();
  await app.waitForFunction(() => location.hash === '#settings');
  assert.equal(await app.locator('[data-panel="settings"]').isVisible(), true);
  assert.equal(await app.locator('#cancel').isVisible(), true);
  assert.equal(await app.locator('#cancel').isEnabled(), true);
  await scan(app, 'verification-pending-after-back');
  await app.locator('#cancel').click();
  await idle(app);
  await app.waitForFunction(
    () => !document.documentElement.dataset.pendingSyntheticProvider,
  );
  assert.equal(await app.locator('#readiness').isEnabled(), true);
  assert.equal(await app.locator('#start').isDisabled(), true);
  // Canceling is a choice, not a failed recording setup.
  assert.match(
    await app.locator('#notice').innerText(),
    /^Connection check canceled/,
  );
  assert.equal(await app.locator('#operation-error').isVisible(), false);
  await scan(app, 'verification-canceled');
  // A failed check gives one message with advice for the connection.
  await app.evaluate(() => {
    const pendingFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) =>
      String(input instanceof Request ? input.url : input).startsWith(
        'https://openrouter.ai/',
      )
        ? new Response('{}', { status: 401 })
        : pendingFetch(input, init);
  });
  await app.locator('#readiness').click();
  await app.locator('#operation-error').waitFor();
  const connectionError = await app.locator('#operation-error').innerText();
  assert.match(connectionError, /^Connection check did not complete/);
  assert.match(connectionError, /API key/);
  assert.doesNotMatch(connectionError, /microphone|Recording setup/i);
  assert.equal(await app.locator('#notice').isVisible(), false);
  await scan(app, 'verification-failed');
  // In-app navigation, without a reload, leaves the error behind.
  await app.locator('[data-view="sessions"]').click();
  assert.equal(await app.locator('#operation-error').isVisible(), false);
  await app.locator('[data-view="settings"]').click();

  // Validate synthetic records through the production schema/storage boundary.
  // This exercises active UI presentation, not actual capture or media recovery.
  const fixtureBundle = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
        import { saveSession } from './src/core/store.ts';
        import { MODELS, SessionSchema } from './src/core/schema.ts';
        globalThis.seedUiSession = async (tabId, status) => {
          const id = status === 'recording' ? 'synthetic-active' : 'synthetic-' + status;
          const media = status !== 'recording';
          const now = Date.now();
          await saveSession(SessionSchema.parse({
            schemaVersion: 1, id, tabId, createdAt: now, startedAt: now, duration: 0,
            url: 'https://example.test/synthetic',
            notes: { project: 'Synthetic ' + status, objective: '', environment: '', reference: '' },
            status, diagnostics: false, models: MODELS, transcript: [],
            audio: media ? [{ id: 'audio-1', path: 'audio/1.webm', start: 0, end: 1000 }] : [],
            frames: media ? [{ id: 'frame-1', time: 60000, path: 'screenshots/frame-1.jpg', eventIds: [] }] : [],
            findings: status === 'complete' ? [{ id: 'issue-1', title: 'Synthetic previous finding', description: 'Synthetic observation without visual evidence.', start: 0, end: 0, page: 'https://example.test/synthetic', evidenceIds: [], quoteIds: [], hypotheses: [], expectedBehavior: null, reproduction: [], association: 'incomplete' }] : [],
            completedSegments: [], completedBatches: [], error: '', recordingPath: id + '/recording.webm', sanitization: {}
          }));
          if (status === 'recording') await chrome.storage.session.set({ activeSession: { id, tabId } });
        };`,
    },
    bundle: true,
    write: false,
    format: 'iife',
    target: 'chrome120',
  });
  await app.evaluate(fixtureBundle.outputFiles[0].text);
  await app.evaluate((id) => globalThis.seedUiSession(id, 'complete'), tabId);
  await app.locator('[data-view="sessions"]').click();
  await app
    .getByRole('heading', { name: 'Synthetic previous finding' })
    .waitFor();
  await app.evaluate((id) => globalThis.seedUiSession(id, 'recording'), tabId);
  await app.waitForFunction(
    () => document.querySelector('#sessions').value === 'synthetic-active',
  );
  assert.equal(await app.locator('#results').innerText(), '');
  for (const selector of [
    '#project',
    '#objective',
    '#environment',
    '#reference',
  ])
    assert.equal(await app.locator(selector).isDisabled(), true);
  for (const view of ['record', 'settings', 'sessions']) {
    await app.locator(`[data-view="${view}"]`).click();
    await app.setViewportSize({ width: 320, height: 600 });
    await app.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const stop = app.locator('#stop');
    assert.equal(await stop.isVisible(), true);
    assert.equal(await stop.isEnabled(), true);
    const bounds = await stop.boundingBox();
    assert.ok(
      bounds && bounds.y >= 0 && bounds.y + bounds.height <= 600,
      'Stop must remain in the compact viewport while scrolling.',
    );
    await noOverflow(app, `active-${view}-320`);
    await scan(app, `active-${view}-320`);
  }
  // Deep links must select the requested record even when a newer record exists.
  await app.evaluate(() => chrome.storage.session.remove('activeSession'));
  await app.goto(
    `${extensionOrigin}/app.html?session=synthetic-complete#sessions`,
  );
  await idle(app);
  assert.equal(
    await app.locator('#sessions').inputValue(),
    'synthetic-complete',
  );
  await app
    .getByRole('heading', { name: 'Synthetic previous finding' })
    .waitFor();
  assert.equal(
    await app.locator('#operation-error').isVisible(),
    false,
    'A failed connection check must not follow the user to a saved session.',
  );
  await scan(app, 'requested-older-session');
  // Transfer review: chapters, decision rail and expanded disclosures.
  // A finished session leads with findings and the download, not with consent.
  await app.setViewportSize({ width: 1440, height: 900 });
  assert.equal(
    await app.locator('#decision-title').innerText(),
    'Findings are ready',
  );
  assert.equal(await app.locator('#transfer-consent').isVisible(), false);
  assert.equal(await app.locator('#analyze').isVisible(), false);
  assert.equal(
    await app.locator('.transfer-chapter').first().isVisible(),
    false,
  );
  const findingTop = (await app.locator('#results article').boundingBox()).y;
  assert.ok(findingTop < 500, 'Findings start in the first viewport.');
  await app.locator('#transfer-record > summary').click();
  await app.locator('.transfer-chapter').first().waitFor();
  assert.ok(
    (await app.locator('#transfer-record').boundingBox()).y > findingTop,
    'The transfer record follows the findings.',
  );
  assert.equal(await app.locator('#transfer-consent').isDisabled(), true);
  assert.equal(await app.locator('#analyze').isDisabled(), true);
  assert.equal(
    await app.locator('#analysis-blocker').innerText(),
    'Analysis is complete. Review the findings or download the ZIP.',
  );
  await app.locator('.transfer-context-details > summary').click();
  await app.locator('#session-details > summary').click();
  for (const width of [1440, 1100, 420]) {
    await app.setViewportSize({ width, height: 900 });
    await noOverflow(app, `transfer-review-${width}`);
    await scan(app, `transfer-review-${width}`);
  }
  // Tab order follows the visible order: beside the findings the decision rail
  // comes last, stacked in a narrow window it comes first.
  const nextAfterRefresh = async () => {
    await app.locator('#refresh').focus();
    await app.keyboard.press('Tab');
    return app.evaluate(() =>
      document.activeElement.closest('.decision-rail') ? 'rail' : 'findings',
    );
  };
  assert.equal(await nextAfterRefresh(), 'rail', 'Narrow tab order.');
  // Resizing across the breakpoint must not take focus from either column.
  for (const [target, width, order] of [
    ['#export', 1440, 'findings'],
    ['#transfer-record > summary', 420, 'rail'],
    ['#export', 1440, 'findings'],
  ]) {
    await app.locator(target).focus();
    await app.setViewportSize({ width, height: 900 });
    await app.waitForTimeout(100);
    assert.equal(
      await app
        .locator(target)
        .evaluate((node) => node === document.activeElement),
      true,
      `${target} keeps focus at ${width}px.`,
    );
    assert.equal(await nextAfterRefresh(), order, `Tab order at ${width}px.`);
  }
  // A workspace closed during analysis explains itself; a running one does not
  // offer a second start.
  await app.evaluate(fixtureBundle.outputFiles[0].text);
  await app.evaluate((id) => globalThis.seedUiSession(id, 'processing'), tabId);
  await app.goto(
    `${extensionOrigin}/app.html?session=synthetic-processing#sessions`,
  );
  await idle(app);
  const decisionTitle = (title) =>
    app.locator('#decision-title').filter({ hasText: title }).waitFor();
  await decisionTitle('Analysis was interrupted');
  await app.waitForFunction(
    () => !document.querySelector('#transfer-consent').disabled,
  );
  await scan(app, 'analysis-interrupted');
  const otherTab = await context.newPage();
  await otherTab.goto(`${extensionOrigin}/app.html#record`);
  await otherTab.evaluate(() => {
    void navigator.locks.request(
      'annotation-cast-session-synthetic-processing',
      () => new Promise(() => undefined),
    );
  });
  await decisionTitle('Analysis is running in another tab');
  assert.equal(await app.locator('#analyze').isVisible(), false);
  await scan(app, 'analysis-elsewhere');
  await otherTab.close();
  await decisionTitle('Analysis was interrupted');
  await app.goto(
    `${extensionOrigin}/app.html?session=synthetic-missing#sessions`,
  );
  await idle(app);
  await app.waitForTimeout(1700);
  assert.equal(await app.locator('#sessions').inputValue(), '');
  assert.match(
    await app.locator('#notice').innerText(),
    /requested session is unavailable/i,
  );
  assert.equal(await app.locator('#results').innerText(), '');
  await scan(app, 'requested-missing-session');
  assert.equal(
    failures.length,
    0,
    `UI or accessibility contracts failed; inspect ${resolve(work, 'summary.json')}.`,
  );
  console.log(
    `UI contracts passed (${checked.length} accessibility states). Synthetic review artifacts: ${work}`,
  );
} catch (error) {
  fatalError = error instanceof Error ? error.message : 'UI test failed.';
  console.error(`Synthetic UI evidence: ${work}`);
  throw error;
} finally {
  try {
    await context?.close();
  } finally {
    try {
      await rm(profile, { recursive: true, force: true });
    } finally {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    }
  }
  await writeFile(
    resolve(work, 'summary.json'),
    JSON.stringify(
      {
        checked,
        failures,
        fatalError,
        manualReview,
        limitations:
          'Synthetic UI and accessibility checks; screenshots are review artifacts, not visual comparisons. No actual capture, assistive technology, or human usability validation.',
      },
      null,
      2,
    ),
  );
}

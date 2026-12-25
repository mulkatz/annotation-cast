import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { openSessionPanel } from '../tests/fixtures/acceptance-controls.mjs';
import { point, stored, until } from '../tests/fixtures/lifecycle-controls.mjs';

// Genuine tab capture, trusted input, synthetic microphone, and no provider calls.
await mkdir('.local/floating', { recursive: true });
const work = await mkdtemp(resolve('.local/floating/run-'));
const profile = resolve(work, 'profile');
const extension = resolve(work, 'extension');
await cp('dist', extension, { recursive: true });
const axeSource = await readFile(
  new URL(import.meta.resolve('axe-core/axe.min.js')),
  'utf8',
);
const fixture = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Synthetic floating-controls target</title><style>
body{margin:0;min-height:1600px;background:#cbeef3;color:#162e2a;font:18px system-ui}main{padding:32px}button{padding:16px}iframe{display:none!important}div{font-size:80px!important}*:focus{outline:3px solid blue}
</style></head><body><main><h1>Synthetic review target</h1><p id="quote">This action is confusing.</p><button id="cancel">Sample action</button><input id="page-input" aria-label="Page input"><p>Continue reviewing this synthetic page.</p></main><script>globalThis.hostKeys=0;document.addEventListener('keydown',()=>globalThis.hostKeys++);</script></body></html>`;
let providerAttempts = 0;
let blockedExternal = 0;
const server = createServer((request, response) => {
  if (!request.url?.startsWith('/')) {
    if (new URL(request.url).hostname === 'openrouter.ai') providerAttempts++;
    else blockedExternal++;
    response.writeHead(403).end();
    return;
  }
  response.setHeader('Content-Type', 'text/html');
  response.end(fixture);
});
server.on('connect', (request, socket) => {
  socket.on('error', (error) => {
    if (error.code !== 'ECONNRESET')
      console.error(`Blocked proxy socket: ${error.code ?? 'unknown'}`);
  });
  if (request.url === 'openrouter.ai:443') providerAttempts++;
  else blockedExternal++;
  socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const address = server.address();
assert.ok(address && typeof address !== 'string');
const origin = `http://127.0.0.1:${address.port}`;
const checked = [];
let context;
let stage = 'launch';
async function screenshot(page, name) {
  const cdp = await context.newCDPSession(page);
  try {
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: false,
    });
    await writeFile(resolve(work, `${name}.png`), Buffer.from(data, 'base64'));
  } finally {
    await cdp.detach();
  }
}
/** One second of 16-bit mono silence; Chrome loops it as microphone input. */
function silentWave() {
  const rate = 48_000;
  const wave = Buffer.alloc(44 + rate * 2);
  wave.write('RIFF', 0);
  wave.writeUInt32LE(36 + rate * 2, 4);
  wave.write('WAVEfmt ', 8);
  wave.writeUInt32LE(16, 16);
  wave.writeUInt16LE(1, 20);
  wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(rate, 24);
  wave.writeUInt32LE(rate * 2, 28);
  wave.writeUInt16LE(2, 32);
  wave.writeUInt16LE(16, 34);
  wave.write('data', 36);
  wave.writeUInt32LE(rate * 2, 40);
  return wave;
}
async function dockReachable(frame) {
  const layout = await frame.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    controls: ['session-expand', 'dock-stop', 'dock-hide'].map((id) => {
      const r = document.getElementById(id).getBoundingClientRect();
      return { id, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    }),
  }));
  for (const button of layout.controls)
    assert.ok(
      button.left >= 0 &&
        button.right <= layout.width &&
        button.top >= 0 &&
        button.bottom <= layout.height,
      `${button.id} must fit the visible dock.`,
    );
}
async function scan(frame, name) {
  await frame.evaluate(axeSource);
  const result = await frame.evaluate(async () => {
    const { violations, incomplete } = await globalThis.axe.run(document, {
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
      },
    });
    return {
      violations: violations.map(({ id, impact, nodes }) => ({
        id,
        impact,
        targets: nodes.map((node) => node.target),
      })),
      incomplete: incomplete.map(({ id }) => id),
    };
  });
  await screenshot(frame.page(), name);
  assert.deepEqual(result.violations, [], `${name}: accessibility violations`);
  checked.push({ name, manualReview: result.incomplete });
}
/** The 1s state refresh must not move or rewrite a focused control. */
async function focusSurvivesRefresh(frame, id) {
  await frame.locator(`#${id}`).focus();
  await frame.page().waitForTimeout(1500);
  assert.equal(
    await frame.evaluate(() => document.activeElement?.id),
    id,
    `${id} keeps focus across state refreshes.`,
  );
}
async function frameSize(frame) {
  const box = await frameBounds(frame);
  return { width: Math.round(box.width), height: Math.round(box.height) };
}
/** A failure is only useful where the user just clicked: whole and beside the button. */
async function errorVisible(frame, name) {
  const error = await frame.locator('#session-error').boundingBox();
  const action = await frame.locator('#session-start').boundingBox();
  const bounds = await frameBounds(frame);
  assert.ok(
    error.y >= bounds.y &&
      error.y + error.height <= action.y &&
      action.y + action.height <= bounds.y + bounds.height,
    `${name}: the error and the action must both be in view.`,
  );
}
async function frameBounds(frame) {
  return (await frame.frameElement()).boundingBox();
}
async function inBounds(page, frame) {
  const box = await frameBounds(frame);
  const viewport = await page.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  assert.ok(
    box &&
      box.x >= 0 &&
      box.y >= 0 &&
      box.x + box.width <= viewport.width + 1 &&
      box.y + box.height <= viewport.height + 1,
    'Floating controls must stay inside the viewport.',
  );
  assert.ok(
    viewport.scrollWidth <= viewport.width,
    'Controls must not cause page horizontal overflow.',
  );
  assert.equal(
    await frame.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
    'The control frame must not scroll horizontally.',
  );
}
async function mounted(page, id) {
  return until(
    () =>
      page
        .frames()
        .find((frame) =>
          frame.url().startsWith(`chrome-extension://${id}/session.html?`),
        ),
    'session frame remount',
  );
}
try {
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    viewport: null,
    proxy: { server: origin, bypass: '127.0.0.1,localhost' },
    args: [
      `--load-extension=${extension}`,
      `--disable-extensions-except=${extension}`,
      '--enable-unsafe-extension-debugging',
      '--window-size=1280,900',
      '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
  context.setDefaultTimeout(15_000);
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (
      ['chrome-extension:', 'data:', 'blob:'].includes(url.protocol) ||
      ['127.0.0.1', 'localhost'].includes(url.hostname)
    )
      return route.continue();
    if (url.hostname === 'openrouter.ai') providerAttempts++;
    else blockedExternal++;
    await route.abort();
  });
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent('serviceworker'));
  const id = new URL(worker.url()).host;
  const page = await context.newPage();
  await page.goto(origin);
  let frame = await openSessionPanel(context, worker, page);
  const windowCdp = await context.newCDPSession(page);
  const { windowId } = await windowCdp.send('Browser.getWindowForTarget');
  const resizeNative = async (width, height) => {
    await windowCdp.send('Browser.setWindowBounds', {
      windowId,
      bounds: { width, height },
    });
    await page.waitForTimeout(150);
    return page.evaluate(() => ({
      width: innerWidth,
      height: innerHeight,
      dpr: devicePixelRatio,
    }));
  };
  let shortViewport = 0;
  stage = 'unattached-controls';
  // The panel waits for its first state; a failed first read must stay visible.
  const unattached = await context.newPage();
  await unattached.goto(`chrome-extension://${id}/session.html`);
  await unattached
    .locator('#session-error')
    .filter({ hasText: 'Open Annotation Cast from the toolbar' })
    .waitFor();
  await unattached.close();
  await page.bringToFront();
  stage = 'first-run';
  assert.equal(await frame.locator('input[type="password"]').count(), 0);
  await scan(frame, 'first-run');
  await screenshot(page, 'first-run');
  assert.equal(
    await frame.evaluate(async () => {
      await document.fonts.ready;
      return (
        document.fonts.check('16px "Space Grotesk"') &&
        [...document.fonts].some(
          (face) =>
            face.family.replaceAll('"', '') === 'Space Grotesk' &&
            face.status === 'loaded',
        )
      );
    }),
    true,
    'The bundled Space Grotesk face must load inside the session frame.',
  );
  assert.deepEqual(
    await frameSize(frame),
    { width: 380, height: 640 },
    'The setup panel uses the accepted 380x640 size.',
  );
  await focusSurvivesRefresh(frame, 'workspace');
  // The session note lives in the closed "Session context" disclosure.
  await frame.locator('#session-context > summary').click();
  await frame.locator('#objective').fill('Inspect the sample action.');
  const hostKeys = await page.evaluate(() => globalThis.hostKeys);
  await frame.locator('#objective').press('End');
  await frame.locator('#objective').press('!');
  assert.equal(
    await page.evaluate(() => globalThis.hostKeys),
    hostKeys,
    'Session input must not bubble into host key handlers.',
  );
  await frame.locator('#objective').blur();
  await page.waitForTimeout(500);
  await page.reload();
  frame = await mounted(page, id);
  await until(
    async () =>
      (await frame.locator('#objective').inputValue()) ===
      'Inspect the sample action.!',
    'draft persists across reload',
  );
  stage = 'frame-authority';
  const broad = await frame.evaluate(() =>
    chrome.runtime.sendMessage({ target: 'background', type: 'stop' }),
  );
  assert.equal(
    broad.ok,
    false,
    'Floating frames must not inherit generic workspace authority.',
  );
  const source = frame.url();
  await page.evaluate((source) => {
    const clone = document.createElement('iframe');
    clone.id = 'untrusted-clone';
    clone.src = source;
    document.body.append(clone);
  }, source);
  const clone = await (
    await page.locator('#untrusted-clone').elementHandle()
  ).contentFrame();
  await clone.waitForLoadState('domcontentloaded');
  const denied = await clone.evaluate(() =>
    chrome.runtime.sendMessage({
      target: 'background',
      type: 'session-command',
      token: new URL(location.href).searchParams.get('token'),
      command: { kind: 'read' },
    }),
  );
  assert.equal(
    denied.ok,
    false,
    'A second embedded frame cannot replay a mounted controller token.',
  );
  assert.equal(
    denied.state,
    undefined,
    'Rejected frames receive no session state.',
  );
  await page.locator('#untrusted-clone').evaluate((node) => node.remove());
  stage = 'layout-and-keyboard';
  await frame.locator('#session-move').focus();
  const beforeMove = await frameBounds(frame);
  await frame.locator('#session-move').press('ArrowLeft');
  await until(
    async () => (await frameBounds(frame)).x < beforeMove.x,
    'keyboard movement',
  );
  const handle = await frame.locator('#session-move').boundingBox();
  await page.mouse.move(
    handle.x + handle.width / 2,
    handle.y + handle.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(1278, 798, { steps: 8 });
  await page.mouse.up();
  await inBounds(page, frame);
  for (const [width, height] of [
    [390, 500],
    [320, 280],
    [1280, 800],
  ]) {
    const actual = await resizeNative(width, height);
    checked.push({ name: `native-window-${width}-${height}`, actual });
    if (height === 280) shortViewport = actual.height;
    await inBounds(page, frame);
    await scan(frame, `panel-${width}-${height}`);
    await screenshot(page, `panel-${width}-${height}`);
  }
  const tabId = await worker.evaluate(
    async () =>
      (await chrome.storage.session.get('selectedTabId')).selectedTabId,
  );
  await resizeNative(500, 500);
  await worker.evaluate((tabId) => chrome.tabs.setZoom(tabId, 2), tabId);
  await page.waitForTimeout(200);
  await inBounds(page, frame);
  await screenshot(page, 'panel-zoom-200');
  await worker.evaluate((tabId) => chrome.tabs.setZoom(tabId, 1), tabId);
  await resizeNative(1280, 900);
  stage = 'connection-check-in-panel';
  await worker.evaluate(async () => {
    await chrome.storage.local.set({
      settings: {
        key: 'synthetic-floating-key',
        diagnostics: false,
        shiftTapIntervalMs: 180,
      },
    });
    // Synthetic provider: the first check is refused, later ones succeed.
    const original = globalThis.fetch;
    globalThis.providerCalls = 0;
    globalThis.fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.startsWith('https://openrouter.ai/'))
        return original(input, init);
      if (globalThis.providerCalls++ === 0)
        return new Response('{}', { status: 401 });
      return Response.json(
        url.endsWith('/audio/transcriptions')
          ? {
              text: 'The blue button',
              segments: [{ start: 0, end: 1, text: 'The blue button' }],
            }
          : {
              choices: [
                { message: { content: '{"color":"blue","findings":[]}' } },
              ],
            },
      );
    };
  });
  const checkConnection = frame.getByRole('button', {
    name: 'Check connection',
    exact: true,
  });
  await checkConnection.waitFor();
  assert.equal(
    await worker.evaluate(() => globalThis.providerCalls),
    0,
    'Opening the panel must not call the provider.',
  );
  const pagesBefore = context.pages().length;
  await checkConnection.click();
  await frame
    .locator('#session-error')
    .filter({ hasText: /Connection not verified.*HTTP 401/s })
    .waitFor();
  await errorVisible(frame, 'connection-refused');
  await scan(frame, 'connection-refused');
  await screenshot(page, 'connection-refused');
  await checkConnection.click();
  await frame
    .getByRole('button', { name: 'Start recording', exact: true })
    .waitFor();
  assert.equal(await frame.locator('#session-error').isVisible(), false);
  await frame
    .locator('#session-status')
    .filter({ hasText: 'Connection verified' })
    .waitFor();
  assert.equal(
    await frame.evaluate(() => document.activeElement?.id),
    'session-start',
    'Keyboard focus must return to the primary action after the check.',
  );
  assert.equal(
    context.pages().length,
    pagesBefore,
    'Checking a saved key must not leave the tested page.',
  );
  // The recording below runs with diagnostics, using the shipped permissions.
  await frame.locator('#session-diagnostics').check();
  stage = 'microphone-denial';
  await context.grantPermissions([]);
  await frame.locator('#session-start').click();
  await frame.locator('#session-error').waitFor();
  assert.equal(
    await worker.evaluate(
      async () =>
        !!(await chrome.storage.session.get('activeSession')).activeSession,
    ),
    false,
    'Denied microphone must not start capture.',
  );
  await frame.getByRole('button', { name: 'Allow microphone' }).waitFor();
  await errorVisible(frame, 'microphone-denied');
  await scan(frame, 'microphone-denied');
  await screenshot(page, 'microphone-denied');
  const permissionOpened = context.waitForEvent('page');
  void permissionOpened.catch(() => undefined);
  await frame.getByRole('button', { name: 'Allow microphone' }).click();
  const settingsPage = await permissionOpened;
  await settingsPage.locator('[data-panel="settings"]').waitFor();
  await until(
    () =>
      settingsPage.evaluate(
        () => document.activeElement?.id === 'allow-microphone',
      ),
    'the microphone control is open and focused',
  );
  await context.grantPermissions(['microphone']);
  await settingsPage.locator('#allow-microphone').click();
  await settingsPage
    .locator('#microphone-permission-status')
    .filter({ hasText: 'Microphone access allowed' })
    .waitFor();
  await settingsPage.close();
  await page.bringToFront();
  await frame.locator('#session-error').waitFor({ state: 'hidden' });
  stage = 'real-local-readiness-and-capture';
  await frame.locator('#session-start').click();
  await frame.locator('#dock-stop').waitFor();
  const sessionId = await worker.evaluate(
    async () =>
      (await chrome.storage.session.get('activeSession')).activeSession?.id,
  );
  assert.ok(sessionId, 'Start must produce a real active capture.');
  await until(
    async () => (await stored(worker, sessionId)).session.frames.length >= 2,
    'real captured frames',
  );
  stage = 'diagnostics-in-recording';
  assert.equal(
    await worker.evaluate(
      async () =>
        (await chrome.storage.session.get('diagnosticsStatus'))
          .diagnosticsStatus,
    ),
    'attached',
    'Diagnostics must attach with the permissions of the shipped manifest.',
  );
  await page.evaluate(() => console.error('synthetic diagnostics probe'));
  await until(
    async () =>
      JSON.stringify((await stored(worker, sessionId)).events).includes(
        'synthetic diagnostics probe',
      ),
    'a console message becomes evidence',
  );
  stage = 'markers-after-panel-start';
  // Start leaves keyboard focus in the dock. Marker taps must work without first
  // clicking into the page, as a real user would expect.
  assert.equal(
    await frame.evaluate(() => document.hasFocus()),
    true,
    'The dock keeps keyboard focus after Start.',
  );
  // The panel was dragged earlier, so the dock kept that place until Home.
  const dockHandle = frame.locator('#dock-move');
  const atDefault = async () => {
    const box = await frameBounds(frame);
    const view = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    return (
      Math.abs(box.x + box.width / 2 - view.w / 2) <= 1 &&
      box.y + box.height > view.h - 80
    );
  };
  assert.equal(await atDefault(), false, 'A chosen position is kept.');
  await dockHandle.press('Home');
  await until(atDefault, 'Home returns the dock to the bottom center');
  assert.equal(
    await frame.evaluate(() => document.activeElement?.id),
    'dock-move',
    'Home keeps focus on the move handle.',
  );
  assert.equal(
    await frame.locator('#move-status').textContent(),
    'Controls returned to the default position.',
  );
  await dockHandle.press('Shift+ArrowUp');
  await until(
    async () => !(await atDefault()),
    'The dock moves from its default position',
  );
  await dockHandle.press('Home');
  await until(atDefault, 'Home returns the dock again');
  const sample = await page.locator('#cancel').boundingBox();
  assert.ok(sample);
  await page.mouse.move(
    sample.x + sample.width / 2,
    sample.y + sample.height / 2,
    {
      steps: 4,
    },
  );
  await page.waitForTimeout(600);
  const doubleTap = async (key) => {
    for (let index = 0; index < 2; index++) {
      await page.keyboard.down(key);
      await page.waitForTimeout(20);
      await page.keyboard.up(key);
      if (!index) await page.waitForTimeout(40);
    }
  };
  await doubleTap('Control');
  await until(
    async () =>
      (await stored(worker, sessionId)).events.some(
        (event) =>
          event.type === 'point' &&
          event.data.candidates?.some(
            (candidate) => candidate.label === 'Sample action',
          ),
      ),
    'a point marker from double Control while the dock has focus',
  );
  // Over the controls the last page position is stale: expect a stated gap, no point.
  const points = async () =>
    (await stored(worker, sessionId)).events.filter(
      (event) => event.type === 'point',
    ).length;
  const pointsBefore = await points();
  const dockBox = await page
    .locator('[data-annotation-cast-controls]')
    .boundingBox();
  assert.ok(dockBox);
  await page.mouse.move(dockBox.x + 12, dockBox.y + dockBox.height / 2, {
    steps: 4,
  });
  await page.waitForTimeout(300);
  await doubleTap('Control');
  await until(
    async () =>
      (await stored(worker, sessionId)).events.some(
        (event) =>
          event.type === 'gap' &&
          /move the pointer/.test(String(event.data.reason)),
      ),
    'a pointer gap when marking over the controls',
  );
  assert.equal(await points(), pointsBefore, 'No point lands on a stale spot.');
  await until(
    async () =>
      /Move the pointer onto the page/.test(
        await frame.locator('#dock-status').textContent(),
      ),
    'the dock explains the missing pointer position',
  );
  // A rectangle started from the dock says how to draw, and Escape cancels it.
  await page.mouse.move(
    sample.x + sample.width / 2,
    sample.y + sample.height / 2,
    { steps: 4 },
  );
  await page.waitForTimeout(300);
  await frame.locator('#dock-move').focus();
  await doubleTap('Shift');
  await until(
    async () =>
      /Drag an area · Esc cancels/.test(
        await frame.locator('#dock-status').textContent(),
      ),
    'the dock shows the drawing hint',
  );
  await page.keyboard.press('Escape');
  await until(
    async () =>
      !/Drag an area/.test(await frame.locator('#dock-status').textContent()),
    'Escape ends the drawing hint',
  );
  await page.mouse.move(sample.x - 20, sample.y - 20);
  await page.mouse.down();
  await page.mouse.move(sample.x + 40, sample.y + 30, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  assert.equal(
    (await stored(worker, sessionId)).events.some(
      (event) => event.type === 'rectangle',
    ),
    false,
    'Escape cancels the rectangle without recording one.',
  );
  await frame.locator('#dock-move').focus();
  await doubleTap('Shift');
  await page.waitForTimeout(400);
  await page.mouse.move(sample.x - 20, sample.y - 20);
  await page.mouse.down();
  await page.mouse.move(
    sample.x + sample.width + 20,
    sample.y + sample.height + 20,
    {
      steps: 6,
    },
  );
  await page.mouse.up();
  await until(
    async () =>
      (await stored(worker, sessionId)).events.some(
        (event) => event.type === 'rectangle',
      ),
    'a rectangle marker from double Shift while the dock has focus',
  );
  await until(
    async () => (await frameSize(frame)).height === 88,
    'the dock returns to its compact size after marker hints',
  );
  await scan(frame, 'recording-dock');
  await screenshot(page, 'recording-dock');
  await dockReachable(frame);
  assert.deepEqual(
    await frameSize(frame),
    { width: 336, height: 88 },
    'The recording dock uses the accepted 336x88 size.',
  );
  assert.equal(
    await frame
      .getByRole('button', { name: 'Stop & review', exact: true })
      .count(),
    1,
    'The dock Stop keeps its accessible name inside the button face.',
  );
  await frame.locator('#session-expand').click();
  await frame.locator('#session-stop').waitFor();
  await scan(frame, 'recording-expanded');
  await focusSurvivesRefresh(frame, 'workspace');
  await frame.locator('#session-collapse').click();
  await frame.locator('#dock-stop').waitFor();
  await resizeNative(500, 500);
  await worker.evaluate((tabId) => chrome.tabs.setZoom(tabId, 2), tabId);
  await page.waitForTimeout(200);
  await inBounds(page, frame);
  await dockReachable(frame);
  await scan(frame, 'recording-dock-zoom-200');
  await frame.locator('#dock-move').focus();
  // Dock 11 order: Move, Stop & review, Hide, Details.
  for (const id of ['dock-stop', 'dock-hide', 'session-expand']) {
    await page.keyboard.press('Tab');
    assert.equal(await frame.evaluate(() => document.activeElement.id), id);
  }
  await page.keyboard.press('Enter');
  await frame.locator('#session-stop').waitFor();
  await frame.locator('#session-collapse').click();
  await frame.locator('#dock-stop').waitFor();
  await worker.evaluate((tabId) => chrome.tabs.setZoom(tabId, 1), tabId);
  await resizeNative(1280, 900);
  await inBounds(page, frame);
  await dockReachable(frame);
  await page.locator('#page-input').click();
  await point(page);
  const visible = await stored(worker, sessionId);
  assert.ok(
    visible.events.some(
      (event) =>
        event.type === 'point' &&
        event.data.candidates?.some(
          (candidate) => candidate.label === 'Sample action',
        ),
    ),
    'Trusted marker must retain target-page evidence.',
  );
  const dockFrame = visible.session.frames.at(-1);
  stage = 'hide-and-remount';
  await frame.locator('#dock-hide').click();
  await until(
    async () =>
      !(await page.locator('[data-annotation-cast-controls]').isVisible()),
    'hide removes visible controls',
  );
  const beforeHidden = (await stored(worker, sessionId)).session.frames.length;
  await until(
    async () =>
      (await stored(worker, sessionId)).session.frames.length >
      beforeHidden + 1,
    'hidden recording continues',
  );
  const hiddenFrame = (await stored(worker, sessionId)).session.frames.at(-1);
  frame = await openSessionPanel(context, worker, page);
  assert.equal(await frame.locator('#dock-stop').isVisible(), true);
  await page.goto(`${origin}/next`);
  frame = await mounted(page, id);
  await frame.locator('#dock-stop').waitFor();
  assert.equal(
    await worker.evaluate(
      async () =>
        (await chrome.storage.session.get('activeSession')).activeSession.id,
    ),
    sessionId,
  );
  stage = 'origin-loss-and-toolbar-recovery';
  await page.goto(`http://localhost:${address.port}/next`);
  await until(
    async () =>
      (await worker.evaluate(
        async () =>
          (await chrome.storage.session.get('contextStatus')).contextStatus,
      )) === 'unavailable',
    'origin loss is visible',
  );
  const gapFrames = (await stored(worker, sessionId)).session.frames.length;
  await until(
    async () =>
      (await stored(worker, sessionId)).session.frames.length > gapFrames,
    'video continues without page context',
  );
  frame = await openSessionPanel(context, worker, page);
  await frame.locator('#dock-stop').waitFor();
  const dockAttention = async () => ({
    context: await worker.evaluate(
      async () =>
        (await chrome.storage.session.get('contextStatus')).contextStatus,
    ),
    lost: await frame
      .locator('#dock-status.is-lost')
      .filter({ hasText: 'Page context lost' })
      .isVisible(),
    size: await frameSize(frame),
  });
  // Whichever context state the reopened dock observes, its status line and
  // frame height must agree: one visible line (122px) only while context is lost.
  await until(async () => {
    const { context: status, lost, size } = await dockAttention();
    return (
      lost === (status === 'unavailable') &&
      size.width === 336 &&
      size.height === (lost ? 122 : 88)
    );
  }, 'dock status line matches page context');
  // Every warning is one unclipped line in the 122px dock, also when narrow.
  const statusKeys = ['captureStatus', 'contextStatus', 'diagnosticsStatus'];
  const originalStatus = await worker.evaluate(
    (keys) => chrome.storage.session.get(keys),
    statusKeys,
  );
  const healthy = {
    captureStatus: { microphone: 'recording', recording: 'recording' },
    contextStatus: 'available',
    diagnosticsStatus: 'disabled',
  };
  for (const [width, height] of [
    [1280, 900],
    [320, 280],
  ]) {
    const { height: visible } = await resizeNative(width, height);
    // Chrome's debugging notice takes page height while diagnostics record.
    // Keep the same short page as in the setup checks above.
    if (height === 280 && visible < shortViewport) {
      const restored = await resizeNative(
        width,
        height + shortViewport - visible,
      );
      assert.equal(restored.height, shortViewport);
    }
    for (const [change, expected] of [
      [
        { captureStatus: { microphone: 'muted', recording: 'recording' } },
        'Recording needs attention',
      ],
      [
        { captureStatus: { microphone: 'silent', recording: 'recording' } },
        'No voice heard yet',
      ],
      [{ contextStatus: 'unavailable' }, 'Page context lost'],
      [{ contextStatus: 'pending' }, 'Page context not ready'],
      [{ diagnosticsStatus: 'disconnected' }, 'Diagnostics disconnected'],
    ]) {
      await worker.evaluate((values) => chrome.storage.session.set(values), {
        ...healthy,
        ...change,
      });
      await until(async () => {
        const line = frame
          .locator('#dock-status:is(.is-lost, .is-hint)')
          .filter({ hasText: expected });
        return (
          (await line.isVisible()) && (await frameSize(frame)).height >= 88
        );
      }, `dock warning: ${expected}`);
      await until(async () => {
        const fit = await frame.evaluate(() => {
          const line = document.getElementById('dock-status');
          const box = line.getBoundingClientRect();
          return (
            box.top >= 0 &&
            box.bottom <= innerHeight + 0.5 &&
            line.scrollHeight <= line.clientHeight + 1
          );
        });
        return fit;
      }, `unclipped dock warning: ${expected} at ${width}x${height}`);
      await dockReachable(frame);
    }
  }
  await worker.evaluate(
    (values) => chrome.storage.session.set(values),
    originalStatus,
  );
  await resizeNative(1280, 900);
  await page.locator('#page-input').click();
  await point(page);
  await until(async () => {
    const { lost, size } = await dockAttention();
    return !lost && size.height === 88;
  }, 'restored page context returns the compact dock');
  stage = 'stop-opens-exact-review';
  const opened = context.waitForEvent('page');
  void opened.catch(() => undefined);
  await frame.locator('#dock-stop').click();
  const review = await opened;
  await review.locator('[data-panel="sessions"]').waitFor();
  await until(
    async () => (await review.locator('#sessions').inputValue()) === sessionId,
    'review selects stopped session',
  );
  assert.equal(new URL(review.url()).searchParams.get('session'), sessionId);
  assert.equal((await stored(worker, sessionId)).session.status, 'stopped');
  assert.equal(
    await worker.evaluate(
      async () =>
        !!(await chrome.storage.session.get('activeSession')).activeSession,
    ),
    false,
  );
  assert.equal(
    providerAttempts,
    0,
    'No provider call is authorized by recording or opening review.',
  );
  stage = 'next-session';
  frame = await openSessionPanel(context, worker, page);
  await frame.locator('#session-new').click();
  await until(
    async () =>
      await frame
        .getByRole('button', { name: 'Start recording', exact: true })
        .isVisible(),
    'a second session can be prepared on the same tab',
  );
  assert.equal(
    await frame.locator('#objective').inputValue(),
    'Inspect the sample action.!',
  );
  stage = 'actual-media-evidence';
  const evidence = await review.evaluate(
    async ({ sessionId, dockFrame, hiddenFrame }) => {
      async function file(path) {
        let root = await navigator.storage.getDirectory();
        const parts = path.split('/');
        const name = parts.pop();
        for (const part of parts) root = await root.getDirectoryHandle(part);
        return (await root.getFileHandle(name)).getFile();
      }
      const videoFile = await file(`${sessionId}/recording.webm`);
      const video = document.createElement('video');
      const url = URL.createObjectURL(videoFile);
      try {
        await new Promise((resolve, reject) => {
          video.onloadeddata = resolve;
          video.onerror = () =>
            reject(new Error('Actual tab video is not decodable.'));
          video.src = url;
        });
      } finally {
        URL.revokeObjectURL(url);
      }
      const frames = [];
      for (const [kind, metadata] of [
        ['dock', dockFrame],
        ['hidden', hiddenFrame],
      ]) {
        const image = await file(`${sessionId}/${metadata.path}`);
        const base64 = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.onerror = reject;
          reader.readAsDataURL(image);
        });
        frames.push({ kind, time: metadata.time, base64 });
      }
      return { videoBytes: videoFile.size, frames };
    },
    { sessionId, dockFrame, hiddenFrame },
  );
  assert.ok(evidence.videoBytes > 0);
  for (const item of evidence.frames)
    await writeFile(
      resolve(work, `recorded-${item.kind}.jpg`),
      Buffer.from(item.base64, 'base64'),
    );
  const retained = await stored(worker, sessionId);
  const receipt = await worker.evaluate(() =>
    chrome.storage.local.get(['settings', 'providerVerification']),
  );
  assert.ok(
    retained.events.some((event) => event.type === 'gap'),
    'Origin access loss must retain a context gap.',
  );
  await context.close();
  stage = 'silent-start';
  // Nobody speaks before the recording visibly runs. Silence must not block it.
  const silence = resolve(work, 'silence.wav');
  await writeFile(silence, silentWave());
  const quietProfile = resolve(work, 'quiet-profile');
  context = await chromium.launchPersistentContext(quietProfile, {
    channel: 'chromium',
    headless: true,
    viewport: null,
    permissions: ['microphone'],
    proxy: { server: origin, bypass: '127.0.0.1,localhost' },
    args: [
      `--load-extension=${extension}`,
      `--disable-extensions-except=${extension}`,
      '--enable-unsafe-extension-debugging',
      '--window-size=1280,900',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${silence}`,
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
  context.setDefaultTimeout(15_000);
  const quietWorker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent('serviceworker'));
  await quietWorker.evaluate(
    (values) => chrome.storage.local.set(values),
    receipt,
  );
  const quietPage = await context.newPage();
  await quietPage.goto(origin);
  const quietFrame = await openSessionPanel(context, quietWorker, quietPage);
  await quietFrame.locator('#session-start').click();
  await quietFrame.locator('#dock-stop').waitFor();
  await quietFrame
    .locator('#dock-status.is-hint')
    .filter({ hasText: 'No voice heard yet' })
    .waitFor();
  await screenshot(quietPage, 'silent-recording');
  assert.equal(
    await quietWorker.evaluate(
      async () =>
        !!(await chrome.storage.session.get('activeSession')).activeSession,
    ),
    true,
    'A silent recording continues.',
  );
  await context.close();
  await rm(quietProfile, { recursive: true, force: true });
  await writeFile(
    resolve(work, 'summary.json'),
    JSON.stringify(
      {
        checked,
        providerAttempts,
        blockedExternal,
        videoBytes: evidence.videoBytes,
        frameTimes: evidence.frames.map(({ kind, time }) => ({ kind, time })),
        markers: retained.events.filter((event) => event.type === 'point')
          .length,
        limitation:
          'Visible controls remain in video. Synthetic microphone, cached synthetic provider verification, and agent inspection do not establish hardware permissions or human usability.',
      },
      null,
      2,
    ),
  );
  console.log(
    `Floating production journey passed; ${checked.filter((check) => check.manualReview).length} accessibility scans; genuine tab media, navigation, hidden capture, exact review; no provider calls. Synthetic review artifacts: ${work}`,
  );
} catch (error) {
  console.error(`Floating journey failed at ${stage}. Artifacts: ${work}`);
  throw error;
} finally {
  await context?.close().catch(() => undefined);
  await new Promise((done) => server.close(done));
  await rm(profile, { recursive: true, force: true });
  await rm(extension, { recursive: true, force: true });
}

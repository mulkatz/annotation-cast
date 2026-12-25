import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openAsBlob } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { chromium } from 'playwright';
import {
  BlobReader,
  Uint8ArrayWriter,
  ZipReader,
  configure,
} from '@zip.js/zip.js';
import { openSessionPanel } from '../tests/fixtures/acceptance-controls.mjs';
import { stored, until } from '../tests/fixtures/lifecycle-controls.mjs';

// Run after npm run build. Records a fictional shop through the production extension
// and writes the Chrome Web Store images to docs/assets/store/. AI responses are
// mocked and every other external request is blocked: no key, no cost, no real data.
configure({ useWebWorkers: false });
const WIDTH = 1280;
const HEIGHT = 800;
const BAND = 96;
const out = resolve('docs/assets/store');
await mkdir(out, { recursive: true });
await mkdir('.local/store', { recursive: true });
const work = await mkdtemp(resolve('.local/store/run-'));
const extension = resolve(work, 'extension');
const profile = resolve(work, 'profile');
await cp('dist', extension, { recursive: true });

const shop = await readFile('tests/fixtures/store-shop.html');
/** Files of the exported ZIP, served so report.html renders as a user opens it. */
const exported = new Map();
const types = {
  '.html': 'text/html',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webm': 'video/webm',
};
const server = createServer((request, response) => {
  const path = decodeURIComponent(
    new URL(request.url, 'http://localhost').pathname,
  );
  const file = path.startsWith('/export/')
    ? exported.get(path.slice('/export/'.length))
    : path === '/checkout'
      ? shop
      : undefined;
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  response.setHeader('Content-Type', types[extname(path)] ?? 'text/html');
  response.end(file);
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const { port } = server.address();
const origin = 'http://fernway.example.test';
const blocked = [];
/** Spoken statements, each placed at the time of the marker it belongs to. */
const statements = [];
let context;

const issues = [
  {
    say: 'The pay button is cut off. I cannot read which card it charges.',
    title: 'Pay button label is cut off at the right edge',
    description:
      'The label of the pay button is wider than its container, so the end of “Pay $88.50 with saved card” is not visible.',
    expectedBehavior: 'The full button label is readable.',
  },
  {
    say: 'It says ten percent off, but the total is still the full price.',
    title: 'Applied discount does not change the total',
    description:
      'GREEN10 is shown as applied, but the total still equals subtotal plus shipping.',
    expectedBehavior: 'The total includes the 10% discount.',
  },
];

async function size(page, height) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { windowId } = await cdp.send('Browser.getWindowForTarget');
    await cdp.send('Browser.setContentsSize', {
      windowId,
      width: WIDTH,
      height,
    });
  } finally {
    await cdp.detach();
  }
  await page.waitForFunction(
    ([width, expected]) => innerWidth === width && innerHeight === expected,
    [WIDTH, height],
  );
}
async function doubleTap(page, key) {
  for (let index = 0; index < 2; index++) {
    await page.keyboard.press(key);
    await page.waitForTimeout(50);
  }
}
async function answer(route) {
  const request = route.request();
  const url = new URL(request.url());
  if (url.origin === origin || url.protocol === 'chrome-extension:')
    return route.continue();
  if (url.pathname === '/api/v1/audio/transcriptions')
    return route.fulfill({
      json: {
        text: statements.map(({ text }) => text).join(' '),
        segments: statements,
      },
    });
  if (url.pathname === '/api/v1/chat/completions') {
    const data = JSON.parse(request.postDataJSON().messages[1].content[0].text);
    const markers = data.events.filter(({ type }) =>
      ['point', 'rectangle'].includes(type),
    );
    assert.equal(markers.length, issues.length);
    const findings = issues.map(({ title, description, say, ...rest }, i) => {
      const marker = markers[i];
      const [frame] = [...data.frames].sort(
        (a, b) =>
          Math.abs(a.time - marker.time) - Math.abs(b.time - marker.time),
      );
      const quote = data.transcript.find(({ text }) => text === say);
      assert.ok(frame && quote);
      return {
        id: `issue-${i + 1}`,
        title,
        description,
        start: quote.start,
        end: quote.end,
        page: marker.url,
        evidenceIds: [marker.id, frame.id],
        quoteIds: [quote.id],
        hypotheses: [],
        reproduction: [],
        association: 'supported',
        ...rest,
      };
    });
    return route.fulfill({
      json: {
        choices: [{ message: { content: JSON.stringify({ findings }) } }],
      },
    });
  }
  blocked.push(url.origin);
  return route.abort();
}

try {
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    viewport: null,
    acceptDownloads: true,
    locale: 'en-US',
    args: [
      `--load-extension=${extension}`,
      `--disable-extensions-except=${extension}`,
      '--enable-unsafe-extension-debugging',
      `--host-resolver-rules=MAP fernway.example.test:80 127.0.0.1:${port}`,
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${resolve('public/readiness.wav')}`,
      '--autoplay-policy=no-user-gesture-required',
    ],
  });
  context.setDefaultTimeout(20_000);
  await context.route('**/*', answer);
  await context.grantPermissions(['microphone']);
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent('serviceworker'));
  const page = await context.newPage();
  await page.goto(`${origin}/checkout`);
  await size(page, HEIGHT - BAND);
  await worker.evaluate(() =>
    navigator.locks.request('annotation-cast-provider-settings', async () => {
      const key = 'synthetic-store-placeholder';
      const digest = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(key),
      );
      await chrome.storage.local.set({
        settings: { key, diagnostics: false, shiftTapIntervalMs: 180 },
        providerVerification: {
          checkedAt: Date.now(),
          keyFingerprint: [...new Uint8Array(digest)]
            .map((byte) => byte.toString(16).padStart(2, '0'))
            .join(''),
          transcription: 'openai/whisper-large-v3',
          analysis: 'google/gemini-3.8-flash',
          version: 2,
        },
      });
    }),
  );
  const shots = {};
  const shoot = async (target, name) => {
    shots[name] = (await target.screenshot()).toString('base64');
  };

  const frame = await openSessionPanel(context, worker, page);
  await frame.waitForFunction(
    () => !document.querySelector('#session-start').disabled,
  );
  await frame.locator('#session-context summary').click();
  await frame.locator('#project').fill('Fernway checkout');
  await frame.locator('#session-context summary').click();
  await frame.evaluate(() => {
    document.querySelector('.panel-scroll')?.scrollTo({ top: 0 });
    document.activeElement?.blur();
  });
  await page.waitForTimeout(400);
  await shoot(page, 'start');

  await frame.locator('#session-start').click();
  await frame.locator('#dock-stop').waitFor();
  const { id } = await worker.evaluate(
    async () =>
      (await chrome.storage.session.get('activeSession')).activeSession,
  );
  const markers = async () =>
    (await stored(worker, id)).events.filter(({ type }) =>
      ['point', 'rectangle'].includes(type),
    );
  await page.waitForTimeout(2500);
  const pay = await page.locator('.pay').boundingBox();
  await page.mouse.move(pay.x - 12, pay.y - 10, { steps: 8 });
  await doubleTap(page, 'Shift');
  await page.waitForTimeout(350);
  await page.mouse.down();
  await page.mouse.move(pay.x + pay.width + 26, pay.y + pay.height + 12, {
    steps: 25,
  });
  // Hold like a person does, so the captured frame shows the final outline.
  await page.waitForTimeout(900);
  await page.mouse.up();
  await until(async () => (await markers()).length === 1, 'the area marker');
  // The outline stays for two seconds; the dock confirms it within one.
  await page.waitForTimeout(900);
  await shoot(page, 'mark');
  await page.waitForTimeout(3500);
  const total = await page.locator('#total').boundingBox();
  await page.mouse.move(total.x + total.width - 30, total.y + 28, { steps: 8 });
  await page.waitForTimeout(600);
  await doubleTap(page, 'Control');
  await until(async () => (await markers()).length === 2, 'the point marker');
  await page.waitForTimeout(3000);
  for (const [i, marker] of (await markers()).entries())
    statements.push({
      start: Math.max(0, marker.time / 1000 - 1.6),
      end: marker.time / 1000 + 1.2,
      text: issues[i].say,
    });

  const opened = context.waitForEvent('page');
  await frame.locator('#dock-stop').click();
  const app = await opened;
  await app.waitForLoadState('domcontentloaded');
  await size(app, HEIGHT - BAND);
  await app.waitForFunction(
    () => !document.querySelector('#transfer-consent').disabled,
  );
  await app.evaluate(() => scrollTo(0, 0));
  await app.waitForTimeout(400);
  await shoot(app, 'review');
  await app.locator('#transfer-consent').check();
  await app.locator('#analyze').click();
  await app.locator('#results article').nth(1).waitFor();
  await app.waitForFunction(() => !document.querySelector('#export').disabled);
  await app.waitForFunction(() =>
    [...document.querySelectorAll('#results article > figure img')].every(
      (image) => image.complete && image.naturalWidth,
    ),
  );
  await app.evaluate(() => {
    document.activeElement?.blur();
    scrollTo(0, 0);
  });
  await app.waitForTimeout(400);
  await shoot(app, 'findings');

  const downloading = app.waitForEvent('download');
  await app.locator('#export').click();
  const zip = resolve(work, 'export.zip');
  await (await downloading).saveAs(zip);
  const archive = new ZipReader(new BlobReader(await openAsBlob(zip)));
  for (const entry of await archive.getEntries())
    if (!entry.directory)
      exported.set(
        entry.filename,
        Buffer.from(await entry.getData(new Uint8ArrayWriter())),
      );
  await archive.close();
  const report = await context.newPage();
  await report.goto(`${origin}/export/report.html`);
  await size(report, HEIGHT - BAND);
  // Lead with a complete finding: quote, marked screenshot and measured facts.
  await report
    .getByRole('heading', { name: /^#1/ })
    .evaluate((node) =>
      scrollTo(0, node.getBoundingClientRect().top + scrollY - 48),
    );
  await report.waitForTimeout(600);
  await shoot(report, 'report');
  assert.deepEqual(blocked, [], 'No unexpected external request.');
  await context.close();

  // Editorial frame around untouched product screenshots, in the Cutline style.
  const font = (await readFile('public/fonts/space-grotesk.ttf')).toString(
    'base64',
  );
  // The listing shows the same icon as the store and the toolbar.
  const icon = (
    await readFile('docs/assets/annotation-cast-icon.png')
  ).toString('base64');
  const mark = `<img class="icon" src="data:image/png;base64,${icon}" alt="">`;
  const css = `@font-face{font-family:SG;src:url(data:font/ttf;base64,${font});font-weight:300 700}
    *{box-sizing:border-box;margin:0}body{font-family:SG;color:#191f2b;background:#f2cf45;overflow:hidden}`;
  const browser = await chromium.launch({ channel: 'chromium' });
  try {
    const canvas = await browser.newPage();
    const render = async (name, width, height, html) => {
      await canvas.setViewportSize({ width, height });
      await canvas.setContent(`<style>${css}</style>${html}`);
      await canvas.evaluate(() => document.fonts.ready);
      await canvas.waitForTimeout(100);
      await canvas.screenshot({ path: resolve(out, `${name}.png`) });
    };
    const screenshots = [
      ['1-mark', 'mark', 'Say what is wrong. Mark where.'],
      ['2-findings', 'findings', 'Every finding keeps its evidence.'],
      ['3-report', 'report', 'Share it, or hand it to your coding agent.'],
      ['4-review', 'review', 'See what will be sent before you agree.'],
      ['5-start', 'start', 'Start on the page you are testing.'],
    ];
    for (const [name, shot, headline] of screenshots)
      await render(
        name,
        WIDTH,
        HEIGHT,
        `<style>header{height:${BAND}px;padding:0 40px;display:flex;align-items:center;justify-content:space-between;border-bottom:3px solid #191f2b}
        h1{font-size:38px;letter-spacing:-1px;font-weight:700}div{display:flex;align-items:center;gap:12px;font-size:20px;font-weight:600}.icon{width:46px}.shot{display:block;width:${WIDTH}px}</style>
        <header><h1>${headline}</h1><div>${mark}Annotation Cast</div></header><img class="shot" src="data:image/png;base64,${shots[shot]}">`,
      );
    // Promo tiles carry the brand and the marker gesture, without any copy.
    const tile = (scale) => `<style>
      .stage{position:absolute;inset:0;display:grid;place-items:center;background:#f2cf45}
      .card{position:relative;width:${236 * scale}px;height:${150 * scale}px;background:#fffdf3;border:${3 * scale}px solid #191f2b;border-radius:0 0 ${16 * scale}px 0;box-shadow:${8 * scale}px ${8 * scale}px 0 #191f2b}
      .line{position:absolute;left:${22 * scale}px;height:${9 * scale}px;background:#c9c6b6}
      .button{position:absolute;left:${104 * scale}px;top:${88 * scale}px;width:${82 * scale}px;height:${26 * scale}px;background:#2548db}
      .area{position:absolute;left:${92 * scale}px;top:${76 * scale}px;width:${166 * scale}px;height:${50 * scale}px;border:${4 * scale}px solid #e5383b}
      .icon{position:absolute;left:${-44 * scale}px;top:${-40 * scale}px;width:${96 * scale}px}</style>
      <div class="stage"><div class="card"><i class="line" style="top:${30 * scale}px;left:${62 * scale}px;width:${120 * scale}px"></i><i class="line" style="top:${50 * scale}px;left:${62 * scale}px;width:${84 * scale}px"></i><i class="button"></i><i class="area"></i>${mark}</div></div>`;
    await render('promo-small-440x280', 440, 280, tile(1.15));
    await render('promo-marquee-1400x560', 1400, 560, tile(2.35));
    // Link preview for GitHub; uploaded by hand in the repository settings.
    await render(
      '../social-preview',
      1280,
      640,
      `<style>body{padding:88px 96px}.icon{width:132px;display:block;margin:0 0 44px -4px}h1{font-size:92px;letter-spacing:-3px;line-height:1}p{font-size:38px;line-height:1.3;margin-top:28px;max-width:980px;font-weight:500}</style>
      ${mark}<h1>Annotation Cast</h1><p>Say what is wrong. Mark where. Hand your coding agent the evidence.</p>`,
    );
  } finally {
    await browser.close();
  }
  await writeFile(resolve(work, 'statements.json'), JSON.stringify(statements));
  console.log(`Store images written to ${out}. AI responses were mocked.`);
} finally {
  await context?.close().catch(() => undefined);
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
}

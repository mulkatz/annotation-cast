import { chromium } from 'playwright';
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, rm, writeFile, mkdtemp } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

// Builds a synthetic evidence bundle through the production pipeline and export with
// stubbed provider responses, then opens report.html from disk to check it renders.
// It shows report structure and rendering; it says nothing about live finding quality.
const work = resolve('.local/report-sample');
const extension = resolve(work, 'extension');
const bundle = resolve(work, 'bundle');
await rm(work, { recursive: true, force: true });
await mkdir(work, { recursive: true });
await cp('dist', extension, { recursive: true });
await writeFile(
  resolve(extension, 'sample.html'),
  '<!doctype html><html><head><title>Synthetic report sample</title></head><body><script src="sample.js"></script></body></html>',
);
const harness = String.raw`
import { MODELS, SessionSchema } from './src/core/schema';
import { addEvent, closeMedia, writeMedia, getSession, saveSession } from './src/core/store';
import { processSession } from './src/core/pipeline';
import { exportZip } from './src/core/export';

const W = 1280, H = 720;
const page = 'https://shop.example.test/checkout';
const viewport = { width: W, height: H, scrollX: 0, scrollY: 0, devicePixelRatio: 1, scale: 1 };
function drawPage(context: CanvasRenderingContext2D, hover: boolean) {
  context.fillStyle = '#ffffff'; context.fillRect(0, 0, W, H);
  context.fillStyle = '#1d2939'; context.fillRect(0, 0, W, 64);
  context.fillStyle = '#ffffff'; context.font = 'bold 24px sans-serif'; context.fillText('Example Shop', 32, 41);
  context.fillStyle = '#101828'; context.font = 'bold 30px sans-serif'; context.fillText('Checkout', 32, 120);
  context.font = '20px sans-serif';
  [['Walking shoes', '79,00 €'], ['Socks (3 pairs)', '12,00 €'], ['Shipping', '4,90 €']].forEach(([name, price], index) => {
    const y = 180 + index * (index === 2 ? 70 : 52);
    context.fillStyle = '#344054'; context.fillText(name, 32, y); context.fillText(price, 620, y);
    context.fillStyle = '#eaecf0'; context.fillRect(32, y + 16, 680, 1);
  });
  context.fillStyle = '#344054'; context.fillText('', 32, 400);
  context.strokeStyle = '#98a2b3'; context.lineWidth = 1; context.strokeRect(32, 380, 300, 44);
  context.fillStyle = '#98a2b3'; context.fillText('XXXX-XXXX', 44, 409);
  context.fillStyle = '#101828'; context.font = 'bold 22px sans-serif'; context.fillText('Total 95,90 €', 32, 490);
  context.save(); context.beginPath(); context.rect(0, 520, 760, 80); context.clip();
  context.fillStyle = hover ? '#0b4fb3' : '#175cd3'; context.fillRect(560, 530, 260, 56);
  context.fillStyle = '#ffffff'; context.font = 'bold 22px sans-serif'; context.fillText('Pay 95,90 € now', 600, 566);
  context.restore();
  if (hover) { context.fillStyle = '#101828'; context.fillRect(520, 600, 250, 34); context.fillStyle = '#fff'; context.font = '15px sans-serif'; context.fillText('Secure payment via card', 532, 622); }
}
async function run() {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; document.body.append(canvas);
  const context = canvas.getContext('2d')!;
  let hover = false; drawPage(context, hover);
  const timer = setInterval(() => drawPage(context, hover), 100);
  const microphone = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  const combined = new MediaStream([...canvas.captureStream(10).getVideoTracks(), ...microphone.getAudioTracks()]);
  const id = 'synthetic-report-sample'; const recordingPath = id + '/recording.webm';
  const recorder = new MediaRecorder(combined, { mimeType: 'video/webm;codecs=vp8,opus' });
  const audioRecorder = new MediaRecorder(microphone, { mimeType: 'audio/webm;codecs=opus' });
  let writes = Promise.resolve(); const audioChunks: Blob[] = [];
  recorder.ondataavailable = (event) => { if (event.data.size) writes = writes.then(() => writeMedia(recordingPath, event.data, true)); };
  audioRecorder.ondataavailable = (event) => { if (event.data.size) audioChunks.push(event.data); };
  const stopped = Promise.all([new Promise((r) => { recorder.onstop = r; }), new Promise((r) => { audioRecorder.onstop = r; })]);
  const started = performance.now();
  recorder.start(500); audioRecorder.start();
  const frames: { id: string; time: number; path: string; eventIds: string[]; trigger?: 'marker' | 'marker-intent' }[] = [];
  const snap = async (id: string, eventIds: string[] = [], trigger?: 'marker' | 'marker-intent') => {
    const blob = await new Promise<Blob>((done) => canvas.toBlob((value) => done(value!), 'image/jpeg', 0.85));
    const time = Math.round(performance.now() - started);
    const frame = { id: id + '-' + time, time, path: 'screenshots/' + id + '-' + time + '.jpg', eventIds, ...(trigger ? { trigger } : {}) };
    await writeMedia(id_ + '/' + frame.path, blob); frames.push(frame); return frame;
  };
  const id_ = id;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  await wait(300); await snap('frame');
  await wait(700); hover = true; await wait(250); const intent = await snap('frame-intent', [], 'marker-intent');
  hover = false; await wait(400);
  const rectTime = Math.round(performance.now() - started);
  await wait(150); const rectFrame = await snap('frame-marker', ['rect-pay'], 'marker');
  intent.eventIds.push('rect-pay');
  await wait(800); await snap('frame');
  await wait(800); const pointTime = Math.round(performance.now() - started);
  await wait(100); await snap('frame-marker', ['point-promo'], 'marker');
  await wait(900); await snap('frame');
  await wait(900); await snap('frame');
  await wait(600);
  recorder.stop(); audioRecorder.stop(); await stopped; await writes; await closeMedia(recordingPath);
  clearInterval(timer); combined.getTracks().forEach((track) => track.stop());
  const duration = performance.now() - started;
  const audioPath = id + '/audio/audio-1.webm';
  await writeMedia(audioPath, new Blob(audioChunks, { type: 'audio/webm' }));
  const session = SessionSchema.parse({ schemaVersion: 1, id, createdAt: Date.now(), tabId: 1, url: page, notes: { project: 'Example Shop', objective: 'Check the checkout page before release', environment: 'Chrome, staging', reference: 'build 2026.12.14-rc1' }, status: 'stopped', startedAt: Date.now(), duration, diagnostics: true, models: MODELS, audio: [{ id: 'audio-1', path: audioPath, start: 0, end: duration }], transcript: [], frames, findings: [], completedSegments: [], completedBatches: [], error: '', recordingPath, sanitization: {} });
  await saveSession(session);
  const event = (id: string, type: string, time: number, data: Record<string, unknown>, url = page) => addEvent({ id, sessionId: session.id, time, type: type as never, url, data: data as never });
  await event('ctx-1', 'context', 50, { reason: 'page context initialized', viewport });
  await event('ptr-1', 'pointer', 900, { x: 640, y: 560, viewport });
  await event('net-500', 'network', rectTime - 300, { method: 'POST', status: 500, duration: 132, error: '' }, 'https://shop.example.test/api/cart/total');
  await event('rect-pay', 'rectangle', rectTime, { x: 540, y: 520, width: 300, height: 76, viewport, selection: '', candidates: [
    { tag: 'button', selector: 'button.pay-button', role: '', label: 'Pay 95,90 € now', box: { x: 560, y: 530, width: 260, height: 56 }, attributes: { type: 'submit', 'data-testid': 'pay' }, hasLabel: false, parentBox: { x: 0, y: 520, width: 760, height: 80 }, scroll: { width: 260, height: 56, clientWidth: 260, clientHeight: 56 }, styles: { display: 'inline-flex', overflowX: 'visible', whiteSpace: 'nowrap', padding: '0px 40px', fontSize: '22px', lineHeight: '56px', fontWeight: '700', color: 'rgb(255, 255, 255)' } },
    { tag: 'div', selector: 'div.checkout-actions', role: '', label: 'Pay 95,90 € now', box: { x: 0, y: 520, width: 760, height: 80 }, attributes: {}, hasLabel: null, parentBox: { x: 0, y: 0, width: 1280, height: 720 }, scroll: { width: 820, height: 80, clientWidth: 760, clientHeight: 80 }, styles: { display: 'flex', overflowX: 'hidden', width: '760px', justifyContent: 'flex-end', flexDirection: 'row', gap: '0px', padding: '0px', fontSize: '16px', lineHeight: '24px', fontWeight: '400', color: 'rgb(16, 24, 40)' } },
  ], limitations: [] });
  await event('err-1', 'console', rectTime + 500, { level: 'error', text: "TypeError: Cannot read properties of undefined (reading 'total')", stack: [{ functionName: 'renderTotal', url: 'https://shop.example.test/assets/checkout.js', lineNumber: 211, columnNumber: 17 }] }, '');
  await event('point-promo', 'point', pointTime, { x: 180, y: 402, viewport, selection: '', candidates: [
    { tag: 'input', selector: 'input#promo', role: '', label: '', box: { x: 32, y: 380, width: 300, height: 44 }, attributes: { id: 'promo', name: 'promo', type: 'text', placeholder: 'XXXX-XXXX' }, hasLabel: false, parentBox: { x: 32, y: 370, width: 680, height: 64 }, scroll: { width: 300, height: 44, clientWidth: 300, clientHeight: 44 }, styles: { display: 'block', padding: '10px 12px', fontSize: '20px', lineHeight: '24px', fontWeight: '400', color: 'rgb(152, 162, 179)' } },
    { tag: 'form', selector: 'form.promo-form', role: '', label: '', box: { x: 32, y: 370, width: 680, height: 64 }, attributes: {}, hasLabel: null, parentBox: { x: 0, y: 0, width: 1280, height: 720 }, scroll: { width: 680, height: 64, clientWidth: 680, clientHeight: 64 }, styles: { display: 'block', padding: '0px', fontSize: '16px', lineHeight: '24px', fontWeight: '400', color: 'rgb(16, 24, 40)' } },
  ], limitations: [] });
  await event('scroll-1', 'scroll', pointTime + 1500, { ...viewport, scrollY: 240 });
  await event('point-extra', 'point', Math.round(duration) - 300, { x: 900, y: 200, viewport: { ...viewport, scrollY: 240 }, selection: '', candidates: [], limitations: [] });
  const statements = [
    { start: (rectTime - 900) / 1000, end: (rectTime + 900) / 1000, text: 'The pay button is cut off on the right, I cannot read the whole price.' },
    { start: (pointTime - 400) / 1000, end: (pointTime + 800) / 1000, text: 'This promo code field has no label, I do not know what to type here.' },
    { start: (pointTime + 1700) / 1000, end: (pointTime + 2600) / 1000, text: 'And the spacing between the shipping row and the others looks uneven. It should be the same as the other rows.' },
  ];
  globalThis.fetch = async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = String(input); const payload = JSON.parse(String(options?.body));
    if (url.endsWith('/audio/transcriptions')) return Response.json({ text: statements.map((item) => item.text).join(' '), segments: statements });
    if (url.endsWith('/chat/completions')) {
      const evidence = JSON.parse(payload.messages[1].content[0].text);
      const quote = (fragment: string) => evidence.transcript.find((item: { text: string }) => item.text.includes(fragment)).id;
      const findings = [
        { id: 'issue-1', title: 'Pay button is clipped at the right edge', description: 'The user reports that the pay button is cut off on the right and the full price is not readable. The marked frame shows the button text truncated at the container edge.', start: Math.round(statements[0].start * 1000), end: Math.round(statements[0].end * 1000), page, evidenceIds: ['rect-pay', rectFrame.id], quoteIds: [quote('pay button')], hypotheses: ['The actions container may clip overflowing content (overflow hidden) at a fixed width.'], expectedBehavior: null, reproduction: [], association: 'supported' },
        { id: 'issue-2', title: 'Promo code field has no label', description: 'The user says the promo code field has no label and they do not know what to enter.', start: Math.round(statements[1].start * 1000), end: Math.round(statements[1].end * 1000), page, evidenceIds: ['point-promo'], quoteIds: [quote('promo code')], hypotheses: [], expectedBehavior: null, reproduction: [], association: 'supported' },
        { id: 'issue-3', title: 'Uneven spacing around the shipping row', description: 'The user perceives the spacing between the shipping row and the other rows as uneven.', start: Math.round(statements[2].start * 1000), end: Math.min(Math.round(statements[2].end * 1000), Math.floor(duration)), page, evidenceIds: [], quoteIds: [quote('spacing')], hypotheses: [], expectedBehavior: 'The spacing should be the same as between the other rows.', reproduction: [], association: 'incomplete' },
      ];
      return Response.json({ choices: [{ message: { content: JSON.stringify({ findings }) } }] });
    }
    throw new Error('Unexpected network request in the report sample.');
  };
  const done = await processSession(id, 'synthetic-sample-key', new AbortController().signal, () => undefined);
  if (done.status !== 'complete') throw new Error('Sample processing did not complete: ' + JSON.stringify(done.failures));
  const zip = await exportZip(await getSession(id), 'synthetic-sample-key', () => undefined);
  const bytes = new Uint8Array(await zip.arrayBuffer());
  let binary = ''; for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}
Object.assign(globalThis, { runReportSample: run });
`;
await build({
  stdin: {
    contents: harness,
    resolveDir: process.cwd(),
    sourcefile: 'report-sample.ts',
    loader: 'ts',
  },
  outfile: resolve(extension, 'sample.js'),
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  legalComments: 'none',
});
const profile = await mkdtemp(resolve(work, 'profile-'));
const context = await chromium.launchPersistentContext(profile, {
  channel: 'chromium',
  headless: true,
  args: [
    `--disable-extensions-except=${extension}`,
    `--load-extension=${extension}`,
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    `--use-file-for-fake-audio-capture=${resolve('public/readiness.wav')}`,
  ],
});
try {
  await context.route('https://**', (route) => route.abort());
  await context.grantPermissions(['microphone']);
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent('serviceworker'));
  const extensionId = new URL(worker.url()).host;
  const samplePage = await context.newPage();
  await samplePage.goto(`chrome-extension://${extensionId}/sample.html`);
  const zip = await samplePage.evaluate(() => globalThis.runReportSample());
  await writeFile(resolve(work, 'bundle.zip'), Buffer.from(zip, 'base64'));
  await mkdir(bundle, { recursive: true });
  execFileSync('unzip', [
    '-q',
    '-o',
    resolve(work, 'bundle.zip'),
    '-d',
    bundle,
  ]);

  const report = await context.newPage();
  const problems = [];
  report.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  report.on('requestfailed', (request) =>
    problems.push(`failed: ${request.url()}`),
  );
  await report.setViewportSize({ width: 1280, height: 900 });
  await report.goto(pathToFileURL(resolve(bundle, 'report.html')).href);
  const images = await report.evaluate(async () => {
    const all = [...document.images];
    for (const image of all) {
      image.loading = 'eager';
      if (!image.complete)
        await new Promise(
          (done) =>
            image.addEventListener('load', done, { once: true }) ||
            image.addEventListener('error', done, { once: true }),
        );
    }
    return all.map((image) => ({
      src: image.getAttribute('src'),
      width: image.naturalWidth,
    }));
  });
  assert.ok(images.length >= 4, 'The sample report must show screenshots.');
  assert.ok(
    images.every((image) => image.width > 0),
    `Every report image must load from disk: ${JSON.stringify(images)}`,
  );
  assert.ok(
    images.some((image) => image.src.startsWith('screenshots/annotated/')),
    'Annotated screenshots must be shown.',
  );
  assert.deepEqual(
    problems,
    [],
    'The report must load without console errors or failed requests.',
  );
  await report.screenshot({
    path: resolve(work, 'report.png'),
    fullPage: true,
  });
  await report.setViewportSize({ width: 420, height: 900 });
  assert.equal(
    await report.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    true,
    'The report must fit a narrow window.',
  );
  await report.screenshot({
    path: resolve(work, 'report-narrow.png'),
    fullPage: true,
  });
  console.log(
    `Report sample: ${bundle} (${images.length} images rendered from disk). Screenshots: ${resolve(work, 'report.png')}. Provider responses were stubbed; this checks structure and rendering, not finding quality.`,
  );
} finally {
  await context.close();
}

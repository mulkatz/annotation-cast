import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const work = resolve('.local/recording-review');
await mkdir(work, { recursive: true });
const run = await mkdtemp(resolve(work, 'test-'));
const extension = resolve(run, 'extension');
const profile = resolve(run, 'profile');
const longMedia = process.env.REVIEW_LONG === '1';
let context;

try {
  await cp('dist', extension, { recursive: true });
  await writeFile(
    resolve(extension, 'review-fixture.html'),
    '<!doctype html><title>Synthetic recording review</title><body><script src="review-fixture.js"></script>',
  );
  await build({
    entryPoints: ['tests/fixtures/recording-review.ts'],
    outfile: resolve(extension, 'review-fixture.js'),
    bundle: true,
    target: 'chrome120',
  });
  if (longMedia) {
    execFileSync(
      'ffmpeg',
      [
        '-nostdin',
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=c=0x2442a0:s=160x90:r=1',
        '-t',
        '1800',
        '-c:v',
        'libvpx',
        '-g',
        '20',
        resolve(extension, 'synthetic-long.webm'),
      ],
      { timeout: 30_000, stdio: 'inherit' },
    );
  }
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1440, height: 900 },
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
      '--autoplay-policy=no-user-gesture-required',
      '--host-resolver-rules=MAP * ~NOTFOUND',
    ],
  });
  const blocked = [];
  await context.route(/^https?:\/\//, (route) => {
    blocked.push(new URL(route.request().url()).origin);
    return route.abort();
  });
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent('serviceworker'));
  const origin = `chrome-extension://${new URL(worker.url()).host}`;
  const fixture = await context.newPage();
  await fixture.goto(`${origin}/review-fixture.html`);
  await fixture.evaluate(
    (long) => globalThis.seedRecordingReview(long),
    longMedia,
  );
  await fixture.close();

  await context.addInitScript(() => {
    if (!location.pathname.endsWith('/app.html')) return;
    const created = new Map();
    const revoked = new Set();
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (file) => {
      const url = create(file);
      created.set(url, file.type);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      revoked.add(url);
      return revoke(url);
    };
    const handles = FileSystemFileHandle.prototype;
    const getFile = handles.getFile;
    const getEvents = IDBIndex.prototype.getAll;
    let failEventsFor;
    IDBIndex.prototype.getAll = function (query, ...rest) {
      if (this.name === 'sessionId' && query === failEventsFor)
        throw new DOMException('Synthetic event read failure.');
      return getEvents.call(this, query, ...rest);
    };
    let deferredFilename;
    let releaseFile;
    handles.getFile = async function () {
      const file = await getFile.call(this);
      if (file.name === deferredFilename) {
        deferredFilename = undefined;
        await new Promise((resolve) => {
          releaseFile = resolve;
        });
        releaseFile = undefined;
      }
      return file;
    };
    const animate = Element.prototype.animate;
    let detailFades = 0;
    Element.prototype.animate = function (...args) {
      if (this.id === 'review-detail') detailFades++;
      return animate.apply(this, args);
    };
    const requestFrame = window.requestAnimationFrame.bind(window);
    let frameCount = 0;
    window.requestAnimationFrame = (callback) =>
      requestFrame((time) => {
        frameCount++;
        callback(time);
      });
    Object.assign(globalThis, {
      reviewProbe: {
        activeVideos: () =>
          [...created]
            .filter(([url, type]) => type === 'video/webm' && !revoked.has(url))
            .map(([url]) => url),
        activeImages: () =>
          [...created].filter(
            ([url, type]) => type.startsWith('image/') && !revoked.has(url),
          ).length,
        fades: () => detailFades,
        setHidden: (hidden) => {
          if (hidden)
            Object.defineProperty(document, 'hidden', {
              configurable: true,
              get: () => true,
            });
          else delete document.hidden;
          document.dispatchEvent(new Event('visibilitychange'));
        },
        deferFile: (filename) => {
          deferredFilename = filename;
        },
        fileDeferred: () => !!releaseFile,
        releaseFile: () => releaseFile?.(),
        failEvents: (sessionId) => {
          failEventsFor = sessionId;
        },
        frames: () => frameCount,
      },
    });
  });

  const page = await context.newPage();
  page.setDefaultTimeout(6_000);
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(`${origin}/app.html#sessions`);
  const review = page.locator('#recording-review');
  const video = page.locator('#review-video');
  const sources = page.locator('#review-transcript');
  const detail = page.locator('#review-detail');
  const mode = page.locator('#review-mode');
  const jump = page.locator('#review-jump');
  const follow = page.locator('#review-follow');
  const back = page.locator('#review-back');
  const viewer = page.locator('#review-viewer');
  const entry = page.locator('#review-recording');
  const savedImages = page.locator('#review-images');
  const source = (key) => sources.locator(`button[data-source-key="${key}"]`);
  const activeVideos = () =>
    page.evaluate(() => globalThis.reviewProbe.activeVideos());
  const selectSession = (id) => page.locator('#sessions').selectOption(id);
  const open = async (id) => {
    await selectSession(id);
    await entry.click();
    await review.waitFor({ state: 'visible' });
  };
  const waitForTime = (time) =>
    page.waitForFunction((seconds) => {
      const video = document.querySelector('#review-video');
      return (
        video && !video.seeking && Math.abs(video.currentTime - seconds) < 0.025
      );
    }, time);
  const ready = () =>
    page.waitForFunction(() => {
      const video = document.querySelector('#review-video');
      return (
        video &&
        video.readyState >= HTMLMediaElement.HAVE_METADATA &&
        video.seekable.length > 0
      );
    });
  const setTime = async (time) => {
    await video.evaluate((node, seconds) => {
      node.currentTime = seconds;
    }, time);
    await waitForTime(time);
  };
  const close = async () => {
    await back.click();
    await review.waitFor({ state: 'hidden' });
    await page.waitForFunction(
      () => globalThis.reviewProbe.activeVideos().length === 0,
    );
  };

  await open('review-complete');
  await ready();
  assert.equal(await activeVideos().then((urls) => urls.length), 1);
  assert.equal(await video.evaluate((node) => node.duration), Infinity);
  await page.waitForFunction(() =>
    document
      .querySelector('#review-detail')
      .textContent.includes('Open the release checklist.'),
  );
  const playerBox = await video.boundingBox();
  const transcriptBox = await sources.boundingBox();
  assert.ok(
    playerBox.x + playerBox.width <= transcriptBox.x,
    'Wide layout places the video beside the transcript.',
  );
  await page.screenshot({ path: resolve(work, 'desktop.png'), fullPage: true });

  const fades = () => page.evaluate(() => globalThis.reviewProbe.fades());
  const fadesBeforePlay = await fades();
  await video.focus();
  await setTime(3.7);
  await video.evaluate((node) => node.play());
  // During playback a mark inside a running statement starts later and takes
  // over for its display window; its list row becomes current.
  const markWhilePlaying = await page.waitForFunction(() => {
    const node = document.querySelector('#review-video');
    const row = document.querySelector(
      '#review-transcript [data-source-key="marker:point-2"]',
    );
    return (
      !node.paused &&
      document.querySelector('#review-source-title').textContent ===
        'Point mark · 00:04.000' &&
      row?.getAttribute('aria-current') === 'time' &&
      node.currentTime
    );
  });
  const markSeenAt = await markWhilePlaying.jsonValue();
  assert.ok(markSeenAt >= 4 && markSeenAt < 6, String(markSeenAt));
  assert.equal(
    await video.evaluate((node) => document.activeElement === node),
    true,
  );
  await video.evaluate((node) => node.pause());
  assert.ok(
    (await fades()) > fadesBeforePlay,
    'Ordinary playback boundaries fade in the new context.',
  );
  const fadesBeforeScrub = await fades();
  // The 940 ms mark overrides the statement running since 900 ms.
  await setTime(0.97);
  await page.waitForFunction(
    () =>
      document.querySelector('#review-source-title').textContent ===
      'Area mark · 00:00.940',
  );
  assert.equal(
    await source('marker:area-1').getAttribute('aria-current'),
    'time',
  );
  // A statement starting later inside the mark window takes over.
  await setTime(2.2);
  await page.waitForFunction(() =>
    document
      .querySelector('#review-detail')
      .textContent.includes('confirmation appeared'),
  );
  assert.equal(
    await source('marker:area-1').getAttribute('aria-current'),
    null,
  );
  assert.equal(
    await fades(),
    fadesBeforeScrub,
    'Scrubbing updates context immediately without a fade.',
  );

  const earlier = source('transcript:audio-1-quote-2');
  await earlier.focus();
  await earlier.press('Enter');
  assert.match(await mode.innerText(), /Reading/i);
  assert.match(await detail.innerText(), /release notes are unchecked/);
  assert.equal(await video.evaluate((node) => node.currentTime), 2.2);
  assert.ok(await source('marker:point-1').isVisible());
  assert.ok(await source('marker:area-1').isVisible());
  const image = detail.locator('[data-frame-id="frame-cited"]');
  await image.waitFor({ state: 'visible' });
  await page.screenshot({
    path: resolve(work, 'earlier-source.png'),
    fullPage: true,
  });
  assert.match(await detail.innerText(), /Model.cited/i);
  const imageChoices = detail.getByRole('combobox');
  const chooseImage = async (id) =>
    imageChoices.selectOption(
      await imageChoices
        .locator('option')
        .filter({ hasText: id })
        .getAttribute('value'),
    );
  await chooseImage('frame-nearby');
  assert.match(await detail.innerText(), /Temporal candidate/i);
  await chooseImage('frame-cited');
  await image.waitFor({ state: 'visible' });
  await image.focus();
  const originalReading = await detail.evaluate((node) => node.scrollTop);
  const originalTranscript = await sources.evaluate((node) => node.scrollTop);
  await image.press('Enter');
  await viewer.waitFor({ state: 'visible' });
  const viewerImage = viewer.locator('img');
  await viewerImage.evaluate((img) => img.decode());
  assert.equal(await viewerImage.evaluate((img) => img.naturalWidth), 960);
  const imagePixel = await viewerImage.evaluate((img) => {
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const paint = canvas.getContext('2d');
    paint.drawImage(img, 0, 0);
    return [...paint.getImageData(62, 190, 1, 1).data];
  });
  assert.ok(
    imagePixel[2] > imagePixel[1] * 2,
    'Viewer must show the blue cited image, not the green nearby image.',
  );
  await viewer.getByRole('button', { name: 'Original size' }).click();
  assert.equal(
    await viewerImage.evaluate((img) => img.getBoundingClientRect().width),
    960,
  );
  await viewer.getByRole('button', { name: 'Fit to window' }).click();
  await page.keyboard.press('Escape');
  await viewer.waitFor({ state: 'hidden' });
  assert.equal(
    await image.evaluate((node) => document.activeElement === node),
    true,
  );
  assert.equal(
    await detail.evaluate((node) => node.scrollTop),
    originalReading,
  );
  assert.equal(
    await sources.evaluate((node) => node.scrollTop),
    originalTranscript,
  );
  assert.equal(await video.evaluate((node) => node.currentTime), 2.2);

  await jump.click();
  await waitForTime(1.001);
  assert.equal(await video.evaluate((node) => node.paused), true);
  assert.match(await mode.innerText(), /Reading/i);
  await follow.click();
  assert.match(await mode.innerText(), /Following/i);
  // The statement starting at 1.001 s replaces the 940 ms mark.
  assert.match(await detail.innerText(), /release notes are unchecked/);
  assert.equal(await video.evaluate((node) => node.paused), true);
  await earlier.click();
  await setTime(2.7);
  assert.match(await detail.innerText(), /release notes are unchecked/);
  const beforeFollow = await page.evaluate(() => scrollY);
  await follow.click();
  assert.match(await mode.innerText(), /Following/i);
  assert.equal(await video.evaluate((node) => node.currentTime), 2.7);
  assert.equal(await video.evaluate((node) => node.paused), true);
  assert.equal(await page.evaluate(() => scrollY), beforeFollow);
  assert.match(
    await page.locator('#review-page-context').innerText(),
    /Page (details|context) unavailable/i,
  );
  await setTime(3.2);
  await review
    .getByText(/No (transcript|text) at this (video )?time/i)
    .first()
    .waitFor();
  await setTime(3.62);
  await page.waitForFunction(() =>
    document
      .querySelector('#review-detail')
      .textContent.includes('page is available again'),
  );

  await source('marker:point-1').click();
  assert.match(await detail.innerText(), /No linked text/i);
  assert.match(await detail.innerText(), /Temporal candidate/i);
  await source('marker:area-1').click();
  assert.match(await detail.innerText(), /No linked text/i);
  assert.match(await detail.innerText(), /No image for this item/i);
  await savedImages.click();
  await source('frame:frame-absent').click();
  await page
    .getByText(
      /Image unavailable|Image file is unavailable|Image could not be loaded/i,
    )
    .first()
    .waitFor();
  assert.equal(await video.evaluate((node) => node.currentTime), 3.62);
  await video.evaluate((node) => node.play());
  await jump.click();
  await page.waitForFunction(() => {
    const video = document.querySelector('#review-video');
    return (
      !video.seeking &&
      !video.paused &&
      video.currentTime >= 1.4 &&
      video.currentTime < 2
    );
  });
  await video.evaluate((node) => node.pause());

  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  assert.ok((await sources.boundingBox()).y > (await video.boundingBox()).y);
  await savedImages.click();
  await earlier.click();
  await detail.locator('[data-frame-id="frame-cited"]').click();
  await viewer.getByRole('button', { name: 'Original size' }).click();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await page.screenshot({ path: resolve(work, 'mobile-image.png') });
  await page.keyboard.press('Escape');
  await waitForTime(await video.evaluate((node) => node.currentTime));
  const startFrames = await page.evaluate(() =>
    globalThis.reviewProbe.frames(),
  );
  await page.waitForTimeout(180);
  assert.equal(
    await page.evaluate(() => globalThis.reviewProbe.frames()),
    startFrames,
    'A visible, paused player must stop scheduling idle samples.',
  );

  // Automatic page-context changes must not move the narrow reading panes.
  await follow.click();
  const pageContext = page.locator('#review-page-context');
  await setTime(1.2);
  assert.equal(await pageContext.textContent(), '');
  const panesWithPage = (await sources.boundingBox()).y;
  await setTime(2.7);
  assert.match(await pageContext.textContent(), /Page details unavailable/);
  assert.equal((await sources.boundingBox()).y, panesWithPage);

  // Reduced motion: ordinary playback boundaries update without a fade.
  const reducedFades = await fades();
  await setTime(3.7);
  await video.evaluate((node) => node.play());
  await page.waitForFunction(() =>
    document
      .querySelector('#review-source-title')
      .textContent.startsWith('Point mark'),
  );
  await video.evaluate((node) => node.pause());
  assert.equal(await fades(), reducedFades);
  await setTime(0.5);

  // Sampling stops when a drag is cleared by blur and while hidden.
  const frames = () => page.evaluate(() => globalThis.reviewProbe.frames());
  const assertIdle = async (message) => {
    await page.waitForTimeout(60);
    const start = await frames();
    await page.waitForTimeout(150);
    assert.equal(await frames(), start, message);
  };
  await video.dispatchEvent('pointerdown', { pointerId: 9, buttons: 1 });
  const dragStart = await frames();
  await page.waitForTimeout(120);
  assert.ok((await frames()) > dragStart, 'A drag samples media time.');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await assertIdle('Blur clears drag sampling on a paused player.');
  await video.evaluate((node) => node.play());
  await page.evaluate(() => globalThis.reviewProbe.setHidden(true));
  await assertIdle('A hidden document stops playback sampling.');
  await page.evaluate(() => globalThis.reviewProbe.setHidden(false));
  const visibleStart = await frames();
  await page.waitForTimeout(120);
  assert.ok((await frames()) > visibleStart, 'Visible playback samples.');
  await video.evaluate((node) => node.pause());

  const previousPlayer = await video.elementHandle();
  await video.evaluate((node) => node.play());
  await close();
  assert.equal(
    await previousPlayer.evaluate(
      (node) => node.paused && !node.hasAttribute('src') && !node.isConnected,
    ),
    true,
  );
  await previousPlayer.dispose();
  await page
    .locator('#results h3')
    .filter({ hasText: 'Checklist state' })
    .waitFor();
  assert.equal(
    await entry.evaluate((node) => document.activeElement === node),
    true,
  );

  // History navigation away from Sessions closes the review and its media.
  await open('review-complete');
  await ready();
  await page.evaluate(() => {
    location.hash = '#settings';
  });
  await review.waitFor({ state: 'hidden' });
  await page.waitForFunction(
    () => globalThis.reviewProbe.activeVideos().length === 0,
  );
  assert.equal(await page.locator('#app-header').isVisible(), true);
  assert.equal(await page.locator('[data-panel="settings"]').isVisible(), true);
  await page.evaluate(() => {
    location.hash = '#sessions';
  });
  await page.locator('#sessions').waitFor({ state: 'visible' });

  await selectSession('review-empty');
  await page.waitForFunction(() =>
    document
      .querySelector('#session-summary')
      .textContent.includes('review-empty'),
  );
  await page.evaluate(() => globalThis.reviewProbe.deferFile('cited.jpg'));
  await selectSession('review-complete');
  await page.waitForFunction(() => globalThis.reviewProbe.fileDeferred());
  await selectSession('review-partial');
  const guardedActions = await page.evaluate(() => {
    const ids = [
      'analyze',
      'review-recording',
      'export',
      'delete',
      'copy-diagnostics',
    ];
    const disabled = ids.every((id) => document.getElementById(id).disabled);
    const confirm = window.confirm;
    let confirmations = 0;
    window.confirm = () => {
      confirmations++;
      return false;
    };
    try {
      document.getElementById('delete').dispatchEvent(new MouseEvent('click'));
    } finally {
      window.confirm = confirm;
    }
    return { disabled, confirmations };
  });
  await page.evaluate(() => globalThis.reviewProbe.releaseFile());
  assert.deepEqual(guardedActions, { disabled: true, confirmations: 0 });
  await page.waitForFunction(
    () =>
      document
        .querySelector('#session-summary')
        .textContent.includes('review-partial') &&
      !document.querySelector('#review-recording').disabled,
  );
  assert.equal(await page.locator('#results article').count(), 0);
  assert.equal(await page.locator('#export').isDisabled(), true);

  await selectSession('review-complete');
  await page
    .locator('#results h3')
    .filter({ hasText: 'Checklist state' })
    .waitFor();
  await page.evaluate(() =>
    globalThis.reviewProbe.failEvents('review-processing'),
  );
  await selectSession('review-processing');
  await page.waitForFunction(
    () => !document.querySelector('#review-recording').disabled,
  );
  assert.equal(await page.locator('#results article').count(), 0);
  assert.equal(await page.locator('#analyze').isDisabled(), true);
  await entry.click();
  await review.getByText(/Saved page events could not be read/i).waitFor();
  await savedImages.click();
  await source('frame:frame-cited').click();
  await detail.locator('[data-frame-id="frame-cited"]').waitFor();
  await close();
  await page.evaluate(() => globalThis.reviewProbe.failEvents(undefined));

  await open('review-partial');
  await ready();
  const partialSource = source('transcript:audio-1-quote-1');
  await partialSource.click();
  assert.match(await review.innerText(), /recording may be incomplete/i);
  // Before Chromium discovers the truncated end, the jump is attempted, clamps
  // and returns; afterwards the target is refused. Either way it stays paused.
  await jump.click();
  await page.waitForFunction(() =>
    /returned to the previous position|outside the seekable video/i.test(
      document.querySelector('#review-jump-status').textContent,
    ),
  );
  await waitForTime(0);
  assert.equal(await video.evaluate((node) => node.paused), true);
  await setTime(1.5);
  // Deterministically present the unknown-duration, open-ended range that
  // recorder WebM can advertise despite a truncated tail.
  await video.evaluate((node) => {
    const openEnded = { length: 1, start: () => 0, end: () => Infinity };
    Object.defineProperty(node, 'seekable', { get: () => openEnded });
    Object.defineProperty(node, 'duration', { get: () => Infinity });
  });
  await jump.click();
  await page.waitForFunction(() =>
    /could not reach the source time.*returned to the previous position/i.test(
      document.querySelector('#review-jump-status').textContent,
    ),
  );
  await waitForTime(1.5);
  assert.equal(await video.evaluate((node) => node.paused), true);
  assert.match(await detail.innerText(), /Retained text beyond/);
  await close();

  await open('review-partial');
  await ready();
  await partialSource.click();
  await video.evaluate((node) => node.play());
  await jump.click();
  await page.waitForFunction(() => {
    const video = document.querySelector('#review-video');
    const status = document.querySelector('#review-jump-status').textContent;
    return (
      /playback resumed from the previous position|outside the seekable video/i.test(
        status,
      ) &&
      !video.seeking &&
      !video.paused &&
      video.currentTime < 2
    );
  });
  await close();

  await open('review-partial');
  await ready();
  await partialSource.click();
  await video.evaluate(async (node) => {
    await node.play();
    node.addEventListener(
      'seeking',
      () => {
        document.getElementById('review-follow').click();
      },
      { once: true },
    );
  });
  await jump.click();
  await page.waitForFunction(() => {
    const status = document.querySelector('#review-jump-status').textContent;
    const following =
      document.querySelector('#review-mode').textContent === 'Following video';
    return following || /outside the seekable video/i.test(status);
  });
  if (await follow.isVisible()) await follow.click();
  await page.waitForFunction(() => {
    const video = document.querySelector('#review-video');
    return !video.seeking && !video.paused && video.currentTime < 2;
  });
  assert.match(await mode.innerText(), /Following/i);
  assert.equal(await page.locator('#review-jump-status').textContent(), '');
  await close();

  // A stalled image read must not block a later image preview.
  const activeImages = () =>
    page.evaluate(() => globalThis.reviewProbe.activeImages());
  await selectSession('review-complete');
  await page
    .locator('#results h3')
    .filter({ hasText: 'Checklist state' })
    .waitFor();
  await page.waitForTimeout(100);
  const imagesBeforeReview = await activeImages();
  await open('review-complete');
  await ready();
  await page.evaluate(() => globalThis.reviewProbe.deferFile('cited.jpg'));
  await earlier.click();
  await page.waitForFunction(() => globalThis.reviewProbe.fileDeferred());
  await savedImages.click();
  await source('frame:frame-nearby').click();
  await detail
    .locator('[data-frame-id="frame-nearby"]')
    .waitFor({ state: 'visible' });
  const imagesWithPreview = await activeImages();
  await page.evaluate(() => globalThis.reviewProbe.releaseFile());
  await page.waitForFunction(() => !globalThis.reviewProbe.fileDeferred());
  await page.waitForTimeout(100);
  assert.equal(
    await detail.locator('[data-frame-id="frame-cited"]').count(),
    0,
  );
  assert.ok(
    await detail.locator('[data-frame-id="frame-nearby"]').isVisible(),
    'A released stale image read must not replace the current image.',
  );
  assert.equal(
    await activeImages(),
    imagesWithPreview,
    'A stale image read must not create an object URL.',
  );

  // A video error while the player is focused keeps focus in the player area.
  await video.focus();
  const scrollBeforeError = await page.evaluate(() => scrollY);
  await video.evaluate((node) => {
    const broken = URL.createObjectURL(
      new Blob(['not a video'], { type: 'text/plain' }),
    );
    node.src = broken;
    node.addEventListener('error', () => URL.revokeObjectURL(broken), {
      once: true,
    });
  });
  await page.locator('#review-video-placeholder').waitFor({ state: 'visible' });
  assert.equal(
    await page.evaluate(() => document.activeElement?.id),
    'review-video-placeholder',
  );
  assert.equal(await page.evaluate(() => scrollY), scrollBeforeError);
  await close();
  await page
    .locator('#results h3')
    .filter({ hasText: 'Checklist state' })
    .waitFor();
  await page.waitForTimeout(100);
  assert.equal(
    await activeImages(),
    imagesBeforeReview,
    'Closing the review releases its image object URLs.',
  );

  await open('review-processing');
  await review
    .getByText(/Transcription is not complete yet/)
    .first()
    .waitFor();
  assert.doesNotMatch(
    await review.innerText(),
    /No transcript is available for this session/,
  );
  await savedImages.click();
  await source('frame:frame-cited').click();
  assert.match(await review.innerText(), /Analysis is incomplete/i);
  await page
    .getByText(/Video unavailable|Video file is unavailable|No video/i)
    .first()
    .waitFor();
  await detail.locator('[data-frame-id="frame-cited"]').click();
  await viewer.locator('img').evaluate((img) => img.decode());
  await page.keyboard.press('Escape');
  await close();

  await open('review-empty');
  await page
    .getByText(/Video unavailable|Video file is unavailable|No video/i)
    .first()
    .waitFor();
  assert.equal(await sources.locator('[data-source-key]').count(), 0);
  await close();

  await page.evaluate(() => globalThis.reviewProbe.deferFile('recording.webm'));
  await open('review-complete');
  await page.waitForFunction(() => globalThis.reviewProbe.fileDeferred());
  await earlier.click();
  await jump.click();
  assert.match(
    await page.locator('#review-jump-status').innerText(),
    /loading|waiting|not ready/i,
  );
  await close();
  await open('review-processing');
  await savedImages.click();
  await page.evaluate(() => globalThis.reviewProbe.releaseFile());
  await page.waitForFunction(() => !globalThis.reviewProbe.fileDeferred());
  await source('frame:frame-cited').waitFor();
  const settledVideos = await activeVideos();
  assert.deepEqual(
    settledVideos,
    [],
    'No stale video is installed after switching sessions.',
  );
  await close();

  if (longMedia) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open('review-long');
    await ready();
    assert.equal(
      Math.floor(await video.evaluate((node) => node.duration)),
      1800,
    );
    await video.scrollIntoViewIfNeeded();
    const native = await video.boundingBox();
    assert.ok(native);
    const scrub = (fraction) =>
      page.mouse.move(
        native.x + 55 + (native.width - 110) * fraction,
        native.y + native.height - 21,
      );
    await page.mouse.move(
      native.x + native.width / 2,
      native.y + native.height - 45,
    );
    await scrub(0.1);
    await page.mouse.down();
    for (const position of [0.75, 0.25, 0.6]) await scrub(position);
    await page.mouse.up();
    await page.waitForFunction(() => {
      const node = document.querySelector('#review-video');
      return node.paused && !node.seeking && node.currentTime > 500;
    });
    await page.waitForTimeout(60);
    const afterDrag = await page.evaluate(() =>
      globalThis.reviewProbe.frames(),
    );
    await page.waitForTimeout(120);
    assert.equal(
      await page.evaluate(() => globalThis.reviewProbe.frames()),
      afterDrag,
    );
    const preKeyboard = await video.evaluate((node) => node.currentTime);
    await video.focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction((previous) => {
      const node = document.querySelector('#review-video');
      return node.paused && !node.seeking && node.currentTime > previous;
    }, preKeyboard);
    await sources
      .getByRole('button', { name: /Synthetic statement 897\./ })
      .click();
    await jump.click();
    await waitForTime(1792);
    await setTime(4.2);
    await follow.click();
    assert.match(await detail.innerText(), /Synthetic statement 3\./);
    await setTime(1798.1);
    await page.waitForFunction(() =>
      document
        .querySelector('#review-detail')
        .textContent.includes('Synthetic statement 900.'),
    );
    const last = await sources
      .getByRole('button', { name: /Synthetic statement 900\./ })
      .boundingBox();
    const list = await sources.boundingBox();
    assert.ok(last.y >= list.y && last.y < list.y + list.height);
    await close();
  }

  assert.deepEqual(blocked, []);
  assert.deepEqual(pageErrors, []);
  console.log(
    `Recording review passed in Chromium with raw, truncated and missing WebM${longMedia ? ' and a 30-minute synthetic seekable WebM' : ''}.`,
  );
} finally {
  await context?.close();
  await rm(run, { recursive: true, force: true });
}

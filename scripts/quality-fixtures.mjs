import { readFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';

// Offline synthetic surfaces only. No extension, credentials, or external resources.
const fixtureRoot = new URL('../tests/fixtures/quality/', import.meta.url);
const html = await readFile(new URL('surfaces.html', fixtureRoot), 'utf8');
const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({
    viewport: { width: 720, height: 520 },
    deviceScaleFactor: 1,
    locale: 'en-US',
    timezoneId: 'UTC',
    colorScheme: 'light',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  await context.route('**/*', (route) => route.abort());
  const page = await context.newPage();
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await mkdir(fixtureRoot, { recursive: true });
  for (let number = 1; number <= 6; number++) {
    const scene = String(number).padStart(2, '0');
    await page.evaluate((value) => {
      document.body.dataset.scene = value;
    }, scene);
    await page.screenshot({
      path: fileURLToPath(new URL(`scene-${scene}.jpg`, fixtureRoot)),
      type: 'jpeg',
      quality: 90,
      animations: 'disabled',
      caret: 'hide',
    });
  }
  console.log(
    `Generated six offline JPEG fixtures with Chromium ${browser.version()}.`,
  );
} finally {
  await browser.close();
}

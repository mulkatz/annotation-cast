import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { openSessionPanel } from '../tests/fixtures/acceptance-controls.mjs';

/** Start an ephemeral, provider-blocked browser for the owner to operate. */
export async function startWalkthrough() {
  await mkdir('.local/walkthrough', { recursive: true });
  const work = await mkdtemp(resolve('.local/walkthrough/run-'));
  const profile = resolve(work, 'profile');
  const extension = resolve(work, 'extension');
  let context;
  let closed = false;
  let providerAttempts = 0;
  let blockedExternal = 0;
  let origin;
  let alternate;
  const blocked = (hostname) => {
    if (hostname === 'openrouter.ai') providerAttempts++;
    else blockedExternal++;
  };
  const server = createServer((request, response) => {
    if (
      !request.url?.startsWith('/') ||
      ![new URL(origin).host, new URL(alternate).host].includes(
        request.headers.host,
      )
    ) {
      let hostname;
      try {
        hostname = new URL(request.url, origin).hostname;
      } catch {
        // Malformed proxy requests are denied without echoing their contents.
      }
      blocked(hostname);
      response.writeHead(403).end();
      return;
    }
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    response.end(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Synthetic walkthrough target</title>
<style>body{margin:0;background:#f5f0e8;color:#24251f;font:18px/1.6 system-ui}main{max-width:48rem;padding:2rem;margin:auto;min-height:1400px}a,button{margin:.5rem .5rem .5rem 0}button{padding:.7rem 1rem;font:inherit}nav{display:flex;flex-wrap:wrap;gap:1rem}aside{padding:1rem;background:#e2e8d7}button:focus-visible,a:focus-visible{outline:3px solid #224c88;outline-offset:3px}</style>
</head><body><main><aside>Synthetic local walkthrough. Fake microphone; all provider traffic blocked. Use only sample content. This temporary browser's sessions are deleted on exit.</aside>
<h1>${request.url === '/next' ? 'Sample details page' : 'Sample project'}</h1>
<p>Investigate whether this action makes its result clear.</p>
<button id="sample-action" onclick="document.getElementById('result').textContent='Action completed. No next step is shown.'">Continue</button>
<p id="result" aria-live="polite">No action taken yet.</p>
<nav aria-label="Synthetic navigation"><a href="/next">Next page in this origin</a><a href="${alternate}/alternate">Different origin</a><a href="${origin}/">Original target</a></nav>
<p>Sample observation: “After choosing Continue, I cannot tell what to do next.”</p>
<p>Scroll to inspect the lower section, or resize and zoom this browser.</p>
<section style="margin-top:600px"><h2>Sample lower section</h2><p>This content is intentionally far below the main action.</p></section>
</main></body></html>`);
  });
  server.on('connect', (request, socket) => {
    socket.on('error', () => undefined);
    blocked(request.url?.split(':')[0]);
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
  });
  const close = async () => {
    if (closed) return;
    closed = true;
    try {
      if (context?.browser()?.isConnected()) {
        const app = await context.newPage();
        const worker = context.serviceWorkers()[0];
        if (worker) {
          const id = new URL(worker.url()).host;
          await app.goto(`chrome-extension://${id}/app.html`);
          const reply = await app.evaluate(() =>
            chrome.runtime.sendMessage({ target: 'background', type: 'stop' }),
          );
          assert.equal(reply.ok, true, 'Could not finalize temporary capture.');
        }
      }
    } catch {
      console.error('Temporary capture could not be finalized before cleanup.');
    } finally {
      await context?.close().catch(() => undefined);
      if (server.listening) {
        server.closeAllConnections();
        await new Promise((done) => server.close(done));
      }
      await rm(work, { recursive: true, force: true });
      console.log(
        `Walkthrough removed. Blocked provider attempts: ${providerAttempts}; other external attempts: ${blockedExternal}. No provider request was forwarded.`,
      );
    }
  };
  try {
    await cp('dist', extension, { recursive: true });
    await new Promise((done, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', done);
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    origin = `http://127.0.0.1:${address.port}`;
    alternate = `http://localhost:${address.port}`;
    console.log(
      'Temporary walkthrough: synthetic microphone and verification only. No personal key is needed. All sessions in this browser will be deleted when you close it or press Ctrl-C. Stop and inspect review before exiting.',
    );
    context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium',
      headless: false,
      viewport: null,
      proxy: {
        server: origin,
        bypass: `<-loopback>,127.0.0.1:${address.port},localhost:${address.port}`,
      },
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
        [origin, alternate].includes(url.origin)
      )
        return route.continue();
      blocked(url.hostname);
      await route.abort();
    });
    await context.grantPermissions(['microphone']);
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent('serviceworker'));
    await worker.evaluate(async () => {
      const key = 'synthetic-walkthrough-key';
      const bytes = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(key),
      );
      const keyFingerprint = [...new Uint8Array(bytes)]
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('');
      await chrome.storage.local.set({
        settings: { key, diagnostics: false, shiftTapIntervalMs: 180 },
        providerVerification: {
          checkedAt: Date.now(),
          keyFingerprint,
          transcription: 'openai/whisper-large-v3',
          analysis: 'google/gemini-2.5-flash',
          version: 2,
        },
      });
    });
    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto(origin);
    await openSessionPanel(context, worker, page);
    console.log(
      `Walkthrough ready: ${origin}\nPin Annotation Cast from the browser's Extensions menu to restore hidden controls. Follow docs/product/local-walkthrough.md. No recording or analysis has been started.`,
    );
    return { context, page, worker, origin, alternate, work, close };
  } catch (error) {
    await close();
    throw error;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  let requestExit;
  const exit = new Promise((done) => (requestExit = done));
  process.once('SIGINT', requestExit);
  process.once('SIGTERM', requestExit);
  try {
    const walkthrough = await startWalkthrough();
    walkthrough.context.once('close', requestExit);
    if (!walkthrough.context.browser()?.isConnected()) requestExit();
    await exit;
    await walkthrough.close();
  } finally {
    process.removeListener('SIGINT', requestExit);
    process.removeListener('SIGTERM', requestExit);
  }
}

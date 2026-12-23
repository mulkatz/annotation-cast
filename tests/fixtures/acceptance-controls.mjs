import assert from 'node:assert/strict';
import { until } from './lifecycle-controls.mjs';

/** Invoke the real toolbar; the selected page receives the production controller. */
export async function openSessionPanel(context, worker, testedPage) {
  await worker.evaluate(async () => {
    const until = performance.now() + 10_000;
    while (
      !chrome.action.onClicked.hasListeners() ||
      !chrome.runtime.onMessage.hasListeners()
    ) {
      if (performance.now() >= until)
        throw new Error('The extension worker did not register its listeners.');
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  });
  await testedPage.bringToFront();
  const priorFrames = new Set(testedPage.frames().map((frame) => frame.url()));
  const id = new URL(worker.url()).host;
  const cdp = await context.browser().newBrowserCDPSession();
  try {
    const { targetInfos } = await cdp.send('Target.getTargets', {
      filter: [{}],
    });
    const tab = targetInfos.find(
      (target) => target.type === 'tab' && target.url === testedPage.url(),
    );
    assert.ok(tab, 'Synthetic fixture tab target is unavailable.');
    await cdp.send('Extensions.triggerAction', { id, targetId: tab.targetId });
    return await until(async () => {
      for (const frame of testedPage.frames()) {
        if (priorFrames.has(frame.url())) continue;
        if (!frame.url().startsWith(`chrome-extension://${id}/session.html?`))
          continue;
        if (await frame.locator('#workspace').isVisible()) return frame;
        if (await frame.locator('#session-expand').isVisible()) return frame;
      }
      return undefined;
    }, 'toolbar opens the floating session controller');
  } finally {
    await cdp.detach();
  }
}

/**
 * Right after the controls open or resize, Chromium can still route input by the old
 * frame area, so an instant click lands on the page behind them. Click once the pointer
 * demonstrably reaches the button.
 */
export async function clickWhenReachable(frame, selector) {
  const target = frame.locator(selector);
  await until(async () => {
    await target.hover();
    return target.evaluate((node) => node.matches(':hover'));
  }, `pointer input reaches ${selector}`);
  await target.click();
}

/** Existing workspace/capture suites still exercise its explicit fallback entry. */
export async function openAcceptanceControls(context, worker, testedPage) {
  const frame = await openSessionPanel(context, worker, testedPage);
  if (await frame.locator('#session-expand').isVisible())
    await clickWhenReachable(frame, '#session-expand');
  const opened = context.waitForEvent('page', { timeout: 15_000 });
  void opened.catch(() => undefined);
  await clickWhenReachable(frame, '#workspace');
  const app = await opened;
  await app.waitForLoadState('domcontentloaded');
  await app.locator('[data-view="record"][aria-disabled="false"]').click();
  await app.locator('[data-panel="record"]').waitFor();
  return app;
}

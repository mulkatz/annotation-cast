/** Ticks of 100 ms; must outlast offscreen stream setup plus its 10-second first-frame wait. */
export const REPAINT_TICKS = 120;

/**
 * Runs in the recorded page through chrome.scripting, so it must stay self-contained.
 * Tab capture delivers frames only when the page paints; a static page may otherwise
 * never deliver a first frame. One transparent pixel repaints, ignores pointer input,
 * and removes itself.
 */
export function repaintPixel(): void {
  // Literal on purpose: chrome.scripting serializes only this function, not module scope.
  const ticks = 120;
  const pixel = document.createElement('div');
  pixel.setAttribute('aria-hidden', 'true');
  pixel.style.cssText =
    'all:initial;position:fixed;right:0;bottom:0;width:1px;height:1px;pointer-events:none;z-index:2147483647;background:rgba(0,0,0,0.01)';
  document.documentElement.append(pixel);
  let count = 0;
  const timer = setInterval(() => {
    count++;
    pixel.style.background =
      count % 2 ? 'rgba(0,0,0,0.02)' : 'rgba(0,0,0,0.01)';
    if (count >= ticks) {
      clearInterval(timer);
      pixel.remove();
    }
  }, 100);
}

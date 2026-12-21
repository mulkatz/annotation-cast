import { afterEach, describe, expect, it, vi } from 'vitest';
import { repaintPixel, REPAINT_TICKS } from '../src/core/repaint';

interface FakeElement {
  style: { cssText: string; background: string };
  attributes: Record<string, string>;
  setAttribute(name: string, value: string): void;
  remove(): void;
}
function fakeDocument() {
  const children: FakeElement[] = [];
  return {
    children,
    document: {
      createElement: () => {
        const element: FakeElement = {
          style: { cssText: '', background: '' },
          attributes: {},
          setAttribute(name, value) {
            element.attributes[name] = value;
          },
          remove() {
            children.splice(children.indexOf(element), 1);
          },
        };
        return element;
      },
      documentElement: {
        append: (element: FakeElement) => children.push(element),
      },
    },
  };
}
describe('repaint pixel', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it('repaints one non-interactive pixel through the whole frame wait, then removes it', () => {
    vi.useFakeTimers();
    const fake = fakeDocument();
    vi.stubGlobal('document', fake.document);
    repaintPixel();
    expect(fake.children).toHaveLength(1);
    const pixel = fake.children[0]!;
    expect(pixel.style.cssText).toContain('pointer-events:none');
    expect(pixel.style.cssText).toContain('width:1px');
    const seen = new Set<string>();
    for (let tick = 0; tick < 5; tick++) {
      vi.advanceTimersByTime(100);
      seen.add(pixel.style.background);
    }
    expect(seen.size).toBe(2);
    // Offscreen waits up to 10 s for the first frame after acquiring both streams.
    vi.advanceTimersByTime(10_500);
    expect(fake.children).toHaveLength(1);
    vi.advanceTimersByTime(REPAINT_TICKS * 100);
    expect(fake.children).toHaveLength(0);
  });
});

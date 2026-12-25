import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

type RuntimeListener = (
  raw: unknown,
  sender: chrome.runtime.MessageSender,
  reply: (value: unknown) => void,
) => boolean;
describe('point marker availability', () => {
  let listener: RuntimeListener | undefined;
  let send: ReturnType<typeof vi.fn>;
  beforeEach(async () => {
    vi.resetModules();
    send = vi.fn().mockResolvedValue({ ok: true });
    const addListener = vi.fn();
    vi.stubGlobal('annotationCastInstalled', undefined);
    vi.stubGlobal('window', { addEventListener: addListener });
    vi.stubGlobal('document', { addEventListener: addListener, hidden: false });
    vi.stubGlobal('addEventListener', addListener);
    for (const [name, value] of Object.entries({
      innerWidth: 800,
      innerHeight: 600,
      scrollX: 0,
      scrollY: 0,
      devicePixelRatio: 1,
      visualViewport: null,
      location: { href: 'https://example.test/' },
    }))
      vi.stubGlobal(name, value);
    vi.stubGlobal('chrome', {
      runtime: {
        id: 'synthetic',
        sendMessage: send,
        onMessage: {
          addListener: (callback: RuntimeListener) => {
            listener = callback;
          },
        },
      },
    });
    await import('../src/content');
  });
  afterEach(() => vi.unstubAllGlobals());
  it('records an explicit gap instead of guessing the viewport center before pointer movement', () => {
    const message = (value: unknown) =>
      listener?.(value, { id: 'synthetic' }, () => undefined);
    message({
      target: 'content',
      type: 'initialize',
      sessionId: 'session',
      startedAt: Date.now(),
    });
    send.mockClear();
    message({ target: 'content', type: 'marker', mode: 'point' });
    // One gap event, plus the feedback that lets the controls explain the gap.
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        target: 'background',
        type: 'marker-state',
        state: 'gap',
      }),
    );
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        event: expect.objectContaining({
          type: 'gap',
          data: { reason: expect.stringContaining('move the pointer') },
        }),
      }),
    );
    expect(send).not.toHaveBeenCalledWith(
      expect.objectContaining({
        event: expect.objectContaining({ type: 'point' }),
      }),
    );
  });
});

describe('markers while the controls have focus', () => {
  let listener: RuntimeListener | undefined;
  let send: ReturnType<typeof vi.fn>;
  let listeners: [string, (event: unknown) => void][];
  const controlsHost = { id: 'synthetic-controls-host' };
  const message = (value: unknown) =>
    listener?.(value, { id: 'synthetic' }, () => undefined);
  const sentEvents = (type: string) =>
    send.mock.calls.filter(
      ([value]) =>
        (value as { event?: { type?: string } }).event?.type === type,
    ).length;
  const element = () => ({
    style: { cssText: '', setProperty: vi.fn() },
    attachShadow: () => ({ append: vi.fn() }),
    append: vi.fn(),
    remove: vi.fn(),
    focus: vi.fn(),
    addEventListener: vi.fn(),
    matches: () => false,
  });
  beforeEach(async () => {
    vi.resetModules();
    listeners = [];
    send = vi.fn().mockResolvedValue({ ok: true });
    const addListener = vi.fn(
      (type: string, callback: (event: unknown) => void) => {
        listeners.push([type, callback]);
      },
    );
    vi.doMock('../src/session-host', () => ({
      installSessionHost: () => ({
        contains: () => false,
        isControl: (value: unknown) => value === controlsHost,
      }),
    }));
    vi.stubGlobal('annotationCastInstalled', undefined);
    vi.stubGlobal('window', { addEventListener: addListener });
    vi.stubGlobal('document', {
      addEventListener: addListener,
      hidden: false,
      activeElement: controlsHost,
      documentElement: { getAttribute: () => null, append: vi.fn() },
      elementFromPoint: () => null,
      createElement: element,
    });
    for (const [name, value] of Object.entries({
      addEventListener: addListener,
      removeEventListener: vi.fn(),
      getSelection: () => null,
      getComputedStyle: () => ({ colorScheme: 'light' }),
      matchMedia: () => ({ matches: false }),
      innerWidth: 800,
      innerHeight: 600,
      scrollX: 0,
      scrollY: 0,
      devicePixelRatio: 1,
      visualViewport: null,
      location: { href: 'https://example.test/' },
    }))
      vi.stubGlobal(name, value);
    vi.stubGlobal('chrome', {
      runtime: {
        id: 'synthetic',
        sendMessage: send,
        onMessage: {
          addListener: (callback: RuntimeListener) => {
            listener = callback;
          },
        },
      },
    });
    await import('../src/content');
    message({
      target: 'content',
      type: 'initialize',
      sessionId: 'session',
      startedAt: Date.now(),
    });
  });
  afterEach(() => {
    vi.doUnmock('../src/session-host');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const movePointer = () => {
    for (const [type, callback] of listeners)
      if (type === 'pointermove')
        callback({
          isTrusted: true,
          clientX: 40,
          clientY: 30,
          composedPath: () => [],
        });
  };

  it('places a shortcut point but ignores an unsourced one', () => {
    movePointer();
    send.mockClear();
    message({ target: 'content', type: 'marker', mode: 'point' });
    expect(sentEvents('point') + sentEvents('gap')).toBe(0);
    message({
      target: 'content',
      type: 'marker',
      mode: 'point',
      source: 'command',
    });
    expect(sentEvents('point')).toBe(1);
  });

  it('starts shortcut rectangles but ignores unsourced ones', () => {
    send.mockClear();
    message({ target: 'content', type: 'marker', mode: 'rectangle' });
    expect(send).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'marker-state' }),
    );
    message({
      target: 'content',
      type: 'marker',
      mode: 'rectangle',
      source: 'command',
    });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'marker-state', state: 'drawing' }),
    );
  });

  it('keeps a page pointer position that is newer than a controls pointer report', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    movePointer();
    message({
      target: 'content',
      type: 'pointer-left-page',
      at: performance.timeOrigin + 500,
    });
    send.mockClear();
    message({
      target: 'content',
      type: 'marker',
      mode: 'point',
      source: 'command',
    });
    expect(sentEvents('point')).toBe(1);
    now.mockReturnValue(3000);
    message({
      target: 'content',
      type: 'pointer-left-page',
      at: performance.timeOrigin + 2000,
    });
    send.mockClear();
    message({
      target: 'content',
      type: 'marker',
      mode: 'point',
      source: 'command',
    });
    expect(sentEvents('point')).toBe(0);
    expect(sentEvents('gap')).toBe(1);
  });
});

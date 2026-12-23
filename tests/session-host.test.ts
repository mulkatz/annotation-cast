import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installSessionHost } from '../src/session-host';

type Position = { x: number; y: number } | null;
type Listener = (
  raw: unknown,
  sender: { id: string },
  reply: (value: { ok: boolean; position: Position }) => void,
) => boolean;

describe('floating controls placement', () => {
  let listener: Listener;
  let styles: Map<string, string>[];
  const element = () => {
    const style = new Map<string, string>();
    styles.push(style);
    return {
      dataset: {},
      style: {
        cssText: '',
        setProperty: (name: string, value: string) => style.set(name, value),
      },
      attachShadow: () => ({ append: vi.fn() }),
      addEventListener: vi.fn(),
      remove: vi.fn(),
    };
  };
  beforeEach(() => {
    styles = [];
    vi.stubGlobal('visualViewport', null);
    vi.stubGlobal('innerWidth', 1440);
    vi.stubGlobal('innerHeight', 800);
    vi.stubGlobal('addEventListener', vi.fn());
    vi.stubGlobal('document', {
      activeElement: null,
      createElement: element,
      documentElement: { append: vi.fn() },
    });
    vi.stubGlobal('chrome', {
      runtime: {
        id: 'synthetic',
        getURL: (path: string) => path,
        onMessage: {
          addListener: (value: Listener) => {
            listener = value;
          },
        },
      },
    });
    installSessionHost();
  });
  afterEach(() => vi.unstubAllGlobals());

  const send = (message: object): Position => {
    let position: Position = null;
    listener(
      { target: 'content', ...message },
      { id: 'synthetic' },
      (reply) => {
        position = reply.position;
      },
    );
    return position;
  };
  const mount = () =>
    send({
      type: 'session-mount',
      token: '00000000-0000-4000-8000-000000000000',
      presentation: 'panel',
      position: null,
    });
  const present = (presentation: string, position: Position) =>
    send({ type: 'session-present', presentation, position });
  const box = () => {
    const host = styles[0];
    const value = (name: string) => Number.parseFloat(host?.get(name) ?? '');
    return {
      left: value('left'),
      top: value('top'),
      width: value('width'),
      height: value('height'),
    };
  };

  it('opens the panel at the top right and docks at the bottom center', () => {
    const position = mount();
    expect(box().left + box().width).toBeGreaterThan(1400);
    expect(box().top).toBeLessThan(20);
    present('dock', position);
    const dock = box();
    expect(Math.abs(dock.left + dock.width / 2 - 720)).toBeLessThan(5);
    expect(dock.top).toBeGreaterThan(600);
    expect(dock.top + dock.height).toBeLessThan(800);
  });

  it('keeps the dock buttons in place when the status line appears', () => {
    present('dock', mount());
    const before = box();
    send({ type: 'session-fit', attention: true });
    expect(box().top).toBe(before.top);
    expect(box().height).toBeGreaterThan(before.height);
    expect(box().top + box().height).toBeLessThan(800);
  });

  it('keeps a position the user chose across presentations', () => {
    mount();
    const moved = send({ type: 'session-move', dx: -500, dy: 40 });
    const chosen = box();
    expect(moved).toEqual({ x: chosen.left, y: chosen.top });
    present('dock', moved);
    expect(box()).toMatchObject({ left: chosen.left, top: chosen.top });
  });
});

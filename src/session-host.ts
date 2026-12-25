import { SessionMountMessageSchema } from './core/session-controls';

// Cutline token values (public/cutline.css). The stylesheet never loads in the host page.
const INK = '#191f2b';
const LINE = '#292f3c';
const SURFACE = '#fffdf3';
const PANEL = { width: 380, height: 640, shadow: 6, contour: LINE };
const DOCK = { width: 336, height: 88, shadow: 4, contour: INK };
/** One visible dock status line while page context or capture needs attention. */
const DOCK_STATUS_HEIGHT = 34;

/** The page receives a container, never the session form or its extension API. */
export function installSessionHost(): {
  contains: (event: Event) => boolean;
  isControl: (element: Element) => boolean;
} {
  let host: HTMLDivElement | undefined;
  let frame: HTMLIFrameElement | undefined;
  let token = '';
  let presentation: 'panel' | 'dock' | 'hidden' = 'hidden';
  /** Set only once the user moves the controls; null follows the default placement. */
  let position: { x: number; y: number } | null = null;
  let placed = { x: 0, y: 0 };
  let previousFocus: Element | null = null;
  let attention = false;

  const property = (name: string, value: string) =>
    host?.style.setProperty(name, value, 'important');
  function layout(): void {
    if (!host) return;
    const viewport = visualViewport;
    const width = viewport?.width ?? innerWidth;
    const height = viewport?.height ?? innerHeight;
    const left = viewport?.offsetLeft ?? 0;
    const top = viewport?.offsetTop ?? 0;
    const dock = presentation === 'dock';
    const size = dock ? DOCK : PANEL;
    // The hard shadow extends right and down; clamping keeps it on screen.
    const inset = Math.min(12, width / 12, height / 12);
    const panelWidth = Math.max(
      1,
      Math.min(size.width, width - 2 * inset - size.shadow),
    );
    const panelHeight = Math.max(
      1,
      Math.min(
        size.height + (dock && attention ? DOCK_STATUS_HEIGHT : 0),
        height - 2 * inset - size.shadow,
      ),
    );
    const right = left + width - panelWidth - inset - size.shadow;
    const bottom = top + height - panelHeight - inset - size.shadow;
    // Page headers hold the controls people test most, so the dock starts at the
    // bottom center, above room for its status line: its buttons never jump.
    const initial =
      position ??
      (dock
        ? {
            x: left + (width - panelWidth) / 2,
            y:
              top +
              height -
              size.height -
              DOCK_STATUS_HEIGHT -
              inset -
              size.shadow,
          }
        : { x: right, y: top + inset });
    placed = {
      x: Math.max(left + inset, Math.min(initial.x, right)),
      y: Math.max(top + inset, Math.min(initial.y, bottom)),
    };
    property('width', `${panelWidth}px`);
    property('height', `${panelHeight}px`);
    property('left', `${placed.x}px`);
    property('top', `${placed.y}px`);
    property('display', presentation === 'hidden' ? 'none' : 'block');
    frame?.style.setProperty(
      'border',
      `2px solid ${size.contour}`,
      'important',
    );
    frame?.style.setProperty(
      'box-shadow',
      `${size.shadow}px ${size.shadow}px 0 ${size.contour}`,
      'important',
    );
    // A chosen position is stored as shown, so later moves start from what is visible.
    if (position) position = placed;
  }
  function restoreFocus(): void {
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
      previousFocus.focus({ preventScroll: true });
  }
  function mount(focus: boolean): void {
    host?.remove();
    const container = document.createElement('div');
    host = container;
    container.dataset.annotationCastControls = 'true';
    container.style.cssText =
      'all:initial!important;position:fixed!important;inset:auto!important;margin:0!important;padding:0!important;border:0!important;box-sizing:border-box!important;z-index:2147483646!important;isolation:isolate!important;transform:none!important;opacity:1!important;visibility:visible!important;pointer-events:auto!important;color-scheme:light!important;';
    const shadow = container.attachShadow({ mode: 'closed' });
    const iframe = document.createElement('iframe');
    frame = iframe;
    iframe.title = 'Annotation Cast session controls';
    iframe.src = chrome.runtime.getURL(`session.html?token=${token}`);
    iframe.style.cssText = `display:block!important;box-sizing:border-box!important;width:100%!important;height:100%!important;margin:0!important;padding:0!important;border-radius:0 0 12px 0!important;color-scheme:light!important;background:${SURFACE}!important;`;
    iframe.addEventListener('load', () => {
      if (focus && presentation !== 'hidden') iframe.focus();
    });
    shadow.append(iframe);
    document.documentElement.append(container);
    // A manual popover uses the top layer without making the tested page inert.
    // It also avoids transformed page ancestors changing fixed positioning.
    if (typeof container.showPopover === 'function') {
      container.popover = 'manual';
      try {
        container.showPopover();
      } catch {
        container.removeAttribute('popover');
      }
    }
    layout();
  }
  chrome.runtime.onMessage.addListener((raw: unknown, sender, reply) => {
    const parsed = SessionMountMessageSchema.safeParse(raw);
    if (!parsed.success || sender.id !== chrome.runtime.id) return false;
    const message = parsed.data;
    switch (message.type) {
      case 'session-mount':
        if (message.focus) previousFocus = document.activeElement;
        token = message.token;
        attention = false;
        presentation = message.presentation;
        position = message.position;
        mount(message.focus);
        break;
      case 'session-present': {
        const hadFocus =
          document.activeElement === host || document.activeElement === frame;
        presentation = message.presentation;
        position = message.position;
        layout();
        if (presentation === 'hidden' && hadFocus) restoreFocus();
        // Focusing the frame again would drop the focused control inside it.
        else if (message.focus && !hadFocus) frame?.focus();
        break;
      }
      case 'session-move':
        if (host)
          position = { x: placed.x + message.dx, y: placed.y + message.dy };
        layout();
        break;
      case 'session-fit':
        attention = message.attention;
        layout();
        break;
      case 'session-remove':
        if (document.activeElement === host || document.activeElement === frame)
          restoreFocus();
        host?.remove();
        host = undefined;
        frame = undefined;
        token = '';
        break;
    }
    reply({ ok: true, position });
    return false;
  });
  addEventListener('resize', layout, { passive: true });
  visualViewport?.addEventListener('resize', layout, { passive: true });
  visualViewport?.addEventListener('scroll', layout, { passive: true });
  return {
    contains: (event) => !!host && event.composedPath().includes(host),
    isControl: (element) => element === host,
  };
}

import { SessionMountMessageSchema } from './core/session-controls';

/** The page receives a container, never the session form or its extension API. */
export function installSessionHost(): {
  contains: (event: Event) => boolean;
  isControl: (element: Element) => boolean;
} {
  let host: HTMLDivElement | undefined;
  let frame: HTMLIFrameElement | undefined;
  let token = '';
  let presentation: 'panel' | 'dock' | 'hidden' = 'hidden';
  let position: { x: number; y: number } | null = null;
  let previousFocus: Element | null = null;

  const property = (name: string, value: string) =>
    host?.style.setProperty(name, value, 'important');
  function layout(): { x: number; y: number } | null {
    if (!host) return position;
    const viewport = visualViewport;
    const width = viewport?.width ?? innerWidth;
    const height = viewport?.height ?? innerHeight;
    const left = viewport?.offsetLeft ?? 0;
    const top = viewport?.offsetTop ?? 0;
    const inset = Math.min(12, width / 12, height / 12);
    const panelWidth = Math.max(1, Math.min(320, width - 2 * inset));
    const panelHeight = Math.max(
      1,
      Math.min(presentation === 'dock' ? 76 : 520, height - 2 * inset),
    );
    const initial = position ?? {
      x: left + width - panelWidth - inset,
      y: top + inset,
    };
    position = {
      x: Math.max(
        left + inset,
        Math.min(initial.x, left + width - panelWidth - inset),
      ),
      y: Math.max(
        top + inset,
        Math.min(initial.y, top + height - panelHeight - inset),
      ),
    };
    property('width', `${panelWidth}px`);
    property('height', `${panelHeight}px`);
    property('left', `${position.x}px`);
    property('top', `${position.y}px`);
    property('display', presentation === 'hidden' ? 'none' : 'block');
    return position;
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
    iframe.style.cssText =
      'display:block;width:100%;height:100%;border:0;border-radius:14px;color-scheme:light;background:#faf9f5;box-shadow:0 8px 32px #20271d26;';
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
        else if (message.focus) frame?.focus();
        break;
      }
      case 'session-move':
        if (position)
          position = { x: position.x + message.dx, y: position.y + message.dy };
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

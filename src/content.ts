import { MessageSchema, type SessionEvent } from './core/schema';
import { sessionTime } from './capture/timeline';
import { captureSelectedText } from './capture/selection';
import { ModifierGesture } from './capture/shift-gesture';
import { installSessionHost } from './session-host';

const isolatedGlobal = globalThis as typeof globalThis & {
  annotationCastInstalled?: boolean;
};
if (!isolatedGlobal.annotationCastInstalled) {
  isolatedGlobal.annotationCastInstalled = true;
  install();
}
function install(): void {
  const controls = installSessionHost();
  let sessionId = '';
  let startedAt = 0;
  let pointer: { x: number; y: number } | undefined;
  let pointerAt = 0;
  let lastPointer = 0;
  let lastScroll = 0;
  let overlay: HTMLDivElement | undefined;
  let cancelDrawing: (() => void) | undefined;
  let swallowingRelease = false;
  /** Keeps the rest of a drawing press from reaching the page or the evidence. */
  function swallowRelease(released: boolean): void {
    const types = ['pointerup', 'mouseup', 'click'] as const;
    const ends = ['pointerdown', 'pointercancel', 'blur'] as const;
    const end = () => {
      swallowingRelease = false;
      for (const type of types) removeEventListener(type, block, true);
      for (const type of ends) removeEventListener(type, end, true);
    };
    const block = (event: Event) => {
      if (!event.isTrusted) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      // Browsers send mouseup and click in the same task as the pointerup.
      if (event.type === 'pointerup') setTimeout(end, 0);
    };
    swallowingRelease = true;
    for (const type of types) addEventListener(type, block, true);
    for (const type of ends) addEventListener(type, end, true);
    if (released) setTimeout(end, 0);
  }
  let noticeHost: HTMLDivElement | undefined;
  let noticeKind = '';
  function showCaptureNotice(
    message:
      | 'capture-stopped'
      | 'microphone-muted'
      | 'video-muted'
      | 'context-unavailable',
    severity: 'warning' | 'error',
  ): void {
    noticeHost?.remove();
    noticeKind = message;
    const host = document.createElement('div');
    noticeHost = host;
    host.dataset.annotationCastNotice = 'true';
    // Important inline declarations keep host-page rules from moving or hiding it.
    // Narrow windows use the top left: the controls (top right panel, bottom center
    // dock) are in the top layer and would cover it.
    host.style.cssText = `all:initial!important;position:fixed!important;${innerWidth < 1100 ? 'left:20px!important;top:20px' : 'right:20px!important;bottom:20px'}!important;z-index:2147483647!important;max-width:calc(100vw - 40px)!important;`;
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    // Cutline token values (public/cutline.css). Host pages cannot load the
    // extension font, so the notice uses the system font. Errors use the
    // Cutline error colour; the red marker overlay is evidence, not chrome.
    style.textContent = [
      ':host{color-scheme:light}',
      '*{box-sizing:border-box;margin:0;letter-spacing:normal;text-transform:none}',
      'section{font:400 14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#191f2b;background:#fffdf3;border:2px solid #191f2b;border-radius:0 0 12px 0;box-shadow:6px 6px 0 #191f2b;width:340px;max-width:calc(100vw - 80px);overflow:hidden;text-align:left}',
      '.band{display:block;padding:8px 16px;background:#f2cf45;border-bottom:2px solid #292f3c;font-weight:700;font-size:13px}',
      '.body{padding:14px 16px 16px}',
      'strong{display:block;font-size:15px;font-weight:700}',
      '[role=alert] strong{color:#9e2739}',
      'p{margin:6px 0 14px}',
      '.actions{display:flex;flex-wrap:wrap;gap:10px}',
      'button{font:600 13px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;min-height:36px;padding:7px 12px;border-radius:0;cursor:pointer}',
      '.open{color:#fff;background:#2548db;border:2px solid #191f2b;box-shadow:3px 3px 0 #191f2b}',
      '.open:active{transform:translate(3px,3px);box-shadow:none}',
      '.dismiss{color:#191f2b;background:#fffdf3;border:1px solid #292f3c}',
      '.dismiss:hover{background:#e9edff}',
      'button:focus-visible{outline:3px solid #b24700;outline-offset:3px}',
      '@media (prefers-reduced-motion:reduce){.open:active{transform:none}}',
      '@media (forced-colors:active){section,.band{border-color:CanvasText}button{border:1px solid ButtonText}button:focus-visible{outline-color:Highlight}}',
    ].join('');
    const section = document.createElement('section');
    section.setAttribute('role', severity === 'error' ? 'alert' : 'status');
    const band = document.createElement('span');
    band.className = 'band';
    band.textContent = 'Annotation Cast';
    const body = document.createElement('div');
    body.className = 'body';
    const title = document.createElement('strong');
    title.textContent =
      message === 'capture-stopped'
        ? 'Recording interrupted'
        : 'Recording warning';
    const copy = document.createElement('p');
    const messages = {
      'capture-stopped':
        'Recording stopped unexpectedly. Existing evidence was retained where possible. Open the session for the reason and recovery options.',
      'microphone-muted':
        'The microphone is not delivering audio. Video may continue; check your input device. This gap is recorded.',
      'video-muted':
        'The tab is not delivering video. Check the recorded tab. This gap is recorded.',
      'context-unavailable':
        'Page context is unavailable. Video and microphone continue. Use the extension toolbar to restore page access.',
    };
    copy.textContent = messages[message];
    const open = document.createElement('button');
    open.textContent = 'Open session';
    open.type = 'button';
    open.onclick = () => {
      void chrome.runtime
        .sendMessage({ target: 'background', type: 'open-controls' })
        .catch(() => undefined);
    };
    const dismiss = document.createElement('button');
    dismiss.textContent = 'Dismiss';
    dismiss.type = 'button';
    dismiss.onclick = () => host.remove();
    open.className = 'open';
    dismiss.className = 'dismiss';
    const actions = document.createElement('div');
    actions.className = 'actions';
    actions.append(open, dismiss);
    body.append(title, copy, actions);
    section.append(band, body);
    shadow.append(style, section);
    document.documentElement.append(host);
  }
  const viewport = () => ({
    width: innerWidth,
    height: innerHeight,
    scrollX,
    scrollY,
    devicePixelRatio,
    scale: visualViewport?.scale ?? 1,
  });
  // crypto.randomUUID is missing on plain http pages other than localhost.
  const eventId = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
  const createEvent = (
    type: SessionEvent['type'],
    data: SessionEvent['data'],
  ): SessionEvent | undefined => {
    if (!sessionId) return undefined;
    return {
      id: eventId(),
      sessionId,
      type,
      time: sessionTime(startedAt),
      url: location.href.slice(0, 4000),
      data,
    };
  };
  const deliver = (event: SessionEvent) => {
    void chrome.runtime
      .sendMessage({ target: 'background', type: 'event', event })
      .catch(() => undefined);
  };
  const emit = (type: SessionEvent['type'], data: SessionEvent['data']) => {
    const event = createEvent(type, data);
    if (event) deliver(event);
  };
  function label(element: Element): string {
    if (element.matches('input,textarea,select,[contenteditable]'))
      return (element.getAttribute('aria-label') ?? '').slice(0, 300);
    const explicit = element.getAttribute('aria-label');
    if (explicit) return explicit.slice(0, 300);
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let result = '';
    let seen = 0;
    for (
      let node = walker.nextNode();
      node && result.length < 300 && seen < 500;
      node = walker.nextNode()
    ) {
      seen++;
      const parent = node.parentElement;
      if (
        !parent ||
        parent.closest(
          'input,textarea,select,[contenteditable],script,style,[hidden],[aria-hidden="true"]',
        )
      )
        continue;
      if (!parent.getClientRects().length) continue;
      result += `${node.textContent ?? ''} `;
    }
    return result.replace(/\s+/g, ' ').trim().slice(0, 300);
  }
  function candidate(element: Element) {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const parent = element.parentElement?.getBoundingClientRect();
    let selector = element.tagName.toLowerCase();
    if (element.id) selector += `#${CSS.escape(element.id.slice(0, 150))}`;
    else {
      const classes = [...element.classList]
        .slice(0, 2)
        .map((name) => CSS.escape(name.slice(0, 80)));
      if (classes.length) selector += `.${classes.join('.')}`;
    }
    return {
      tag: element.tagName.toLowerCase(),
      selector,
      role: (element.getAttribute('role') ?? '').slice(0, 100),
      label: label(element),
      box: { x: box.x, y: box.y, width: box.width, height: box.height },
      // Identifying attributes only; never values a user typed.
      attributes: Object.fromEntries(
        [
          'id',
          'name',
          'type',
          'placeholder',
          'aria-label',
          'aria-labelledby',
          'aria-describedby',
          'data-testid',
        ].flatMap((name) => {
          const value = element.getAttribute(name);
          return value ? [[name, value.slice(0, 200)]] : [];
        }),
      ),
      hasLabel:
        'labels' in element && element.labels instanceof NodeList
          ? element.labels.length > 0
          : null,
      parentBox: parent
        ? {
            x: parent.x,
            y: parent.y,
            width: parent.width,
            height: parent.height,
          }
        : null,
      scroll: {
        width: element.scrollWidth,
        height: element.scrollHeight,
        clientWidth: element.clientWidth,
        clientHeight: element.clientHeight,
      },
      styles: {
        display: style.display,
        position: style.position,
        width: style.width,
        maxWidth: style.maxWidth,
        margin: style.margin,
        padding: style.padding,
        overflowX: style.overflowX,
        overflowY: style.overflowY,
        flexDirection: style.flexDirection,
        justifyContent: style.justifyContent,
        alignItems: style.alignItems,
        gap: style.gap,
        whiteSpace: style.whiteSpace,
        textOverflow: style.textOverflow,
        fontSize: style.fontSize,
        lineHeight: style.lineHeight,
        fontWeight: style.fontWeight,
        color: style.color,
        backgroundColor: style.backgroundColor,
      },
    };
  }
  function context(points: { x: number; y: number }[]) {
    const elements = new Set<Element>();
    for (const point of points) {
      let element = document.elementFromPoint(point.x, point.y);
      for (
        let depth = 0;
        element && depth < 3 && elements.size < 6;
        depth++, element = element.parentElement
      ) {
        if (
          controls.isControl(element) ||
          element === overlay ||
          element === noticeHost ||
          element === document.documentElement
        )
          break;
        elements.add(element);
      }
    }
    return {
      candidates: [...elements].map(candidate),
      limitations: [...elements].some((element) =>
        element.matches('iframe,frame,object,embed'),
      )
        ? [
            'Embedded content internals are unavailable; the captured frame boundary and image remain the evidence.',
          ]
        : [],
      ...captureSelectedText(getSelection(), document.activeElement),
      viewport: viewport(),
      pageTheme: {
        colorScheme: getComputedStyle(document.documentElement).colorScheme,
        dataTheme: (
          document.documentElement.getAttribute('data-theme') ?? ''
        ).slice(0, 100),
      },
      systemColorPreference: matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light',
    };
  }
  function makeOverlay(): { host: HTMLDivElement; box: HTMLDivElement } {
    cancelDrawing?.();
    overlay?.remove();
    const host = document.createElement('div');
    host.style.cssText =
      'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;';
    const shadow = host.attachShadow({ mode: 'closed' });
    const box = document.createElement('div');
    box.style.cssText =
      'position:absolute;box-sizing:border-box;border:2px solid #ff3b30;background:transparent;pointer-events:none;';
    shadow.append(box);
    document.documentElement.append(host);
    overlay = host;
    return { host, box };
  }
  // Gestures typed in the page never fire while the controls have focus; a gesture the
  // focused controls detected themselves is the exception.
  const controlsFocused = () =>
    !!document.activeElement && controls.isControl(document.activeElement);
  const pageTime = () => performance.timeOrigin + performance.now();
  const markerState = (state: 'drawing' | 'gap' | 'idle') =>
    void chrome.runtime
      .sendMessage({
        target: 'background',
        type: 'marker-state',
        state,
        at: pageTime(),
      })
      .catch(() => undefined);
  function freezePoint(fromPanel = false): SessionEvent | undefined {
    if (!fromPanel && controlsFocused()) return undefined;
    const position = pointer;
    const event = createEvent(position ? 'point' : 'gap', {});
    if (!event) return undefined;
    if (!position) {
      event.data = {
        reason:
          'Point marker unavailable: move the pointer on this page before marking.',
      };
      markerState('gap');
      return event;
    }
    cancelDrawing?.();
    overlay?.remove();
    event.data = { x: position.x, y: position.y, ...context([position]) };
    return event;
  }
  function publishPoint(event: SessionEvent): void {
    deliver(event);
    const x = event.data.x,
      y = event.data.y;
    if (
      event.type !== 'point' ||
      typeof x !== 'number' ||
      typeof y !== 'number'
    )
      return;
    const { host, box } = makeOverlay();
    box.style.left = `${x - 5}px`;
    box.style.top = `${y - 5}px`;
    box.style.width = '10px';
    box.style.height = '10px';
    box.style.borderRadius = '50%';
    setTimeout(() => host.remove(), 1000);
  }
  function pointMarker(fromPanel = false): void {
    const event = freezePoint(fromPanel);
    if (event) publishPoint(event);
  }
  function rectangleMarker(fromPanel = false): void {
    if (!fromPanel && controlsFocused()) return;
    const { host, box } = makeOverlay();
    markerState('drawing');
    if (controlsFocused()) {
      // Drawing happens on the page: move keyboard focus there so Escape cancels it.
      host.tabIndex = -1;
      host.style.setProperty('outline', 'none', 'important');
      host.focus({ preventScroll: true });
    }
    // Hidden until drawing starts, so the pre-drawing frame shows no stray border.
    box.style.display = 'none';
    // Capturing the pointer ends hover states. Request a frame of the unchanged page first,
    // but never block drawing for more than a short, bounded wait.
    const activate = () => {
      if (overlay !== host || cancelDrawing !== cancel) return;
      host.style.setProperty('pointer-events', 'auto', 'important');
      host.style.setProperty('cursor', 'crosshair', 'important');
    };
    void Promise.race([
      chrome.runtime
        .sendMessage({ target: 'background', type: 'marker-intent' })
        .catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 250)),
    ]).then(activate);
    let origin: { x: number; y: number } | undefined;
    const begin = (event: PointerEvent) => {
      origin = { x: event.clientX, y: event.clientY };
      host.setPointerCapture(event.pointerId);
      draw(origin);
    };
    // A drag can start before the overlay accepts input. Take it over instead of
    // losing the marker to the page; its mousedown would still select page text.
    const early = (event: PointerEvent) => {
      if (!event.isTrusted || event.button !== 0 || controls.contains(event))
        return;
      if (event.composedPath().includes(host)) return;
      event.stopImmediatePropagation();
      activate();
      begin(event);
    };
    const suppress = (event: MouseEvent) => {
      if (!event.isTrusted || !origin) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const release = () => {
      removeEventListener('keydown', escape, true);
      removeEventListener('pointerdown', early, true);
      removeEventListener('mousedown', suppress, true);
    };
    const draw = (point: { x: number; y: number }) => {
      if (!origin) return;
      box.style.display = 'block';
      box.style.left = `${Math.min(origin.x, point.x)}px`;
      box.style.top = `${Math.min(origin.y, point.y)}px`;
      box.style.width = `${Math.abs(origin.x - point.x)}px`;
      box.style.height = `${Math.abs(origin.y - point.y)}px`;
    };
    const cancel = () => {
      release();
      if (origin) swallowRelease(false);
      if (cancelDrawing === cancel) markerState('idle');
      host.remove();
      if (overlay === host) overlay = undefined;
      cancelDrawing = undefined;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        cancel();
      }
    };
    host.addEventListener('pointerdown', (event) => {
      if (!event.isTrusted) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.button === 0) begin(event);
    });
    host.addEventListener('pointermove', (event) => {
      if (!event.isTrusted) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      draw({ x: event.clientX, y: event.clientY });
    });
    host.addEventListener('pointerup', (event) => {
      if (!event.isTrusted) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!origin) return;
      const x = Math.min(origin.x, event.clientX),
        y = Math.min(origin.y, event.clientY);
      const width = Math.abs(origin.x - event.clientX),
        height = Math.abs(origin.y - event.clientY);
      host.style.setProperty('pointer-events', 'none', 'important');
      if (host.hasPointerCapture(event.pointerId))
        host.releasePointerCapture(event.pointerId);
      release();
      swallowRelease(true);
      cancelDrawing = undefined;
      markerState('idle');
      if (width >= 2 && height >= 2)
        emit('rectangle', {
          x,
          y,
          width,
          height,
          ...context([
            { x: x + width / 2, y: y + height / 2 },
            { x, y },
            { x: x + width, y: y + height },
          ]),
        });
      setTimeout(() => host.remove(), 2000);
    });
    host.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    });
    addEventListener('keydown', escape, true);
    addEventListener('pointerdown', early, true);
    addEventListener('mousedown', suppress, true);
    cancelDrawing = cancel;
  }
  const gesture = new ModifierGesture({
    intervalMs: 180,
    point: pointMarker,
    rectangle: rectangleMarker,
  });
  const keyboard = (event: KeyboardEvent, down: boolean) => {
    if (!event.isTrusted) return;
    if (
      controls.contains(event) ||
      (noticeHost && event.composedPath().includes(noticeHost))
    ) {
      gesture.reset();
      return;
    }
    if (!sessionId || document.hidden) {
      gesture.reset();
      return;
    }
    if (down) gesture.keydown(event);
    else gesture.keyup(event);
  };
  window.addEventListener('keydown', (event) => keyboard(event, true), {
    capture: true,
  });
  window.addEventListener('keyup', (event) => keyboard(event, false), {
    capture: true,
  });
  window.addEventListener('blur', () => gesture.reset(), { capture: true });
  window.addEventListener('focusin', () => gesture.reset(), { capture: true });
  window.addEventListener('compositionstart', () => gesture.reset(), {
    capture: true,
  });
  window.addEventListener('compositionend', () => gesture.reset(), {
    capture: true,
  });
  window.addEventListener('pagehide', () => gesture.reset(), { capture: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) gesture.reset();
  });
  window.addEventListener(
    'pointerdown',
    (event) => {
      if (event.isTrusted && (event.shiftKey || event.ctrlKey)) gesture.reset();
    },
    { capture: true, passive: true },
  );
  // Outside the window the page sees no pointer moves; forget the last position so
  // a marker reports a gap instead of landing on a stale element.
  window.addEventListener(
    'pointerout',
    (event) => {
      if (event.isTrusted && event.relatedTarget === null) pointer = undefined;
    },
    { capture: true },
  );
  window.addEventListener(
    'pointermove',
    (event) => {
      if (!event.isTrusted || controls.contains(event)) return;
      pointer = { x: event.clientX, y: event.clientY };
      pointerAt = pageTime();
      if (
        performance.now() - lastPointer >= 500 &&
        !overlay?.matches(':active')
      ) {
        lastPointer = performance.now();
        emit('pointer', { ...pointer, viewport: viewport() });
      }
    },
    { passive: true, capture: true },
  );
  window.addEventListener(
    'click',
    (event) => {
      if (!event.isTrusted || swallowingRelease) return;
      if (
        controls.contains(event) ||
        (overlay && event.composedPath().includes(overlay)) ||
        (noticeHost && event.composedPath().includes(noticeHost))
      )
        return;
      emit('click', {
        x: event.clientX,
        y: event.clientY,
        button: event.button,
        viewport: viewport(),
      });
    },
    { passive: true, capture: true },
  );
  addEventListener(
    'scroll',
    () => {
      if (performance.now() - lastScroll >= 500) {
        lastScroll = performance.now();
        emit('scroll', viewport());
      }
    },
    { passive: true, capture: true },
  );
  addEventListener(
    'resize',
    () => emit('context', { reason: 'viewport changed', viewport: viewport() }),
    { passive: true },
  );
  addEventListener('popstate', () =>
    emit('navigation', {
      navigation: 'history traversal',
      viewport: viewport(),
    }),
  );
  addEventListener('hashchange', () =>
    emit('navigation', {
      navigation: 'fragment changed',
      viewport: viewport(),
    }),
  );
  chrome.runtime.onMessage.addListener((raw: unknown, sender, reply) => {
    const parsed = MessageSchema.safeParse(raw);
    if (
      !parsed.success ||
      parsed.data.target !== 'content' ||
      sender.id !== chrome.runtime.id
    )
      return false;
    const message = parsed.data;
    switch (message.type) {
      case 'clear-media-notice':
        if (noticeKind === 'microphone-muted' || noticeKind === 'video-muted')
          noticeHost?.remove();
        break;
      case 'capture-notice':
        showCaptureNotice(message.message, message.severity);
        break;
      case 'initialize':
        noticeHost?.remove();
        gesture.configure(message.shiftTapIntervalMs);
        cancelDrawing?.();
        overlay?.remove();
        pointer = undefined;
        sessionId = message.sessionId;
        startedAt = message.startedAt;
        emit('context', {
          reason: 'page context initialized',
          viewport: viewport(),
        });
        break;
      case 'marker':
        gesture.reset();
        if (sessionId) {
          // Controls gestures and browser shortcuts are trusted input outside the page.
          const fromPanel = message.source !== undefined;
          if (message.mode === 'point') pointMarker(fromPanel);
          else rectangleMarker(fromPanel);
        }
        break;
      case 'pointer-left-page':
        // The cross-process controls frame hides pointer moves from the page; a
        // later page move means the pointer has already come back.
        if (message.at >= pointerAt) pointer = undefined;
        break;
      case 'cleanup':
        gesture.reset();
        sessionId = '';
        cancelDrawing?.();
        overlay?.remove();
        break;
    }
    reply({ ok: true });
    return false;
  });
}

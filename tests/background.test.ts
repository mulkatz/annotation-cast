import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { keyFingerprint } from '../src/capture/timeline';
import { providerVerification } from '../src/core/provider-readiness';
import type { Session } from '../src/core/schema';
import { z } from 'zod';

const store = vi.hoisted(() => ({
  getSession: vi.fn(),
  saveSession: vi.fn(),
  addEvent: vi.fn(),
  listSessions: vi.fn(),
}));
vi.mock('../src/core/store', () => store);
const provider = vi.hoisted(() => ({ checkProvider: vi.fn() }));
vi.mock('../src/providers/openrouter', () => provider);
type RuntimeListener = (
  raw: unknown,
  sender: chrome.runtime.MessageSender,
  reply: (value: unknown) => void,
) => boolean;
const start = {
  target: 'background',
  type: 'start',
  requestId: '00000000-0000-4000-8000-000000000001',
  diagnostics: false,
  notes: { project: '', objective: '', environment: '', reference: '' },
};

describe('background recording ownership', () => {
  let listener: RuntimeListener | undefined;
  let state: Record<string, unknown>;
  let streamId: ReturnType<typeof vi.fn>;
  let runtimeSend: ReturnType<typeof vi.fn>;
  let localGet: ReturnType<typeof vi.fn>;
  let getTab: ReturnType<typeof vi.fn>;
  let releaseStream: (() => void) | undefined;
  let saved: Map<string, Session>;
  let attach: ReturnType<typeof vi.fn>;
  let localSet: ReturnType<typeof vi.fn>;
  let actionClick: ((tab: chrome.tabs.Tab) => void) | undefined;
  let updated:
    | ((
        tabId: number,
        change: chrome.tabs.OnUpdatedInfo,
        tab: chrome.tabs.Tab,
      ) => void)
    | undefined;
  const panelToken = '00000000-0000-4000-8000-000000000007';
  const panelSender: chrome.runtime.MessageSender = {
    id: 'synthetic',
    url: `chrome-extension://synthetic/session.html?token=${panelToken}`,
    tab: {
      id: 7,
      index: 0,
      pinned: false,
      highlighted: false,
      windowId: 1,
      active: true,
      incognito: false,
      selected: true,
      discarded: false,
      frozen: false,
      autoDiscardable: true,
      groupId: -1,
      lastAccessed: 0,
    },
    frameId: 3,
    documentId: 'session-document',
    documentLifecycle: 'active',
  };
  const scoped = (command: unknown, sender = panelSender, token = panelToken) =>
    new Promise<unknown>((resolve) => {
      if (!listener) throw new Error('Missing listener');
      listener(
        { target: 'background', type: 'session-command', token, command },
        sender,
        resolve,
      );
    });
  const mount = () => {
    state.sessionPanel = {
      token: panelToken,
      tabId: 7,
      topDocumentId: 'top-document',
      frameId: 3,
      documentId: 'session-document',
      notes: start.notes,
      diagnostics: false,
      presentation: 'panel',
      position: null,
      error: '',
    };
  };
  const panelState = () => {
    const parsed = z
      .object({
        token: z.string(),
        sessionId: z.string().optional(),
        error: z.string().optional(),
      })
      .parse(state.sessionPanel);
    return parsed;
  };
  const request = (message: unknown) =>
    new Promise<unknown>((resolve) => {
      if (!listener) throw new Error('Background listener was not registered.');
      listener(
        message,
        { id: 'synthetic', url: 'chrome-extension://synthetic/app.html' },
        resolve,
      );
    });
  beforeEach(async () => {
    vi.resetModules();
    saved = new Map();
    listener = undefined;
    updated = undefined;
    actionClick = undefined;
    releaseStream = undefined;
    const key = 'synthetic-key';
    state = {
      selectedTabId: 7,
      readiness: {
        checkedAt: Date.now(),
        tabId: 7,
        keyFingerprint: await keyFingerprint(key),
      },
    };
    store.saveSession.mockImplementation(async (session: Session) => {
      saved.set(session.id, structuredClone(session));
    });
    store.getSession.mockImplementation(async (id: string) =>
      structuredClone(saved.get(id)),
    );
    store.addEvent.mockResolvedValue(undefined);
    store.listSessions.mockResolvedValue([]);
    const hook = () => ({ addListener: vi.fn() });
    streamId = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          releaseStream = () => resolve('synthetic-stream');
        }),
    );
    runtimeSend = vi.fn().mockResolvedValue({ ok: true });
    localGet = vi.fn().mockResolvedValue({
      settings: { key, diagnostics: false },
      providerVerification: providerVerification(await keyFingerprint(key)),
    });
    getTab = vi
      .fn()
      .mockResolvedValue({ id: 7, url: 'https://example.test/', active: true });
    attach = vi.fn().mockResolvedValue(undefined);
    localSet = vi.fn().mockResolvedValue(undefined);
    provider.checkProvider.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', {
      locks: {
        request: (_name: string, _options: unknown, task: () => unknown) =>
          task(),
      },
    });
    vi.stubGlobal('chrome', {
      debugger: {
        attach,
        detach: vi.fn().mockResolvedValue(undefined),
        sendCommand: vi.fn().mockResolvedValue(undefined),
        onDetach: hook(),
        onEvent: hook(),
      },
      runtime: {
        id: 'synthetic',
        getURL: (path: string) => `chrome-extension://synthetic/${path}`,
        ContextType: { OFFSCREEN_DOCUMENT: 'OFFSCREEN_DOCUMENT' },
        getContexts: vi.fn().mockResolvedValue([]),
        sendMessage: runtimeSend,
        onMessage: {
          addListener: (callback: RuntimeListener) => {
            listener = callback;
          },
        },
        onStartup: hook(),
      },
      storage: {
        local: {
          get: localGet,
          set: localSet,
          remove: vi.fn().mockResolvedValue(undefined),
        },
        session: {
          get: vi.fn(async (names: string | string[]) =>
            Object.fromEntries(
              (typeof names === 'string' ? [names] : names).map((name) => [
                name,
                state[name],
              ]),
            ),
          ),
          set: vi.fn(async (values: Record<string, unknown>) => {
            Object.assign(state, values);
          }),
          remove: vi.fn(async (names: string | string[]) => {
            for (const name of typeof names === 'string' ? [names] : names)
              delete state[name];
          }),
        },
      },
      permissions: {
        onAdded: hook(),
        contains: vi.fn().mockResolvedValue(false),
      },
      tabs: {
        get: getTab,
        sendMessage: vi.fn().mockResolvedValue({ ok: true }),
        create: vi.fn().mockResolvedValue({ id: 100 }),
        onUpdated: {
          addListener: (callback: typeof updated) => {
            updated = callback;
          },
        },
        onRemoved: hook(),
      },
      scripting: {
        executeScript: vi
          .fn()
          .mockResolvedValue([
            { frameId: 0, documentId: 'top-document', result: 'complete' },
          ]),
      },
      offscreen: {
        Reason: { USER_MEDIA: 'USER_MEDIA' },
        createDocument: vi.fn().mockResolvedValue(undefined),
      },
      tabCapture: { getMediaStreamId: streamId },
      action: {
        onClicked: {
          addListener: (callback: typeof actionClick) => {
            actionClick = callback;
          },
        },
        setBadgeText: vi.fn().mockResolvedValue(undefined),
        setBadgeBackgroundColor: vi.fn().mockResolvedValue(undefined),
      },
      commands: { onCommand: hook() },
      windows: { create: vi.fn().mockResolvedValue({ id: 1 }) },
    });
    await import('../src/background');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });
  it('forwards dock fit requests only from the mounted controller', async () => {
    mount();
    expect(await scoped({ kind: 'fit', attention: true })).toMatchObject({
      ok: true,
    });
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(
      7,
      { target: 'content', type: 'session-fit', attention: true },
      { documentId: 'top-document' },
    );
    vi.mocked(chrome.tabs.sendMessage).mockClear();
    expect(
      await scoped(
        { kind: 'fit', attention: false },
        panelSender,
        '00000000-0000-4000-8000-000000000008',
      ),
    ).toMatchObject({ ok: false });
    expect(chrome.tabs.sendMessage).not.toHaveBeenCalledWith(
      7,
      expect.objectContaining({ type: 'session-fit' }),
      expect.anything(),
    );
  });
  it('allows one of two concurrent start requests without the loser finalizing the winner', async () => {
    const first = request(start);
    const second = request(start);
    await vi.waitFor(() => expect(streamId).toHaveBeenCalledTimes(1));
    if (!releaseStream)
      throw new Error('The first start did not reach capture setup.');
    releaseStream();
    expect(await first).toEqual({ ok: true });
    expect(await second).toMatchObject({ ok: false });
    expect(saved.size).toBe(1);
    expect(runtimeSend).not.toHaveBeenCalledWith({
      target: 'offscreen',
      type: 'finish',
    });
    expect(state.activeSession).toBeDefined();
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(7, {
      target: 'content',
      type: 'initialize',
      sessionId: expect.any(String),
      startedAt: expect.any(Number),
      shiftTapIntervalMs: 180,
    });
  });
  it('retains warning badge when page injection fails and restores REC when access returns', async () => {
    let failed = false;
    vi.mocked(chrome.scripting.executeScript).mockImplementation(
      async (options) => {
        // Fail the first content script injection; the repaint nudge is separate.
        if (
          !failed &&
          'files' in options &&
          options.files?.includes('content.js')
        ) {
          failed = true;
          throw new Error('Synthetic page access failure');
        }
        return [];
      },
    );
    const pending = request(start);
    await vi.waitFor(() => expect(streamId).toHaveBeenCalledTimes(1));
    if (!releaseStream) throw new Error('Capture did not start.');
    releaseStream();
    expect(await pending).toEqual({ ok: true });
    expect(state.contextStatus).toBe('unavailable');
    expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({
      text: '!',
      tabId: 7,
    });
    expect(
      await request({ target: 'background', type: 'grant-context' }),
    ).toEqual({ ok: true });
    expect(state.contextStatus).toBe('available');
    expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({
      text: 'REC',
      tabId: 7,
    });
  });
  it('blocks expired provider verification without opening a stream or repeating a paid probe', async () => {
    localGet.mockResolvedValue({
      settings: { key: 'synthetic-key', diagnostics: false },
      providerVerification: {
        ...providerVerification(await keyFingerprint('synthetic-key')),
        checkedAt: Date.now() - 86400000,
      },
    });
    expect(await request(start)).toMatchObject({
      ok: false,
      error: expect.stringContaining('Verify the AI connection'),
    });
    expect(streamId).not.toHaveBeenCalled();
    expect(runtimeSend).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
  it('does not announce recording when capture ends before its startup reply', async () => {
    runtimeSend.mockImplementation(
      async (message: { type: string; sessionId?: string }) => {
        if (message.type === 'record')
          await request({
            target: 'background',
            type: 'recording-ended',
            sessionId: message.sessionId,
          });
        return { ok: true };
      },
    );
    const pending = request(start);
    await vi.waitFor(() => expect(streamId).toHaveBeenCalledTimes(1));
    if (!releaseStream) throw new Error('Capture setup was not reached.');
    releaseStream();
    expect(await pending).toMatchObject({
      ok: false,
      error: expect.stringContaining('ended during setup'),
    });
    expect(state.activeSession).toBeUndefined();
    expect(state.captureStatus).toEqual({
      microphone: 'stopped',
      recording: 'stopped',
    });
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(7, {
      target: 'content',
      type: 'capture-notice',
      message: 'capture-stopped',
      severity: 'error',
    });
    expect(chrome.action.setBadgeText).not.toHaveBeenCalledWith({
      text: 'REC',
      tabId: 7,
    });
    expect([...saved.values()][0]?.status).toBe('interrupted');
  });
  it('cancels a pending start before a tab stream ID resolves without starting capture', async () => {
    const pending = request(start);
    await vi.waitFor(() => expect(streamId).toHaveBeenCalledTimes(1));
    expect(
      await request({
        target: 'background',
        type: 'cancel-start',
        requestId: start.requestId,
      }),
    ).toEqual({ ok: true });
    if (!releaseStream) throw new Error('Capture setup was not reached.');
    releaseStream();
    expect(await pending).toMatchObject({
      ok: false,
      error: expect.stringContaining('canceled'),
    });
    expect(state.activeSession).toBeUndefined();
    expect(runtimeSend).not.toHaveBeenCalled();
  });
  it('cancels offscreen acquisition and cannot later announce a surviving recording', async () => {
    let releaseRecord: (() => void) | undefined;
    runtimeSend.mockImplementation((message: { type: string }) =>
      message.type === 'record'
        ? new Promise((resolve) => {
            releaseRecord = () => resolve({ ok: true });
          })
        : Promise.resolve({ ok: true }),
    );
    const pending = request(start);
    await vi.waitFor(() => expect(streamId).toHaveBeenCalledTimes(1));
    if (!releaseStream) throw new Error('Capture setup was not reached.');
    releaseStream();
    await vi.waitFor(() => expect(releaseRecord).toBeDefined());
    expect(
      await request({
        target: 'background',
        type: 'cancel-start',
        requestId: start.requestId,
      }),
    ).toEqual({ ok: true });
    if (!releaseRecord) throw new Error('Offscreen start was not pending.');
    releaseRecord();
    expect(await pending).toMatchObject({
      ok: false,
      error: expect.stringContaining('canceled'),
    });
    expect(state.activeSession).toBeUndefined();
    expect(state.captureStatus).toEqual({
      microphone: 'stopped',
      recording: 'stopped',
    });
    expect(chrome.action.setBadgeText).not.toHaveBeenCalledWith({
      text: 'REC',
      tabId: 7,
    });
  });
  it('forwards keyboard-shortcut markers as trusted browser commands', async () => {
    state.activeSession = { id: 'existing', tabId: 7, shiftTapIntervalMs: 180 };
    state.captureStatus = { microphone: 'recording', recording: 'recording' };
    const onCommand = vi.mocked(chrome.commands.onCommand.addListener).mock
      .calls[0]?.[0];
    if (!onCommand) throw new Error('No command listener was registered.');
    onCommand('point-marker', undefined as unknown as chrome.tabs.Tab);
    await vi.waitFor(() =>
      expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(7, {
        target: 'content',
        type: 'marker',
        mode: 'point',
        source: 'command',
      }),
    );
  });
  it('accepts marker feedback only from the recorded tab and keeps the newest state', async () => {
    state.activeSession = { id: 'existing', tabId: 7, shiftTapIntervalMs: 180 };
    state.captureStatus = { microphone: 'recording', recording: 'recording' };
    const fromTab = (tabId: number, message: unknown) =>
      new Promise<unknown>((resolve) => {
        if (!listener) throw new Error('Missing listener');
        listener(
          message,
          {
            id: 'synthetic',
            url: 'https://example.test/',
            tab: { ...panelSender.tab, id: tabId } as chrome.tabs.Tab,
            frameId: 0,
          },
          resolve,
        );
      });
    const markerState = (state: string, at: number) => ({
      target: 'background',
      type: 'marker-state',
      state,
      at,
    });
    expect(await fromTab(8, markerState('drawing', 10))).toMatchObject({
      ok: false,
    });
    expect(state.markerState).toBeUndefined();
    expect(await fromTab(7, markerState('drawing', 20))).toMatchObject({
      ok: true,
    });
    // A late, older message must not clear the newer drawing state.
    expect(await fromTab(7, markerState('idle', 15))).toMatchObject({
      ok: true,
    });
    expect(state.markerState).toMatchObject({ state: 'drawing', at: 20 });
  });
  it('clears a media notice after recovery even while nobody has spoken', async () => {
    state.activeSession = { id: 'existing', tabId: 7 };
    const status = (microphone: string) =>
      new Promise((resolve) =>
        listener!(
          {
            target: 'background',
            type: 'capture-status',
            sessionId: 'existing',
            microphone,
            recording: 'recording',
          },
          {
            id: 'synthetic',
            url: 'chrome-extension://synthetic/offscreen.html',
          },
          resolve,
        ),
      );
    const cleared = [
      7,
      { target: 'content', type: 'clear-media-notice' },
    ] as const;
    await status('muted');
    expect(chrome.tabs.sendMessage).not.toHaveBeenCalledWith(...cleared);
    expect(await status('silent')).toMatchObject({ ok: true });
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(...cleared);
    expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({
      text: '!',
      tabId: 7,
    });
  });
  it('leaves an existing recording untouched when another page attempts to start', async () => {
    state.activeSession = { id: 'existing', tabId: 7 };
    state.captureStatus = { microphone: 'recording', recording: 'recording' };
    expect(await request(start)).toMatchObject({ ok: false });
    expect(state.activeSession).toEqual({ id: 'existing', tabId: 7 });
    expect(state.captureStatus).toEqual({
      microphone: 'recording',
      recording: 'recording',
    });
    expect(runtimeSend).not.toHaveBeenCalled();
    expect(streamId).not.toHaveBeenCalled();
  });
  it('rejects page-originated control synchronization', async () => {
    const reply = vi.fn();
    if (!listener) throw new Error('Missing listener');
    listener(
      { target: 'background', type: 'sync-controls', tabId: 7 },
      { id: 'synthetic', url: 'https://example.test/' },
      reply,
    );
    expect(reply).toHaveBeenCalledWith({
      ok: false,
      error: 'This operation requires the extension page.',
    });
    expect(chrome.scripting.executeScript).not.toHaveBeenCalled();
  });
  it('synchronizes controls without starting capture', async () => {
    expect(
      await request({ target: 'background', type: 'sync-controls', tabId: 7 }),
    ).toEqual({ ok: true });
    expect(streamId).not.toHaveBeenCalled();
  });
  it('makes the recorded page repaint before capture so a static page yields a first frame', async () => {
    const pending = request(start);
    await vi.waitFor(() => expect(streamId).toHaveBeenCalledTimes(1));
    if (!releaseStream) throw new Error('Capture setup was not reached.');
    releaseStream();
    expect(await pending).toEqual({ ok: true });
    const repaint = vi
      .mocked(chrome.scripting.executeScript)
      .mock.calls.findIndex(
        ([options]) =>
          options.target.tabId === 7 && 'func' in options && !!options.func,
      );
    expect(repaint).toBeGreaterThanOrEqual(0);
    const repaintOrder = vi.mocked(chrome.scripting.executeScript).mock
      .invocationCallOrder[repaint]!;
    const recordIndex = runtimeSend.mock.calls.findIndex(
      ([message]) => (message as { type?: string }).type === 'record',
    );
    expect(recordIndex).toBeGreaterThanOrEqual(0);
    expect(repaintOrder).toBeLessThan(
      runtimeSend.mock.invocationCallOrder[recordIndex]!,
    );
  });
  it('still starts when the repaint script cannot run on the page', async () => {
    vi.mocked(chrome.scripting.executeScript).mockImplementation(
      async (options) => {
        if ('func' in options && options.func)
          throw new Error('Cannot access contents of the page.');
        return [];
      },
    );
    const pending = request(start);
    await vi.waitFor(() => expect(streamId).toHaveBeenCalledTimes(1));
    if (!releaseStream) throw new Error('Capture setup was not reached.');
    releaseStream();
    expect(await pending).toEqual({ ok: true });
    // The marker content script still reached the page.
    expect(state.contextStatus).toBe('available');
  });
  it('sends the configured marker timing to the recorded page without credentials', async () => {
    localGet.mockResolvedValue({
      providerVerification: providerVerification(
        await keyFingerprint('synthetic-key'),
      ),
      settings: {
        key: 'synthetic-key',
        diagnostics: false,
        shiftTapIntervalMs: 260,
      },
    });
    const pending = request(start);
    await vi.waitFor(() => expect(streamId).toHaveBeenCalledTimes(1));
    if (!releaseStream) throw new Error('Capture setup was not reached.');
    releaseStream();
    expect(await pending).toEqual({ ok: true });
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(7, {
      target: 'content',
      type: 'initialize',
      sessionId: expect.any(String),
      startedAt: expect.any(Number),
      shiftTapIntervalMs: 260,
    });
    localGet.mockResolvedValue({
      providerVerification: providerVerification(
        await keyFingerprint('synthetic-key'),
      ),
      settings: {
        key: 'synthetic-key',
        diagnostics: false,
        shiftTapIntervalMs: 350,
      },
    });
    expect(
      await request({ target: 'background', type: 'grant-context' }),
    ).toEqual({ ok: true });
    expect(chrome.tabs.sendMessage).toHaveBeenLastCalledWith(7, {
      target: 'content',
      type: 'initialize',
      sessionId: expect.any(String),
      startedAt: expect.any(Number),
      shiftTapIntervalMs: 260,
    });
  });
  it('returns only bounded session state to its bound frame, without credentials or readiness receipts', async () => {
    mount();
    const response = await scoped({ kind: 'read' });
    expect(response).toMatchObject({
      ok: true,
      state: { tabId: 7, providerReady: true, phase: 'ready' },
    });
    expect(JSON.stringify(response)).not.toContain('synthetic-key');
    expect(JSON.stringify(response)).not.toContain('keyFingerprint');
    expect(fetch).not.toHaveBeenCalled();
  });
  it('rejects forged host controls, a different tab, stale frame documents and replaced mount generations', async () => {
    mount();
    for (const sender of [
      { ...panelSender, url: 'https://example.test/' },
      { ...panelSender, frameId: 4 },
      { ...panelSender, documentId: 'replaced-document' },
      { ...panelSender, documentLifecycle: 'cached' as const },
      { ...panelSender, tab: { ...panelSender.tab!, id: 8 } },
    ])
      expect(await scoped({ kind: 'read' }, sender)).toMatchObject({
        ok: false,
      });
    expect(
      await scoped(
        { kind: 'read' },
        panelSender,
        '00000000-0000-4000-8000-000000000008',
      ),
    ).toMatchObject({ ok: false });
    expect(streamId).not.toHaveBeenCalled();
    expect(runtimeSend).not.toHaveBeenCalled();
  });
  it('never gives a web-accessible control frame broad start, event or offscreen authority', async () => {
    mount();
    for (const raw of [
      start,
      { target: 'background', type: 'stop' },
      { target: 'background', type: 'check-tab' },
    ]) {
      const reply = vi.fn();
      listener!(raw, panelSender, reply);
      expect(reply).toHaveBeenCalledWith({
        ok: false,
        error: expect.stringContaining('scoped session commands'),
      });
    }
    expect(streamId).not.toHaveBeenCalled();
    expect(runtimeSend).not.toHaveBeenCalled();
  });
  it('performs local readiness for the mounted target and never follows a changed global selection', async () => {
    mount();
    state.selectedTabId = 99;
    const pending = scoped({
      kind: 'start',
      notes: start.notes,
      diagnostics: false,
    });
    await vi.waitFor(() => expect(streamId).toHaveBeenCalledTimes(1));
    expect(streamId).toHaveBeenCalledWith({ targetTabId: 7 });
    releaseStream!();
    expect(await pending).toMatchObject({
      ok: true,
      state: { phase: 'recording', presentation: 'dock' },
    });
    expect(runtimeSend).toHaveBeenCalledWith({
      target: 'offscreen',
      type: 'check-local',
      requestId: expect.any(String),
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(panelState().sessionId).toBe([...saved.keys()][0]);
  });
  it('cancels a pending durable local check without starting capture or invalidating provider readiness', async () => {
    mount();
    let releaseCheck: (() => void) | undefined;
    runtimeSend.mockImplementation((message: { type: string }) =>
      message.type === 'check-local'
        ? new Promise((resolve) => {
            releaseCheck = () => resolve({ ok: true });
          })
        : Promise.resolve({ ok: true }),
    );
    const pending = scoped({
      kind: 'start',
      notes: start.notes,
      diagnostics: false,
    });
    await vi.waitFor(() => expect(releaseCheck).toBeDefined());
    expect(await scoped({ kind: 'cancel' })).toMatchObject({ ok: true });
    releaseCheck!();
    expect(await pending).toMatchObject({
      ok: false,
      error: expect.stringContaining('canceled'),
    });
    expect(streamId).not.toHaveBeenCalled();
    expect(state.activeSession).toBeUndefined();
    expect(await scoped({ kind: 'read' })).toMatchObject({
      ok: true,
      state: { providerReady: true },
    });
  });
  it('revokes old controls and cancels setup immediately when the target document navigates', async () => {
    mount();
    let releaseCheck: (() => void) | undefined;
    runtimeSend.mockImplementation((message: { type: string }) =>
      message.type === 'check-local'
        ? new Promise((resolve) => {
            releaseCheck = () => resolve({ ok: true });
          })
        : Promise.resolve({ ok: true }),
    );
    const pending = scoped({
      kind: 'start',
      notes: start.notes,
      diagnostics: false,
    });
    await vi.waitFor(() => expect(releaseCheck).toBeDefined());
    updated!(7, { status: 'loading' }, panelSender.tab!);
    await vi.waitFor(() => expect(panelState().token).not.toBe(panelToken));
    expect(await scoped({ kind: 'read' })).toMatchObject({ ok: false });
    releaseCheck!();
    expect(await pending).toMatchObject({ ok: false });
    expect(streamId).not.toHaveBeenCalled();
    expect(state.activeSession).toBeUndefined();
  });
  it('rejects a stale Stop and opens the exact stopped session for explicit transfer review', async () => {
    mount();
    const pending = scoped({
      kind: 'start',
      notes: start.notes,
      diagnostics: false,
    });
    await vi.waitFor(() => expect(streamId).toHaveBeenCalledTimes(1));
    releaseStream!();
    expect(await pending).toMatchObject({ ok: true });
    const id = panelState().sessionId!;
    expect(
      await scoped({ kind: 'stop', sessionId: 'an-older-session' }),
    ).toMatchObject({ ok: false });
    expect(runtimeSend).not.toHaveBeenCalledWith({
      target: 'offscreen',
      type: 'finish',
    });
    expect(await scoped({ kind: 'stop', sessionId: id })).toMatchObject({
      ok: true,
      state: { sessionId: id, phase: 'stopped' },
    });
    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: `chrome-extension://synthetic/app.html?tab=7&session=${id}#sessions`,
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(await scoped({ kind: 'new' })).toMatchObject({
      ok: true,
      state: { phase: 'ready', error: '', presentation: 'panel' },
    });
    expect(panelState().sessionId).toBeUndefined();
  });
  const unverified = () =>
    localGet.mockResolvedValue({
      settings: { key: 'synthetic-key', diagnostics: false },
    });
  it('checks the saved key from the panel only on request and stores the receipt', async () => {
    mount();
    unverified();
    expect(await scoped({ kind: 'read' })).toMatchObject({
      state: { connection: 'unverified', phase: 'ready' },
    });
    expect(provider.checkProvider).not.toHaveBeenCalled();
    let release: (() => void) | undefined;
    provider.checkProvider.mockReturnValue(
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    const pending = scoped({ kind: 'verify' });
    await vi.waitFor(() => expect(release).toBeDefined());
    expect(await scoped({ kind: 'read' })).toMatchObject({
      state: { phase: 'verifying' },
    });
    expect(
      await scoped({ kind: 'start', notes: start.notes, diagnostics: false }),
    ).toMatchObject({ ok: false });
    release!();
    expect(await pending).toMatchObject({ ok: true });
    expect(provider.checkProvider).toHaveBeenCalledTimes(1);
    expect(localSet).toHaveBeenCalledWith({
      providerVerification: expect.objectContaining({
        keyFingerprint: await keyFingerprint('synthetic-key'),
      }),
    });
  });
  it('explains a failed panel check without storing a receipt or exposing the key', async () => {
    mount();
    unverified();
    provider.checkProvider.mockRejectedValue(
      new Error('OpenRouter request failed (HTTP 401) for synthetic-key.'),
    );
    const reply = await scoped({ kind: 'verify' });
    expect(reply).toMatchObject({
      ok: false,
      error: expect.stringContaining('HTTP 401'),
    });
    expect(JSON.stringify(reply)).not.toContain('synthetic-key');
    expect(localSet).not.toHaveBeenCalled();
  });
  it('cancels a panel check without an error or a receipt', async () => {
    mount();
    unverified();
    provider.checkProvider.mockImplementation(
      (_key: string, signal: AbortSignal) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener('abort', () => reject(new Error('stopped'))),
        ),
    );
    const pending = scoped({ kind: 'verify' });
    await vi.waitFor(() =>
      expect(provider.checkProvider).toHaveBeenCalledTimes(1),
    );
    await scoped({ kind: 'cancel' });
    expect(await pending).toMatchObject({
      ok: true,
      state: { phase: 'ready' },
    });
    expect(localSet).not.toHaveBeenCalled();
  });
  it('names a check that OpenRouter does not answer in time', async () => {
    mount();
    unverified();
    provider.checkProvider.mockImplementation(
      (_key: string, signal: AbortSignal) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener('abort', () => reject(new Error('stopped'))),
        ),
    );
    vi.useFakeTimers();
    try {
      const pending = scoped({ kind: 'verify' });
      await vi.waitFor(() =>
        expect(provider.checkProvider).toHaveBeenCalledTimes(1),
      );
      await vi.advanceTimersByTimeAsync(29_000);
      expect(await pending).toMatchObject({
        ok: false,
        error: expect.stringContaining('run it in Settings'),
      });
    } finally {
      vi.useRealTimers();
    }
  });
  it('stops a panel check when its page navigates, so another panel is not blocked', async () => {
    mount();
    unverified();
    let checkSignal: AbortSignal | undefined;
    provider.checkProvider.mockImplementation(
      (_key: string, signal: AbortSignal) => {
        checkSignal = signal;
        return new Promise((_resolve, reject) =>
          signal.addEventListener('abort', () => reject(new Error('stopped'))),
        );
      },
    );
    const pending = scoped({ kind: 'verify' });
    await vi.waitFor(() => expect(checkSignal).toBeDefined());
    updated!(7, { status: 'loading' }, panelSender.tab!);
    await vi.waitFor(() => expect(checkSignal!.aborted).toBe(true));
    await pending;
    expect(localSet).not.toHaveBeenCalled();
  });
  it('runs only one paid check for overlapping requests', async () => {
    mount();
    unverified();
    const replies = await Promise.all([
      scoped({ kind: 'verify' }),
      scoped({ kind: 'verify' }),
    ]);
    expect(replies).toContainEqual(expect.objectContaining({ ok: false }));
    expect(provider.checkProvider).toHaveBeenCalledTimes(1);
  });
  it('drops the microphone failure once access is allowed', async () => {
    mount();
    Object.assign(state.sessionPanel as object, {
      error: 'Microphone access is not allowed yet.',
      fix: 'microphone',
      startFailed: true,
    });
    expect(await scoped({ kind: 'read' })).toMatchObject({
      state: { fix: 'microphone', startFailed: true },
    });
    expect(
      await request({ target: 'background', type: 'microphone-allowed' }),
    ).toMatchObject({ ok: true });
    expect(panelState().error).toBe('');
  });
  it('offers to record without diagnostics when they cannot attach', async () => {
    mount();
    attach.mockRejectedValue(new Error('Another debugger is attached.'));
    expect(
      await scoped({ kind: 'start', notes: start.notes, diagnostics: true }),
    ).toMatchObject({
      ok: false,
      error: expect.stringContaining('without diagnostics'),
    });
    expect(streamId).not.toHaveBeenCalled();
    expect(await scoped({ kind: 'read' })).toMatchObject({
      state: { fix: 'diagnostics' },
    });
  });
  it('offers the microphone page only for a blocked microphone', async () => {
    mount();
    runtimeSend.mockResolvedValue({
      ok: false,
      error: 'Microphone access is not allowed yet.',
      fix: 'microphone',
    });
    const attempt = { kind: 'start', notes: start.notes, diagnostics: false };
    await scoped(attempt);
    expect(await scoped({ kind: 'read' })).toMatchObject({
      state: { fix: 'microphone' },
    });
    await scoped({ kind: 'microphone' });
    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: expect.stringMatching(/fix=microphone.*#settings$/),
    });
    runtimeSend.mockResolvedValue({ ok: false, error: 'Too quiet.' });
    await scoped(attempt);
    const quiet = z
      .object({
        state: z.object({ error: z.string(), fix: z.string().optional() }),
      })
      .parse(await scoped({ kind: 'read' }));
    expect(quiet.state.error).toBe('Too quiet.');
    expect(quiet.state.fix).toBeUndefined();
  });
  it('does not run local media or paid checks when provider verification has expired', async () => {
    mount();
    localGet.mockResolvedValue({
      settings: { key: 'synthetic-key', diagnostics: false },
      providerVerification: {
        ...providerVerification(await keyFingerprint('synthetic-key')),
        checkedAt: Date.now() - 86400000,
      },
    });
    expect(
      await scoped({ kind: 'start', notes: start.notes, diagnostics: false }),
    ).toMatchObject({
      ok: false,
      error: expect.stringContaining('verify your AI connection'),
    });
    expect(runtimeSend).not.toHaveBeenCalled();
    expect(streamId).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
  it('revokes a previous idle target when the action is used on a restricted page', async () => {
    mount();
    actionClick!({ ...panelSender.tab!, url: 'chrome://settings/' });
    await vi.waitFor(() =>
      expect(chrome.windows.create).toHaveBeenCalledOnce(),
    );
    expect(state.selectedTabId).toBeUndefined();
    expect(state.sessionPanel).toBeUndefined();
    expect(await scoped({ kind: 'read' })).toMatchObject({ ok: false });
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(7, {
      target: 'content',
      type: 'session-remove',
    });
    expect(chrome.windows.create).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'chrome-extension://synthetic/app.html?controlError=unsupported#record',
      }),
    );
  });
  it('revokes the old mount before an inaccessible new target falls back to trusted controls', async () => {
    mount();
    vi.mocked(chrome.scripting.executeScript).mockRejectedValueOnce(
      new Error('Synthetic restricted injection'),
    );
    getTab.mockResolvedValueOnce({
      ...panelSender.tab!,
      id: 9,
      url: 'https://example.test/restricted',
    });
    actionClick!({
      ...panelSender.tab!,
      id: 9,
      url: 'https://example.test/restricted',
    });
    await vi.waitFor(() =>
      expect(chrome.windows.create).toHaveBeenCalledOnce(),
    );
    expect(state.sessionPanel).toBeUndefined();
    expect(state.selectedTabId).toBe(9);
    expect(await scoped({ kind: 'read' })).toMatchObject({ ok: false });
    expect(chrome.windows.create).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'chrome-extension://synthetic/app.html?tab=9&controlError=unavailable#record',
      }),
    );
  });
  it('allows only one concurrent local setup without canceling the winning check', async () => {
    mount();
    let releaseCheck: (() => void) | undefined;
    runtimeSend.mockImplementation((message: { type: string }) =>
      message.type === 'check-local'
        ? new Promise((resolve) => {
            releaseCheck = () => resolve({ ok: true });
          })
        : Promise.resolve({ ok: true }),
    );
    const first = scoped({
      kind: 'start',
      notes: start.notes,
      diagnostics: false,
    });
    const second = scoped({
      kind: 'start',
      notes: start.notes,
      diagnostics: false,
    });
    await vi.waitFor(() => expect(releaseCheck).toBeDefined());
    expect(await second).toMatchObject({
      ok: false,
      error: expect.stringContaining('already active'),
    });
    expect(
      runtimeSend.mock.calls.filter(
        ([message]) => message.type === 'check-local',
      ),
    ).toHaveLength(1);
    await scoped({ kind: 'cancel' });
    releaseCheck!();
    expect(await first).toMatchObject({
      ok: false,
      error: expect.stringContaining('canceled'),
    });
    expect(streamId).not.toHaveBeenCalled();
  });
  it('keeps the complete panel available while tab acquisition is pending so setup remains cancelable', async () => {
    mount();
    const pending = scoped({
      kind: 'start',
      notes: start.notes,
      diagnostics: false,
    });
    await vi.waitFor(() => expect(streamId).toHaveBeenCalledTimes(1));
    expect(await scoped({ kind: 'read' })).toMatchObject({
      ok: true,
      state: { phase: 'starting', presentation: 'panel' },
    });
    expect(chrome.tabs.sendMessage).not.toHaveBeenCalledWith(
      7,
      expect.objectContaining({
        type: 'session-present',
        presentation: 'dock',
      }),
      expect.anything(),
    );
    expect(await scoped({ kind: 'cancel' })).toMatchObject({ ok: true });
    releaseStream!();
    expect(await pending).toMatchObject({
      ok: false,
      error: expect.stringContaining('canceled'),
    });
    expect(state.activeSession).toBeUndefined();
    expect(runtimeSend).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: 'record' }),
    );
    expect(await scoped({ kind: 'read' })).toMatchObject({
      ok: true,
      state: { phase: 'ready', presentation: 'panel' },
    });
  });
  it('binds a trusted workspace Start to the existing floating controls and lets their exact-session Stop succeed', async () => {
    mount();
    const pending = request(start);
    await vi.waitFor(() => expect(streamId).toHaveBeenCalledTimes(1));
    releaseStream!();
    expect(await pending).toEqual({ ok: true });
    const id = [...saved.keys()][0]!;
    expect(panelState().sessionId).toBe(id);
    expect(await scoped({ kind: 'read' })).toMatchObject({
      ok: true,
      state: { phase: 'recording', sessionId: id, recording: { id } },
    });
    expect(
      await scoped({ kind: 'stop', sessionId: 'stale-session' }),
    ).toMatchObject({ ok: false });
    expect(runtimeSend).not.toHaveBeenCalledWith({
      target: 'offscreen',
      type: 'finish',
    });
    expect(await scoped({ kind: 'stop', sessionId: id })).toMatchObject({
      ok: true,
      state: { phase: 'stopped', sessionId: id },
    });
    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: `chrome-extension://synthetic/app.html?tab=7&session=${id}#sessions`,
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});

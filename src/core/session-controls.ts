import { z } from 'zod';
import { NotesSchema, ShiftTapIntervalSchema } from './schema';

export const SessionPresentationSchema = z.enum(['panel', 'dock', 'hidden']);
export const SessionPositionSchema = z
  .object({
    x: z.number().finite().min(0).max(100000),
    y: z.number().finite().min(0).max(100000),
  })
  .nullable();
export const SessionCommandSchema = z.object({
  target: z.literal('background'),
  type: z.literal('session-command'),
  token: z.string().uuid(),
  command: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('read') }),
    z.object({ kind: z.literal('new') }),
    z.object({
      kind: z.literal('save'),
      notes: NotesSchema,
      diagnostics: z.boolean(),
    }),
    z.object({
      kind: z.literal('start'),
      notes: NotesSchema,
      diagnostics: z.boolean(),
    }),
    z.object({ kind: z.literal('cancel') }),
    z.object({ kind: z.literal('stop'), sessionId: z.string() }),
    z.object({
      kind: z.literal('present'),
      presentation: SessionPresentationSchema,
      position: SessionPositionSchema.optional(),
    }),
    z.object({
      kind: z.literal('move'),
      dx: z.number().finite().min(-10000).max(10000),
      dy: z.number().finite().min(-10000).max(10000),
    }),
    /** Layout only: the dock grows by one status line while it needs attention. */
    z.object({ kind: z.literal('fit'), attention: z.boolean() }),
    /** A trusted marker gesture detected while the controls have keyboard focus. */
    z.object({
      kind: z.literal('marker'),
      mode: z.enum(['point', 'rectangle']),
    }),
    /** The pointer entered the controls, so the page's last position is stale. */
    z.object({ kind: z.literal('pointer-enter'), at: z.number().finite() }),
    z.object({ kind: z.literal('settings') }),
    /** The user's explicit request for the paid connection check of the saved key. */
    z.object({ kind: z.literal('verify') }),
    z.object({ kind: z.literal('microphone') }),
    z.object({ kind: z.literal('workspace') }),
    z.object({ kind: z.literal('review') }),
  ]),
});
/** A setup failure the panel can resolve with one button. */
export const SetupFixSchema = z.enum(['microphone', 'diagnostics']);
export type SetupFix = z.infer<typeof SetupFixSchema>;
export type SessionCommand = z.infer<typeof SessionCommandSchema>;
export const SessionControlStateSchema = z.object({
  tabId: z.number().int().positive(),
  target: z.string().max(700),
  notes: NotesSchema,
  diagnostics: z.boolean(),
  providerReady: z.boolean(),
  connection: z.enum(['missing', 'unverified', 'expired', 'ready']),
  recording: z
    .object({
      id: z.string(),
      startedAt: z.number(),
      shiftTapIntervalMs: ShiftTapIntervalSchema,
    })
    .optional(),
  phase: z.enum([
    'ready',
    'verifying',
    'checking',
    'starting',
    'recording',
    'stopped',
  ]),
  error: z.string().max(1800),
  fix: SetupFixSchema.optional(),
  /** The stored error is a failed start, not another problem with the controls. */
  startFailed: z.boolean().optional(),
  sessionId: z.string().optional(),
  presentation: SessionPresentationSchema,
  position: SessionPositionSchema,
  /** Transient marker feedback shown in the dock. */
  marker: z.enum(['drawing', 'gap']).optional(),
  status: z.object({
    microphone: z.string().max(80),
    recording: z.string().max(80),
    context: z.string().max(80),
    diagnostics: z.string().max(80),
  }),
});
/** Capture status in words; silence is a state, not a failure. */
export function microphoneLabel(status: string): string {
  return status === 'silent' ? 'no voice heard yet' : status;
}
/** What the user has to do before recording; undefined once the connection is ready. */
export function connectionCopy(
  connection: z.infer<typeof SessionControlStateSchema>['connection'],
): { title: string; text: string; button: string } | undefined {
  switch (connection) {
    case 'ready':
      return undefined;
    case 'missing':
      return {
        title: 'Connect your provider before recording',
        text: 'Connect and verify your own OpenRouter key in Settings. Verification uses paid sample requests.',
        button: 'Set up connection',
      };
    case 'unverified':
      return {
        title: 'Verify your connection before recording',
        text: 'Your key is saved but needs a successful check. The check uses paid sample requests.',
        button: 'Check connection',
      };
    case 'expired':
      return {
        title: 'Check your connection again',
        text: 'Your key is saved, but its last check is older than 24 hours. The check uses paid sample requests.',
        button: 'Check connection',
      };
  }
}
export type SessionControlState = z.infer<typeof SessionControlStateSchema>;
export const SessionControlReplySchema = z.object({
  ok: z.boolean(),
  error: z.string().optional(),
  state: SessionControlStateSchema.optional(),
});
export const SessionMountMessageSchema = z.discriminatedUnion('type', [
  z.object({
    target: z.literal('content'),
    type: z.literal('session-mount'),
    focus: z.boolean().default(false),
    token: z.string().uuid(),
    presentation: SessionPresentationSchema,
    position: SessionPositionSchema,
  }),
  z.object({
    target: z.literal('content'),
    type: z.literal('session-present'),
    focus: z.boolean().default(false),
    presentation: SessionPresentationSchema,
    position: SessionPositionSchema,
  }),
  z.object({
    target: z.literal('content'),
    type: z.literal('session-move'),
    dx: z.number().finite().min(-10000).max(10000),
    dy: z.number().finite().min(-10000).max(10000),
  }),
  z.object({
    target: z.literal('content'),
    type: z.literal('session-fit'),
    attention: z.boolean(),
  }),
  z.object({ target: z.literal('content'), type: z.literal('session-remove') }),
]);
export type SessionMountMessage = z.infer<typeof SessionMountMessageSchema>;

/** Only this one mount generation may claim one extension document inside its tab. */
export const SessionMountSchema = z.object({
  token: z.string().uuid(),
  tabId: z.number().int().positive(),
  topDocumentId: z.string(),
  frameId: z.number().int().positive().optional(),
  documentId: z.string().optional(),
  notes: NotesSchema,
  diagnostics: z.boolean(),
  presentation: SessionPresentationSchema,
  position: SessionPositionSchema,
  sessionId: z.string().optional(),
  error: z.string().max(1800).default(''),
  fix: SetupFixSchema.optional(),
  startFailed: z.boolean().optional(),
});
export type SessionMount = z.infer<typeof SessionMountSchema>;

export function acceptsSessionSender(
  mount: SessionMount,
  message: SessionCommand,
  sender: chrome.runtime.MessageSender,
  extensionUrl: string,
): boolean {
  if (
    message.token !== mount.token ||
    sender.tab?.id !== mount.tabId ||
    !sender.documentId ||
    !sender.frameId ||
    sender.documentLifecycle === 'prerender' ||
    sender.documentLifecycle === 'cached' ||
    sender.url !== `${extensionUrl}session.html?token=${mount.token}`
  )
    return false;
  return (
    (!mount.documentId || mount.documentId === sender.documentId) &&
    (mount.frameId === undefined || mount.frameId === sender.frameId)
  );
}

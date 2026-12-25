import { describe, expect, test } from 'vitest';
import { MODELS, type Session, type SessionEvent } from '../src/core/schema';
import {
  TransferConsent,
  analysisBlocker,
  decisionCopy,
  transferView,
  type TransferView,
} from '../src/review/transfer-view';
import { fixtureSession } from './fixtures';

const key = 'synthetic-provider-key-123';

function recorded(overrides: Partial<Session> = {}): Session {
  return {
    ...fixtureSession('00000000-0000-4000-8000-000000000042'),
    url: `https://example.test/releases/${key}`,
    notes: {
      project: 'Orbit',
      objective: `Check the release list with ${key}`,
      environment: 'Staging',
      reference: '',
    },
    duration: 222_000,
    audio: [
      { id: 'audio-1', path: 'audio/1.webm', start: 0, end: 120_000 },
      { id: 'audio-2', path: 'audio/2.webm', start: 120_000, end: 222_000 },
    ],
    frames: [
      {
        id: 'frame-1',
        time: 1000,
        path: 'screenshots/frame-1.jpg',
        eventIds: [],
      },
      {
        id: 'frame-2',
        time: 2000,
        path: 'screenshots/frame-2.jpg',
        eventIds: [],
      },
    ],
    ...overrides,
  };
}

function overview(session: Session, events: SessionEvent[] = []): TransferView {
  const result = transferView(session, events, key);
  if (result.kind !== 'overview') throw new Error('Expected an overview.');
  return result.view;
}

describe('transfer view model', () => {
  test('is unavailable without readable events', () => {
    expect(transferView(recorded(), undefined, key)).toEqual({
      kind: 'unavailable',
      message:
        'The transfer overview is unavailable because the saved events could not be read. Refresh the session before starting analysis.',
    });
  });

  test('describes the session, payload and destination from saved data', () => {
    const view = overview(recorded());
    expect(view.sessionLabel).toBe(
      'Session 00000000-0000-4000-8000-000000000042',
    );
    expect(view.title).toBe('Orbit');
    expect(view.duration).toBe('03:42');
    expect(view.address).not.toContain(key);
    expect(view.scope).toBe('Audio, selected frames and context');
    expect(view.items.map((item) => [item.title, item.count])).toEqual([
      ['Microphone audio', '03:42'],
      ['Selected frames & transcript', '2 frames retained'],
      ['Optional diagnostics excluded', 'Off'],
    ]);
    expect(view.plan).toBe(
      'Remaining transfers: 2 audio segment(s) to transcribe and 2 evidence batch(es) to analyze. Completed steps are reused. Each remaining analysis batch sends up to 12 selected images, plus an enlarged detail crop for each marked frame (marker images at full capture resolution, with the marker drawn in red), sanitized transcript, and limited page/diagnostic context.',
    );
    expect(view.models).toEqual([
      { label: 'Transcription model', value: MODELS.transcription },
      { label: 'Analysis model', value: MODELS.analysis },
    ]);
  });

  test('lists only added context, sanitized', () => {
    const view = overview(recorded());
    expect(view.context.map((field) => field.label)).toEqual([
      'Session note',
      'Project',
      'Environment',
    ]);
    expect(JSON.stringify(view.context)).not.toContain(key);
  });

  test('reports local text check counts per kind', () => {
    const view = overview(recorded());
    expect(view.textCheck.title).toBe('Text check: 2 detected matches removed');
    expect(view.textCheck.kinds).toBe('configured key: 2');
    const clean = overview(
      recorded({
        url: 'https://example.test/',
        notes: { project: '', objective: '', environment: '', reference: '' },
      }),
    );
    expect(clean.textCheck.title).toBe(
      'Text check: 0 detected matches removed',
    );
    expect(clean.textCheck.kinds).toBe('');
    expect(clean.title).toBe('example.test');
  });

  test('shows diagnostics as included when the session captured them', () => {
    const item = overview(recorded({ diagnostics: true })).items[2];
    expect(item?.title).toBe('Optional diagnostics included');
    expect(item?.detail).toBe(
      'Console messages and errors (level, text, stack locations) and network request metadata (URL, method, status, timing, error text). No request or response bodies or headers. URLs may contain query parameters.',
    );
    expect(item?.count).toBe('On');
  });

  test('does not resend audio that was already transcribed', () => {
    const partial = overview(
      recorded({ completedSegments: ['audio-1'], status: 'failed' }),
    );
    expect(partial.items[0]?.count).toBe('1 of 2 segments');
    const retry = overview(
      recorded({
        completedSegments: ['audio-1', 'audio-2'],
        completedBatches: ['batch-0'],
        status: 'failed',
      }),
    );
    expect(retry.scope).toBe('Remaining analysis only');
    expect(retry.items[0]?.count).toBe('Retained');
    expect(retry.plan).toMatch(
      /^Remaining transfers: 0 audio segment\(s\) to transcribe and 1 evidence batch\(es\) to analyze\./,
    );
  });

  test('plans no transfer once analysis is complete', () => {
    const view = overview(
      recorded({
        status: 'complete',
        completedSegments: ['audio-1', 'audio-2'],
        completedBatches: ['batch-0', 'batch-1'],
      }),
    );
    expect(view.scope).toBe('No further transfers');
    expect(view.plan).toBe(
      'Analysis complete. No further transfers are planned.',
    );
  });
});

describe('transfer consent', () => {
  const sessionId = 'session-a';
  const view = overview(recorded());

  test('holds only after explicit consent to the shown overview', () => {
    const consent = new TransferConsent();
    expect(consent.holds(sessionId, key)).toBe(false);
    consent.give();
    expect(consent.holds(sessionId, key)).toBe(false);
    expect(consent.show({ sessionId, key, view })).toBe(true);
    expect(consent.holds(sessionId, key)).toBe(false);
    consent.give();
    expect(consent.holds(sessionId, key)).toBe(true);
    expect(consent.holds('session-b', key)).toBe(false);
    expect(consent.holds(sessionId, 'other-key')).toBe(false);
  });

  test('survives an identical refresh of the overview', () => {
    const consent = new TransferConsent();
    consent.show({ sessionId, key, view });
    consent.give();
    expect(consent.show({ sessionId, key, view: structuredClone(view) })).toBe(
      false,
    );
    expect(consent.holds(sessionId, key)).toBe(true);
  });

  test('lapses when the session, key or overview changes', () => {
    const changes = [
      { sessionId: 'session-b', key, view },
      { sessionId, key: 'other-key', view },
      { sessionId, key, view: { ...view, plan: 'Different plan' } },
      undefined,
    ];
    for (const change of changes) {
      const consent = new TransferConsent();
      consent.show({ sessionId, key, view });
      consent.give();
      expect(consent.show(change)).toBe(true);
      expect(consent.given).toBe(false);
      expect(consent.holds(sessionId, key)).toBe(false);
    }
  });

  test('can be withdrawn, for example when analysis starts', () => {
    const consent = new TransferConsent();
    consent.show({ sessionId, key, view });
    consent.give();
    consent.withdraw();
    expect(consent.given).toBe(false);
    expect(consent.holds(sessionId, key)).toBe(false);
  });
});

describe('transfer scope', () => {
  test('names the marker and interaction context sent with frames', () => {
    expect(overview(recorded()).items[1]?.detail).toBe(
      'For finding analysis, with marker details (element text, attributes and measured styles, selected text), interaction events (clicks, pointer, scrolling, navigation) and page URLs. Up to 12 frames per batch, plus detail crops of marked frames.',
    );
  });

  test('describes the per-batch image budget and detail crops', () => {
    expect(overview(recorded()).plan).toContain(
      'Each remaining analysis batch sends up to 12 selected images, plus an enlarged detail crop for each marked frame',
    );
  });

  test('does not promise audio when none was saved', () => {
    expect(overview(recorded({ audio: [] })).scope).toBe(
      'Selected frames and context',
    );
  });
});

describe('analysis blocker', () => {
  const ready = {
    status: 'stopped' as const,
    audio: 1,
    frames: 1,
    retryable: true,
    key: true,
    unsavedKey: false,
    recordingActive: false,
    overview: 'shown' as const,
  };

  test('is absent when analysis can start', () => {
    expect(analysisBlocker(ready)).toBeUndefined();
  });

  test('explains each missing precondition', () => {
    expect(analysisBlocker({ ...ready, recordingActive: true })).toBe(
      'Stop the recording before analysis.',
    );
    expect(analysisBlocker({ ...ready, status: 'complete' })).toBe(
      'Analysis is complete. Review the findings or download the ZIP.',
    );
    expect(analysisBlocker({ ...ready, frames: 0 })).toBe(
      'No usable audio or video was saved, so this session cannot be analyzed.',
    );
    expect(analysisBlocker({ ...ready, retryable: false })).toBe(
      'The last failure cannot be retried. Start a new recording.',
    );
    expect(analysisBlocker({ ...ready, key: false })).toBe(
      'Add your OpenRouter key in Settings before analysis.',
    );
    expect(analysisBlocker({ ...ready, unsavedKey: true })).toBe(
      'Save your key change in Settings before analysis.',
    );
    expect(analysisBlocker({ ...ready, overview: 'loading' })).toBe(
      'Wait for the transfer overview to load before analysis.',
    );
    expect(analysisBlocker({ ...ready, overview: 'unavailable' })).toBe(
      'The transfer overview could not be read. Refresh the session.',
    );
  });
});

describe('decision copy', () => {
  test('describes the step the session is in', () => {
    expect(decisionCopy('review').title).toBe('Ready for analysis?');
    expect(decisionCopy('analyzing').title).toBe('Analyzing your session');
    const complete = decisionCopy('complete');
    expect(complete.title).toBe('Findings are ready');
    expect(complete.text).not.toMatch(/permission/i);
    expect(decisionCopy('empty').title).toBe('No findings generated');
  });

  test('does not present missing speech as an app without problems', () => {
    const silent = decisionCopy('silent');
    expect(silent.title).toBe('No speech was recognized');
    expect(silent.text).toMatch(/microphone/i);
    expect(silent.text).not.toMatch(/nothing to report/i);
  });

  test('tells an interrupted analysis from one running in another tab', () => {
    expect(decisionCopy('interrupted').title).toBe('Analysis was interrupted');
    expect(decisionCopy('interrupted').text).toMatch(/saved/i);
    expect(decisionCopy('elsewhere').title).toMatch(/another tab/i);
  });

  test('speaks of a finished transfer in the past tense', () => {
    expect(overview(recorded()).sentTitle).toBe('What will be sent');
    const done = overview(recorded({ status: 'complete' }));
    expect(done.sentTitle).toBe('What was sent');
    expect(done.lead).not.toMatch(/before you send/i);
  });
});

import { validateSession } from '../../src/core/integrity';
import {
  SessionSchema,
  type AudioSegment,
  type Frame,
  type Session,
  type SessionEvent,
} from '../../src/core/schema';
import {
  addEvent,
  closeMedia,
  saveSession,
  writeMedia,
} from '../../src/core/store';

const canvas = document.createElement('canvas');
canvas.width = 960;
canvas.height = 540;
document.body.append(canvas);
const paint = canvas.getContext('2d');
if (!paint) throw new Error('Synthetic canvas is unavailable.');

function draw(context: CanvasRenderingContext2D, text: string, color: string) {
  context.fillStyle = '#121d32';
  context.fillRect(0, 0, 960, 95);
  context.fillStyle = '#f7f4e8';
  context.fillRect(0, 95, 960, 445);
  context.fillStyle = '#ffffff';
  context.font = 'bold 40px sans-serif';
  context.fillText('Release checklist', 42, 62);
  context.fillStyle = color;
  context.fillRect(42, 150, 875, 140);
  context.fillStyle = '#ffffff';
  context.font = '32px sans-serif';
  context.fillText(text, 72, 234);
}

function image() {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error('Synthetic image is unavailable.')),
      'image/jpeg',
    ),
  );
}

async function record(context: CanvasRenderingContext2D) {
  draw(context, 'Review release notes', '#2442a0');
  const video = canvas.captureStream(12);
  const audio = new AudioContext();
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  volume.gain.value = 0.02;
  const destination = audio.createMediaStreamDestination();
  tone.connect(volume).connect(destination);
  tone.start();
  await audio.resume();
  const stream = new MediaStream([
    ...video.getVideoTracks(),
    ...destination.stream.getAudioTracks(),
  ]);
  const recorder = new MediaRecorder(stream, {
    mimeType: 'video/webm;codecs=vp8,opus',
  });
  const audioRecorder = new MediaRecorder(destination.stream, {
    mimeType: 'audio/webm;codecs=opus',
  });
  const audioChunks: Blob[] = [];
  audioRecorder.addEventListener('dataavailable', (event) => {
    if (event.data.size) audioChunks.push(event.data);
  });
  const audioStopped = new Promise<void>((resolve, reject) => {
    audioRecorder.addEventListener('stop', () => resolve(), { once: true });
    audioRecorder.addEventListener(
      'error',
      () => reject(new Error('Synthetic audio recording failed.')),
      { once: true },
    );
  });
  const chunks: Blob[] = [];
  recorder.addEventListener('dataavailable', (event) => {
    if (event.data.size) chunks.push(event.data);
  });
  const stopped = new Promise<void>((resolve, reject) => {
    recorder.addEventListener('stop', () => resolve(), { once: true });
    recorder.addEventListener(
      'error',
      () => reject(new Error('Synthetic recording failed.')),
      { once: true },
    );
  });
  const startedAt = Date.now();
  recorder.start(1000);
  audioRecorder.start();
  const timer = setInterval(() => {
    const elapsed = Date.now() - startedAt;
    draw(
      context,
      elapsed < 2_300 ? 'Review release notes' : 'Check save confirmation',
      elapsed < 2_300 ? '#2442a0' : '#255c4a',
    );
  }, 75);
  try {
    await new Promise((resolve) => setTimeout(resolve, 4_700));
    recorder.stop();
    audioRecorder.stop();
    await Promise.all([stopped, audioStopped]);
    if (chunks.length < 3)
      throw new Error('Synthetic recording must have multiple chunks.');
    return {
      chunks,
      narration: new Blob(audioChunks, { type: 'audio/webm' }),
      duration: Date.now() - startedAt,
    };
  } finally {
    clearInterval(timer);
    for (const track of stream.getTracks()) track.stop();
    await audio.close();
  }
}

function fixture(
  id: string,
  project: string,
  status: Session['status'],
  duration: number,
) {
  return SessionSchema.parse({
    schemaVersion: 1,
    id,
    createdAt: 1_763_600_000_000,
    startedAt: 1_763_600_000_000,
    tabId: 1,
    url: 'https://release.example.test/checklist',
    notes: { project, objective: '', environment: '', reference: '' },
    status,
    duration,
    diagnostics: false,
    models: { transcription: 'fixture', analysis: 'fixture' },
    audio: [],
    transcript: [],
    frames: [],
    findings: [],
    completedSegments: [],
    completedBatches: [],
    sanitization: {},
    error: '',
    recordingPath: `${id}/recording.webm`,
  });
}

function audioSegment(
  session: Session,
  index: number,
  start: number,
  end: number,
): AudioSegment {
  const id = `audio-${index + 1}`;
  return { id, path: `${session.id}/audio/${id}.webm`, start, end };
}

async function seed(longMedia = false) {
  if (!paint) throw new Error('Synthetic canvas is unavailable.');
  const { chunks, narration, duration } = await record(paint);
  const session = fixture(
    'review-complete',
    'Synthetic release',
    'complete',
    duration,
  );
  for (const chunk of chunks)
    await writeMedia(session.recordingPath, chunk, true);
  await closeMedia(session.recordingPath);
  const completeAudio = audioSegment(session, 0, 0, duration);
  await writeMedia(completeAudio.path, narration);

  const frames: Frame[] = [
    {
      id: 'frame-cited',
      time: 700,
      path: 'screenshots/cited.jpg',
      eventIds: [],
    },
    {
      id: 'frame-nearby',
      time: 1_100,
      path: 'screenshots/nearby.jpg',
      eventIds: [],
    },
    {
      id: 'frame-absent',
      time: 1_400,
      path: 'screenshots/absent.jpg',
      eventIds: [],
    },
  ];
  draw(paint, 'Original saved image', '#2442a0');
  await writeMedia(`${session.id}/screenshots/cited.jpg`, await image());
  draw(paint, 'Nearby captured image', '#255c4a');
  await writeMedia(`${session.id}/screenshots/nearby.jpg`, await image());
  const event = (
    id: string,
    time: number,
    type: 'context' | 'point' | 'rectangle' | 'gap',
    reason?: string,
  ): SessionEvent => ({
    id,
    sessionId: session.id,
    time,
    type,
    url: type === 'gap' ? '' : session.url,
    data: reason ? { reason } : {},
  });
  const events = [
    event('page-start', 0, 'context', 'page context initialized'),
    event('point-1', 940, 'point'),
    event('area-1', 940, 'rectangle'),
    event(
      'gap-1',
      2_500,
      'gap',
      'Page context is unavailable. An origin change may require renewed site permission; video and microphone capture continue.',
    ),
    event('page-return', 3_500, 'context', 'page context initialized'),
    // A mark inside a running statement, with no later statement starting.
    event('point-2', 4_000, 'point'),
  ];
  for (const entry of events) await addEvent(entry);
  await saveSession(
    validateSession(
      {
        ...session,
        audio: [completeAudio],
        completedSegments: [completeAudio.id],
        completedBatches: ['batch-0'],
        transcript: [
          {
            id: 'audio-1-quote-1',
            start: 0,
            end: 500,
            text: 'Open the release checklist.',
          },
          {
            id: 'audio-1-quote-2',
            start: 1_001,
            end: 1_500,
            text: 'The release notes are unchecked.',
          },
          {
            id: 'audio-1-quote-3',
            start: 900,
            end: 1_850,
            text: 'The active tab shows the checklist.',
          },
          {
            id: 'audio-1-quote-4',
            start: 2_000,
            end: 2_850,
            text: 'The confirmation appeared after saving.',
          },
          {
            id: 'audio-1-quote-5',
            start: 3_500,
            end: 4_500,
            text: 'The page is available again.',
          },
        ],
        frames,
        findings: [
          {
            id: 'issue-1',
            title: 'Checklist state',
            description: 'Synthetic result.',
            start: 1_001,
            end: 1_500,
            page: session.url,
            quoteIds: ['audio-1-quote-2'],
            evidenceIds: ['frame-cited', 'point-1'],
            association: 'uncertain',
            hypotheses: [],
            reproduction: [],
            expectedBehavior: null,
          },
        ],
      },
      events,
    ),
  );
  const partial = fixture(
    'review-partial',
    'Partial synthetic release',
    'interrupted',
    duration,
  );
  await writeMedia(
    partial.recordingPath,
    new Blob(chunks.slice(0, 3), { type: 'video/webm' }),
  );
  const partialAudio = audioSegment(partial, 0, 0, duration);
  await writeMedia(partialAudio.path, narration);
  await saveSession(
    validateSession(
      {
        ...partial,
        audio: [partialAudio],
        completedSegments: [partialAudio.id],
        transcript: [
          {
            id: 'audio-1-quote-1',
            start: 4_250,
            end: 4_500,
            text: 'Retained text beyond the writing interruption.',
          },
        ],
      },
      [],
    ),
  );
  const missing = fixture(
    'review-processing',
    'Incomplete synthetic release',
    'processing',
    duration,
  );
  await writeMedia(`${missing.id}/screenshots/cited.jpg`, await image());
  // Saved audio whose transcription is still pending.
  const pendingAudio = audioSegment(missing, 0, 0, duration);
  await writeMedia(pendingAudio.path, narration);
  await saveSession(
    validateSession(
      { ...missing, audio: [pendingAudio], frames: frames.slice(0, 1) },
      [],
    ),
  );
  await saveSession(
    validateSession(
      fixture('review-empty', 'Empty synthetic release', 'stopped', 0),
      [],
    ),
  );

  if (longMedia) {
    const long = fixture(
      'review-long',
      'Long synthetic release',
      'interrupted',
      1_800_000,
    );
    const response = await fetch('synthetic-long.webm');
    if (!response.ok) throw new Error('Synthetic long video is unavailable.');
    await writeMedia(long.recordingPath, await response.blob());
    const audio = Array.from({ length: 31 }, (_, index) =>
      audioSegment(
        long,
        index,
        index * 59_000,
        Math.min(index * 59_000 + 60_000, long.duration),
      ),
    );
    await saveSession(
      validateSession(
        {
          ...long,
          audio,
          completedSegments: audio.map((segment) => segment.id),
          transcript: Array.from({ length: 900 }, (_, index) => {
            const start = index * 2_000;
            const segment = audio[Math.floor(start / 59_000)];
            if (!segment)
              throw new Error('Synthetic audio checkpoint is missing.');
            return {
              id: `${segment.id}-quote-${index + 1}`,
              start,
              end: Math.min(start + 1_300, segment.end),
              text: `Synthetic statement ${index + 1}.`,
            };
          }),
        },
        [],
      ),
    );
  }
}

Object.assign(globalThis, { seedRecordingReview: seed });

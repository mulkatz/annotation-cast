import type { Failure, Finding, Session } from '../core/schema';
import { sanitize } from '../core/sanitize';
import { clock, sessionTitle } from './transfer-view';

/** Keep in step with the prompt in README.md. */
export const AGENT_PROMPT =
  'Read `report.md`, look at the referenced images, and investigate each finding before you change code.';

export const evidenceLabel: Record<Finding['association'], string> = {
  supported: 'Evidence cited by AI',
  uncertain: 'Evidence uncertain',
  incomplete: 'Statement only',
};

/** Advice for a failed connection check; nothing was recorded at that point. */
export function connectionFailure(failure: Failure): {
  headline: string;
  action: string;
} {
  const actions: Record<string, string> = {
    'provider-auth': 'Save a valid API key, then verify the connection again.',
    'provider-credit':
      'Once your credit is available, verify the connection again.',
    'provider-access':
      'Check that your OpenRouter account allows both models, then verify the connection again.',
    'provider-rate-limit':
      'Wait for the provider limit to clear, then verify the connection again.',
    'provider-network':
      'Check your internet connection, then verify the connection again.',
    'provider-timeout':
      'Check your internet connection, then verify the connection again.',
  };
  return {
    headline: 'Connection check did not complete',
    action:
      actions[failure.code] ??
      'Check your key, then verify the connection again.',
  };
}

function outcome(session: Session): string {
  switch (session.status) {
    case 'recording':
      return 'Recording';
    case 'stopped':
      return 'Not analyzed';
    case 'processing':
    case 'failed':
      return 'Analysis incomplete';
    case 'interrupted':
      return 'Recording interrupted';
    case 'complete': {
      const count = session.findings.length;
      return count
        ? `${count} ${count === 1 ? 'finding' : 'findings'}`
        : 'No findings';
    }
  }
}
function safeTitle(session: Session, secrets: string[]): string {
  return sessionTitle(
    sanitize(session.notes.project, secrets).value,
    session.url,
  );
}
/** One line that tells sessions apart; the name leads because narrow lists cut the end. */
export function sessionLabel(session: Session, secrets: string[]): string {
  return [
    safeTitle(session, secrets),
    outcome(session),
    // The duration still grows while recording, which would rebuild an open list.
    ...(session.status === 'recording' ? [] : [clock(session.duration)]),
    new Date(session.createdAt).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }),
  ].join(' · ');
}

export function exportFileName(session: Session, secrets: string[]): string {
  const name =
    safeTitle(session, secrets)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .slice(0, 48)
      .replace(/^-+|-+$/g, '') || 'session';
  const at = new Date(session.createdAt);
  const pad = (value: number) => value.toString().padStart(2, '0');
  return `annotation-cast-${name}-${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}.zip`;
}

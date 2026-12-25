import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { failureDetail, OperationError } from '../src/core/failures';
import type { Session } from '../src/core/schema';
import {
  AGENT_PROMPT,
  connectionFailure,
  exportFileName,
  sessionLabel,
} from '../src/review/session-copy';
import { fixtureSession } from './fixtures';

const secret = 'synthetic-provider-key-123';
function session(overrides: Partial<Session> = {}): Session {
  return {
    ...fixtureSession('00000000-0000-4000-8000-000000000042'),
    createdAt: new Date(2026, 11, 25, 14, 3).getTime(),
    duration: 252_000,
    url: 'https://shop.example.test/cart',
    notes: { project: '', objective: '', environment: '', reference: '' },
    findings: [],
    ...overrides,
  };
}

describe('connection check failures', () => {
  const advice = (error: Error) =>
    connectionFailure(failureDetail(error, 'setup'));

  test.each([
    [new OperationError('provider-auth', 'Rejected', true, 401), /API key/],
    [new OperationError('provider-credit', 'No credit', true, 402), /credit/],
    [new OperationError('provider-access', 'Denied', true, 403), /account/],
    [new OperationError('provider-rate-limit', 'Limited', true, 429), /wait/i],
    [new OperationError('provider-network', 'Offline'), /internet/],
    [new OperationError('provider-compatibility', 'Unsuitable'), /verify/i],
    [new Error('Enter an OpenRouter API key.'), /verify/i],
  ])('gives advice that fits %s', (error, expected) => {
    const copy = advice(error);
    expect(copy.headline).toBe('Connection check did not complete');
    expect(copy.action).toMatch(expected);
    expect(copy.action).not.toMatch(/microphone|storage|evidence|recording/i);
  });
});

describe('session label', () => {
  test('leads with the name and outcome instead of the date', () => {
    const label = sessionLabel(session({ status: 'stopped' }), []);
    expect(label).toMatch(/^shop\.example\.test · Not analyzed · 04:12 · /);
  });
  test('counts the findings of a finished session', () => {
    const finding = { id: 'issue-1' } as Session['findings'][number];
    expect(
      sessionLabel(session({ status: 'complete', findings: [finding] }), []),
    ).toContain('· 1 finding ·');
    expect(sessionLabel(session({ status: 'complete' }), [])).toContain(
      '· No findings ·',
    );
  });
  test('names unfinished work and hides configured secrets', () => {
    const notes = { ...session().notes, project: `Shop ${secret}` };
    const label = sessionLabel(session({ status: 'failed', notes }), [secret]);
    expect(label).toContain('Analysis incomplete');
    expect(label).not.toContain(secret);
  });
  test('keeps a stable label while the duration is still growing', () => {
    expect(
      sessionLabel(session({ status: 'recording', duration: 1000 }), []),
    ).toBe(sessionLabel(session({ status: 'recording', duration: 9000 }), []));
  });
});

describe('export file name', () => {
  const named = (project: string) =>
    exportFileName(session({ notes: { ...session().notes, project } }), [
      secret,
    ]);
  test('names the project and the recording time', () => {
    expect(named('Orbit Shop')).toBe(
      'annotation-cast-orbit-shop-2026-12-25-1403.zip',
    );
    expect(named('')).toBe(
      'annotation-cast-shop-example-test-2026-12-25-1403.zip',
    );
  });
  test.each([
    '../../etc/passwd',
    'a\\b:c*?"<>|',
    '日本語',
    '…',
    'x'.repeat(500),
  ])('stays a safe file name for %s', (project) => {
    const name = named(project);
    expect(name).toMatch(
      /^annotation-cast-[\p{L}\p{N}-]+-2026-12-25-1403\.zip$/u,
    );
    expect(name.length).toBeLessThan(100);
  });
  test('never contains the configured key', () => {
    expect(named(`Shop ${secret}`)).not.toContain(secret);
  });
});

test('offers the same agent prompt as the readme', () => {
  const readme = readFileSync('README.md', 'utf8').replace(/\n> /g, ' ');
  expect(AGENT_PROMPT).not.toBe('');
  expect(readme).toContain(AGENT_PROMPT);
});

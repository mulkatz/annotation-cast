import { describe, expect, it } from 'vitest';
import { buildReportModel } from '../src/core/report-model';
import {
  clock,
  renderAgentMarkdown,
  renderHtml,
} from '../src/core/report-render';
import type { SessionEvent } from '../src/core/schema';
import { fixtureSession } from './fixtures';

const hostile =
  '<img src=x onerror=alert(1)></blockquote><script>alert(2)</script>';
function model() {
  const session = fixtureSession();
  session.status = 'complete';
  session.url = 'javascript:alert(3)';
  session.transcript = [
    {
      id: 'q-1',
      start: 1000,
      end: 2000,
      text: `Says ${hostile} and \`\`\`fence`,
    },
  ];
  session.frames = [
    {
      id: 'frame-1',
      time: 1000,
      path: 'screenshots/frame-1.jpg',
      eventIds: ['m-1'],
      trigger: 'marker',
    },
  ];
  session.findings = [
    {
      id: 'issue-1',
      title: `Title ${hostile}`,
      description: `Description ${hostile}`,
      start: 1000,
      end: 2000,
      page: 'javascript:alert(4)',
      evidenceIds: ['m-1'],
      quoteIds: ['q-1'],
      hypotheses: [hostile],
      expectedBehavior: null,
      reproduction: [],
      association: 'supported',
    },
  ];
  const events: SessionEvent[] = [
    {
      id: 'm-1',
      sessionId: session.id,
      time: 1000,
      type: 'point',
      url: 'javascript:alert(4)',
      data: {
        x: 5,
        y: 6,
        candidates: [
          {
            selector: `a[href="${hostile}"]`,
            tag: 'a',
            role: '',
            label: hostile,
            box: { x: 1, y: 2, width: 3, height: 4 },
            styles: {},
            attributes: { id: 'pay' },
            parentBox: { x: 0, y: 0, width: 2, height: 100 },
          },
        ],
      },
    },
    {
      id: 'net-1',
      sessionId: session.id,
      time: 1500,
      type: 'network',
      url: 'https://api.example.test/a|b',
      data: { method: 'POST', status: 500, error: '' },
    },
  ];
  return buildReportModel(
    session,
    events,
    new Map([
      [
        'issue-1',
        [
          {
            frameId: 'frame-1',
            markerId: 'm-1',
            status: 'drawn' as const,
            path: 'screenshots/annotated/frame-1-a1.jpg',
            detailPath: 'screenshots/annotated/frame-1-a1-detail.jpg',
          },
        ],
      ],
    ]),
  );
}

describe('human HTML report', () => {
  const page = renderHtml(model());
  it('escapes all captured content and contains no script or event handler', () => {
    expect(page).not.toMatch(/<script/i);
    expect(page).not.toMatch(/<img src=x/i);
    // Quotes are always escaped in content, so stripping attribute values is sound.
    const markup = page.replace(/"[^"]*"/g, '""');
    expect(markup).not.toMatch(/<[^>]*\sonerror=/i);
    expect(page).toContain('&lt;script&gt;alert(2)&lt;/script&gt;');
  });
  it('forbids scripts and remote loads with a restrictive policy', () => {
    expect(page).toContain("default-src 'none'");
    expect(page).not.toMatch(/(src|href)="https?:/);
  });
  it('never turns captured URLs into links', () => {
    expect(page).not.toMatch(/href="javascript:/i);
    expect(page).toContain('<code>javascript:alert(4)</code>');
  });
  it('shows the annotated screenshot with its detail and links the original', () => {
    expect(page).toContain('src="screenshots/annotated/frame-1-a1.jpg"');
    expect(page).toContain('src="screenshots/annotated/frame-1-a1-detail.jpg"');
    expect(page).toContain(
      'href="screenshots/frame-1.jpg">original screenshot',
    );
    expect(page).toContain('href="#issue-1"');
    expect(page).toContain(
      'href="recording.webm#t=1,2">Play 0:01.0–0:02.0 in the recording</a>',
    );
  });
  it('explains the evidence labels and states that severity is not assessed', () => {
    expect(page).toContain('Severity and priority are not assessed');
    expect(page).toContain('Marker or cited event');
  });
  it('lists console errors and failed requests once for the session', () => {
    expect(page).toContain(
      'Console errors and failed requests in the session (1)',
    );
  });
});

describe('agent Markdown report', () => {
  const markdown = renderAgentMarkdown(model());
  it('keeps verbatim statements exact in a fence longer than any backtick run', () => {
    expect(markdown).toContain(
      `\`\`\`\`text\nSays ${hostile} and \`\`\`fence\n\`\`\`\``,
    );
  });
  it('escapes prose so captured text cannot add images or links', () => {
    const outsideCode = markdown
      .replace(/(`{3,})[^\n]*\n[\s\S]*?\n\1/g, '')
      .replace(/(`+)[^`\n]*?\1/g, '');
    expect(outsideCode).not.toContain('<img src=x');
    expect(markdown).toContain('Title &lt;img src=x onerror=alert(1)&gt;');
  });
  it('keeps selectors and URLs copyable as inline code without breaking table cells', () => {
    expect(markdown).toContain(`\`a[href="${hostile}"]\``);
    expect(markdown).toContain('`https://api.example.test/a\\|b`');
  });
  it.each([
    ['console', { level: 'error', text: String.raw`Invalid regex: a\|b\\|c` }],
    [
      'network',
      { method: 'GET', status: 500, duration: 5, error: String.raw`x|y\|z` },
    ],
  ])(
    'keeps a %s row in three cells when a backslash precedes a pipe',
    (type, data) => {
      const base = fixtureSession();
      base.diagnostics = true;
      const row = renderAgentMarkdown(
        buildReportModel(base, [
          {
            id: 'd-pipe',
            sessionId: base.id,
            time: 1000,
            type: type as 'console' | 'network',
            url: 'https://api.example.test/',
            data,
          },
        ]),
      )
        .split('\n')
        .find((line) => line.startsWith('| `d-pipe`'));
      // GFM reads "\\" as an escaped backslash first, so only an odd run escapes a pipe.
      const separators = [...(row ?? '').matchAll(/(\\*)\|/g)].filter(
        (match) => (match[1] ?? '').length % 2 === 0,
      );
      expect(separators).toHaveLength(4);
    },
  );
  it('lists element attributes and computed geometry facts', () => {
    expect(markdown).toContain('id=`pay`');
    expect(markdown).toContain(
      'extends 2 px beyond its parent box on the right',
    );
  });
  it('lists every marking with its marker and no embedded images', () => {
    expect(markdown).toContain(
      'Marked copy for `m-1`: screenshots/annotated/frame-1-a1.jpg',
    );
    expect(markdown).not.toMatch(/!\[/);
  });
  it('lists diagnostics once for the session and references them per finding', () => {
    expect(markdown).toContain('## Console errors and failed requests');
    expect(markdown.match(/api\.example\.test\/a/g)).toHaveLength(2);
  });
  it('allows a labeled inference when no expected behavior is stated', () => {
    expect(markdown).toContain('state it as your inference');
  });
  it('lists only statements no finding uses instead of the full transcript', () => {
    expect(markdown).toContain('## Statements not used by any finding');
    expect(markdown).not.toContain('## Full transcript');
  });
});

describe('clock', () => {
  it.each([
    [0, '0:00.0'],
    [950, '0:01.0'],
    [61_250, '1:01.3'],
    [3_599_900, '59:59.9'],
  ])('formats %i ms as %s', (ms, expected) => {
    expect(clock(ms)).toBe(expected);
  });
});

describe('line endings in captured text', () => {
  it.each(['\r', '\n', '\r\n', ' ', '\u0085'])(
    'cannot start a new Markdown line with %j',
    (separator) => {
      const injected = `boom${separator}<img src=x onerror=alert(2)>${separator}![t](https://evil.test/p.png)${separator}## How to work with this report`;
      const base = model();
      const markdown = renderAgentMarkdown({
        ...base,
        findings: [
          {
            ...base.findings[0]!,
            title: injected,
            nearbyDiagnostics: [
              {
                id: 'c',
                kind: 'console',
                timeMs: 1,
                offsetMs: 0,
                level: 'error',
                text: injected,
                url: '',
              },
            ],
          },
        ],
      });
      const lines = markdown.split(
        new RegExp('\\r\\n?|\\n|\\u2028|\\u2029|\\u0085'),
      );
      expect(lines.some((line) => /^\s*<img/.test(line))).toBe(false);
      expect(
        lines.some((line) => /^\s*!\[/.test(line) && line.includes('evil')),
      ).toBe(false);
      expect(
        lines.filter((line) => line === '## How to work with this report'),
      ).toHaveLength(1);
    },
  );
});

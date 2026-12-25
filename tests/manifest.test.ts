import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { z } from 'zod';

it('does not declare the debugger as optional, which Chrome refuses to grant', async () => {
  const manifest = z
    .object({
      permissions: z.array(z.string()),
      optional_permissions: z.array(z.string()).default([]),
    })
    .parse(JSON.parse(await readFile('public/manifest.json', 'utf8')));
  expect(manifest.optional_permissions).not.toContain('debugger');
  expect(manifest.permissions).toContain('debugger');
});

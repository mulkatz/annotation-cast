import { spawnSync } from 'node:child_process';

// Run only synthetic replay tests. Never load credentials or enable live runners.
const result = spawnSync(
  process.execPath,
  ['node_modules/vitest/vitest.mjs', 'run', 'tests/quality-evaluation.test.ts'],
  {
    stdio: 'inherit',
    env: { ...process.env, QUALITY_ARTIFACTS: '1' },
  },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;

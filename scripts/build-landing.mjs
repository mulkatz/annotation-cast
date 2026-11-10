import { cp, mkdir, rm } from 'node:fs/promises';
await rm('dist/landing', { recursive: true, force: true });
await mkdir('dist/landing', { recursive: true });
await cp('landing', 'dist/landing', { recursive: true });

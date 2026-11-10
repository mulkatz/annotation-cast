import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { BlobReader, BlobWriter, ZipWriter } from '@zip.js/zip.js';
const writer = new ZipWriter(new BlobWriter('application/zip'));
async function add(directory) {
  for (const entry of (await readdir(directory, { withFileTypes: true })).sort(
    (a, b) => a.name.localeCompare(b.name),
  )) {
    const path = join(directory, entry.name);
    if (path === 'dist/landing') continue;
    if (entry.isDirectory()) await add(path);
    else
      await writer.add(
        relative('dist', path),
        new BlobReader(new Blob([await readFile(path)])),
        { lastModDate: new Date('2026-01-01T00:00:00Z') },
      );
  }
}
await add('dist');
const archive = await writer.close();
await mkdir('.local/release', { recursive: true });
await writeFile(
  '.local/release/annotation-cast.zip',
  new Uint8Array(await archive.arrayBuffer()),
);
console.log('Extension package: .local/release/annotation-cast.zip');

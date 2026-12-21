import { BlobWriter, Uint8ArrayReader, ZipWriter } from '@zip.js/zip.js';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';

// Packs the built extension in dist/ into a Chrome Web Store upload ZIP with
// manifest.json at the archive root. Run `npm run build` first.
const dist = resolve('dist');
const manifestPath = join(dist, 'manifest.json');
if (!existsSync(manifestPath)) {
  console.error('dist/manifest.json is missing. Run `npm run build` first.');
  process.exit(1);
}
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const source = JSON.parse(await readFile('public/manifest.json', 'utf8'));
if (manifest.version !== source.version) {
  console.error(
    `dist/ is stale: version ${manifest.version} differs from public/manifest.json ${source.version}. Run \`npm run build\` again.`,
  );
  process.exit(1);
}

const files = (await readdir(dist, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => relative(dist, join(entry.parentPath, entry.name)))
  .map((path) => path.split(sep).join('/'))
  // dist/landing holds the website build, not extension files.
  .filter(
    (path) =>
      !path.startsWith('landing/') &&
      !path.endsWith('.map') &&
      !path.endsWith('.DS_Store'),
  )
  .sort();

const writer = new ZipWriter(new BlobWriter('application/zip'), {
  useWebWorkers: false,
});
for (const path of files)
  await writer.add(
    path,
    new Uint8ArrayReader(new Uint8Array(await readFile(join(dist, path)))),
  );
const zip = await writer.close();

await mkdir('.local', { recursive: true });
const target = join('.local', `annotation-cast-${manifest.version}.zip`);
await writeFile(target, new Uint8Array(await zip.arrayBuffer()));
console.log(
  `Packed ${files.length} files into ${target} (${(zip.size / 1024).toFixed(0)} KiB).`,
);

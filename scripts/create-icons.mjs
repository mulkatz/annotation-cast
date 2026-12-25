import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

// Draws the icon in every shipped size: marker brackets around a recording dot, on the
// Cutline tile. Each small size has its own whole-pixel geometry, so edges stay sharp.
const INK = '#191f2b';
const SIGNAL = '#f2cf45';
const RECORD = '#e5383b';

/**
 * All values in pixels. `art` is the tile, centered with transparent padding; the
 * brackets start `inset` from the tile edge; `arm` includes the stroke width.
 */
const icons = [
  {
    path: 'public/icons/icon-16.png',
    size: 16,
    art: 16,
    border: 1,
    corner: 3,
    inset: 2,
    stroke: 2,
    arm: 4,
    dot: 2,
  },
  {
    path: 'public/icons/icon-32.png',
    size: 32,
    art: 32,
    border: 2,
    corner: 7,
    inset: 6,
    stroke: 3,
    arm: 7,
    dot: 5,
  },
  {
    path: 'public/icons/icon-48.png',
    size: 48,
    art: 48,
    border: 3,
    corner: 10,
    inset: 9,
    stroke: 4,
    arm: 10,
    dot: 7,
  },
  // The store asks for 96 px artwork inside 128 px.
  {
    path: 'public/icons/icon-128.png',
    size: 128,
    art: 96,
    border: 6,
    corner: 20,
    inset: 18,
    stroke: 8,
    arm: 20,
    dot: 13,
  },
  {
    path: 'site/assets/icon-64.png',
    size: 64,
    art: 64,
    border: 4,
    corner: 13,
    inset: 12,
    stroke: 5,
    arm: 13,
    dot: 9,
  },
  {
    path: 'docs/assets/annotation-cast-icon.png',
    size: 1024,
    art: 960,
    border: 60,
    corner: 200,
    inset: 180,
    stroke: 80,
    arm: 200,
    dot: 130,
  },
];

function draw({ size, art, border, corner, inset, stroke, arm, dot }) {
  const pad = (size - art) / 2;
  const tile = (edge, radius, fill) => {
    const from = pad + edge;
    const to = pad + art - edge;
    return `<path fill="${fill}" d="M${from} ${from}H${to}V${to - radius}A${radius} ${radius} 0 0 1 ${to - radius} ${to}H${from}Z"/>`;
  };
  const near = pad + inset;
  const far = pad + art - inset;
  const bar = (x, y, width, height) =>
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${INK}"/>`;
  const brackets = [near, far - arm].flatMap((x) =>
    [near, far - arm].flatMap((y) => [
      bar(x, y === near ? near : far - stroke, arm, stroke),
      bar(x === near ? near : far - stroke, y, stroke, arm),
    ]),
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${tile(0, corner, INK)}${tile(border, corner - border, SIGNAL)}${brackets.join('')}<circle cx="${size / 2}" cy="${size / 2}" r="${dot}" fill="${RECORD}"/></svg>`;
}

const browser = await chromium.launch({ channel: 'chromium' });
try {
  const page = await browser.newPage();
  for (const icon of icons) {
    // A canvas gives exact pixels, independent of window size and repaint timing.
    const url = await page.evaluate(
      async ({ svg, size }) => {
        const image = new Image();
        image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        canvas.getContext('2d').drawImage(image, 0, 0);
        return canvas.toDataURL('image/png');
      },
      { svg: draw(icon), size: icon.size },
    );
    await writeFile(icon.path, Buffer.from(url.split(',')[1], 'base64'));
  }
} finally {
  await browser.close();
}
console.log(`Wrote ${icons.length} icons.`);

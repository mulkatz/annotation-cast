import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { startTestbed } from '../testbed/server.mjs';

// Checks each seeded testbed bug in a real browser.
// Default: exit 0 only if every bug is fixed (use on an agent's patched copy).
// --expect-bugs: exit 0 only if every bug is still present (use on the original).
const { values } = parseArgs({
  options: {
    dir: { type: 'string', default: 'testbed/shop' },
    'expect-bugs': { type: 'boolean', default: false },
  },
});

const luminance = ([r, g, b]) => {
  const channel = (value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

async function addDaypack(page) {
  await page.click('.add[data-id="daypack"]');
}

const checks = [
  {
    id: 'TB-01',
    title: 'promo banner spells "shipping"',
    run: async (page) => {
      const text = await page.textContent('#promo');
      return { fixed: /\bshipping\b/i.test(text ?? ''), detail: text?.trim() };
    },
  },
  {
    id: 'TB-02',
    title: 'jacket name stays inside its card',
    run: async (page) => {
      const overflow = await page.evaluate(() => {
        const card = document.querySelector('.card[data-id="jacket"]');
        const name = card?.querySelector('.name');
        if (!card || !name) return null;
        const style = getComputedStyle(name);
        const clips = style.overflowX !== 'visible';
        // Clipped text (e.g. an ellipsis) only paints inside the element box;
        // visible overflow paints the full text run.
        const range = document.createRange();
        range.selectNodeContents(name);
        const painted = clips
          ? name.getBoundingClientRect()
          : range.getBoundingClientRect();
        return {
          spill: Math.round(painted.right - card.getBoundingClientRect().right),
          clipped: clips && name.scrollWidth > name.clientWidth + 1,
          ellipsis: style.textOverflow === 'ellipsis',
        };
      });
      if (!overflow) return { fixed: false, detail: 'jacket card not found' };
      const note =
        overflow.clipped && !overflow.ellipsis
          ? ', clipped without ellipsis'
          : '';
      return {
        fixed: overflow.spill <= 0 && (!overflow.clipped || overflow.ellipsis),
        detail: `text extends ${overflow.spill}px past the card${note}`,
      };
    },
  },
  {
    id: 'TB-03',
    title: 'sale price is readable (contrast at least 3:1)',
    run: async (page) => {
      const colors = await page.evaluate(() => {
        const price = document.querySelector('.card[data-id="bottle"] .sale');
        if (!price) return null;
        // Let the browser convert any CSS color syntax to sRGB bytes.
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        const rgba = (css) => {
          context.clearRect(0, 0, 1, 1);
          context.fillStyle = '#000';
          context.fillStyle = css;
          context.fillRect(0, 0, 1, 1);
          const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
          return [r, g, b, a / 255];
        };
        const layers = [];
        for (let node = price; node; node = node.parentElement) {
          const layer = rgba(getComputedStyle(node).backgroundColor);
          if (layer[3] > 0) layers.push(layer);
          if (layer[3] === 1) break;
        }
        const over = (top, bottom) =>
          bottom.map((value, index) =>
            index < 3 ? top[index] * top[3] + value * (1 - top[3]) : 1,
          );
        const background = layers.reduceRight(
          (bottom, layer) => over(layer, bottom),
          [255, 255, 255, 1],
        );
        return {
          text: over(rgba(getComputedStyle(price).color), background),
          background,
        };
      });
      if (!colors) return { fixed: false, detail: 'sale price not found' };
      const ratio = contrast(colors.text, colors.background);
      const note = ratio < 4.5 ? ' (below WCAG AA 4.5:1)' : '';
      return {
        fixed: ratio >= 3,
        detail: `contrast ${ratio.toFixed(2)}:1${note}`,
      };
    },
  },
  {
    id: 'TB-04',
    title: 'cart badge counts added items',
    run: async (page) => {
      await addDaypack(page);
      await addDaypack(page);
      const badge = (await page.textContent('#cart-badge'))?.trim();
      return { fixed: /\b2\b/.test(badge ?? ''), detail: badge };
    },
  },
  {
    id: 'TB-05',
    title: 'subtotal multiplies price by quantity',
    run: async (page) => {
      await addDaypack(page);
      await page.fill('.cart-line[data-id="daypack"] input', '2');
      await page.dispatchEvent('.cart-line[data-id="daypack"] input', 'change');
      const subtotal = (await page.textContent('#subtotal'))?.trim();
      return { fixed: subtotal === '$99.80', detail: subtotal };
    },
  },
  {
    id: 'TB-06',
    title: 'remove deletes the line without errors',
    run: async (page, errors) => {
      await addDaypack(page);
      await page.click('.cart-line[data-id="daypack"] .remove');
      const lines = await page.locator('.cart-line').count();
      const subtotal = (await page.textContent('#subtotal'))?.trim();
      return {
        fixed: lines === 0 && subtotal === '$0.00' && errors.length === 0,
        detail: `${lines} line(s), subtotal ${subtotal}, ${errors.length} page error(s)`,
      };
    },
  },
  {
    id: 'TB-07',
    title: 'newsletter reaches the API and reports failures honestly',
    run: async (page, _errors, testbed) => {
      const submit = async () => {
        await page.fill('#newsletter-email', 'reader@example.com');
        await page.click('#newsletter button[type="submit"]');
        const status = page.locator('#newsletter-status');
        await status
          .filter({ hasNotText: /^\s*(Subscribing…)?\s*$/ })
          .waitFor({ timeout: 3000 })
          .catch(() => undefined);
        await page.waitForTimeout(200);
        return (await status.textContent())?.trim() ?? '';
      };
      const success = await submit();
      const posts = testbed.requests
        .filter(
          (request) =>
            request.method === 'POST' && request.path.startsWith('/api/'),
        )
        .map((request) => request.path);
      // Same form against a failing API: it must not show the success text.
      await page.route('**/api/**', (route) =>
        route.fulfill({ status: 500, body: '{"error":"synthetic failure"}' }),
      );
      await page.reload();
      const failure = await submit();
      const settled = (text) => text !== '' && text !== 'Subscribing…';
      return {
        fixed:
          posts.includes('/api/newsletter') &&
          settled(success) &&
          !/error|fail|wrong|try again|could not/i.test(success) &&
          settled(failure) &&
          failure !== success,
        detail: `POST ${posts.join(', ') || 'none'}; ok: "${success}"; on 500: "${failure}"`,
      };
    },
  },
  {
    id: 'TB-08',
    title: 'size guide closes with the × button',
    run: async (page) => {
      await page.click('#size-guide-open');
      const box = await page.locator('#size-guide-close').boundingBox();
      if (!box) return { fixed: false, detail: 'close button not visible' };
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      const open = await page.locator('#size-guide').isVisible();
      return {
        fixed: !open,
        detail: open ? 'dialog still open' : 'dialog closed',
      };
    },
  },
];

const testbed = await startTestbed({ root: resolve(values.dir) });
const browser = await chromium.launch({ channel: 'chromium', headless: true });
const results = [];
try {
  for (const check of checks) {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    testbed.requests.length = 0;
    try {
      await page.goto(testbed.origin);
      results.push({ ...check, ...(await check.run(page, errors, testbed)) });
    } catch (error) {
      results.push({
        ...check,
        fixed: false,
        detail: `check failed: ${error.message}`,
      });
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
  await testbed.close();
}

for (const result of results)
  console.log(
    `${result.fixed ? 'fixed  ' : 'present'}  ${result.id}  ${result.title} (${result.detail})`,
  );
const fixed = results.filter((result) => result.fixed).length;
console.log(`\n${fixed}/${results.length} seeded bugs fixed in ${values.dir}`);
const ok = values['expect-bugs'] ? fixed === 0 : fixed === results.length;
process.exit(ok ? 0 : 1);

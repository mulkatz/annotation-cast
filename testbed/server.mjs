import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Static server for the Trailhead Supply testbed.
// API contract: POST /api/newsletter with JSON { email } answers 201.
// Every other /api path answers 404.
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};

export async function startTestbed({
  root = fileURLToPath(new URL('./shop/', import.meta.url)),
  port = 0,
  host = '127.0.0.1',
} = {}) {
  const base = resolve(root);
  const requests = [];
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://testbed');
    requests.push({ method: request.method, path: url.pathname });
    if (url.pathname.startsWith('/api/')) {
      if (request.method === 'POST' && url.pathname === '/api/newsletter') {
        response.writeHead(201, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ subscribed: true }));
        return;
      }
      response.writeHead(404, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: 'Not found' }));
      return;
    }
    const path = resolve(
      base,
      `.${url.pathname === '/' ? '/index.html' : url.pathname}`,
    );
    const type = types[extname(path)];
    if (!path.startsWith(base + sep) || !type) {
      response.writeHead(404).end();
      return;
    }
    try {
      const body = await readFile(path);
      response.writeHead(200, { 'Content-Type': type });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, host, done);
  });
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Testbed server has no TCP address.');
  return {
    origin: `http://${host}:${address.port}`,
    requests,
    close: () => new Promise((done) => server.close(done)),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 4173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('PORT must be an integer from 1 to 65535.');
    process.exit(1);
  }
  const testbed = await startTestbed({ port });
  console.log(`Trailhead Supply testbed: ${testbed.origin}`);
  console.log('Press Ctrl+C to stop.');
}

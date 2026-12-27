// Serves the demo page at http://localhost:4173. Build it first with `npm run build:site`.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const port = Number(process.env.PORT ?? 4173);
const types = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm' };
createServer(async ({ url }, response) => {
  const path = new URL(url, 'http://localhost').pathname;
  const file = path === '/' ? '/index.html' : path;
  try {
    const data = await readFile(new URL(`../_site${file}`, import.meta.url));
    response.setHeader('Content-Type', types[file.split('.').at(-1)] ?? 'application/octet-stream');
    response.end(data);
  } catch {
    response.writeHead(404).end();
  }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));

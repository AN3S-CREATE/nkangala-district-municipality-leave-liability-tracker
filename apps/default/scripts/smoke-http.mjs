import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '..', 'dist');
const indexPath = path.join(distDir, 'index.html');

function fail(msg) {
  console.error(`[smoke-http] ${msg}`);
  process.exit(1);
}

if (!fs.existsSync(indexPath)) fail('dist/index.html missing. Run npm run build first.');

const indexHtml = fs.readFileSync(indexPath, 'utf8');
const assetRefs = [...indexHtml.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1]);
if (assetRefs.length === 0) fail('no ./assets/* refs found in dist/index.html');

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  let reqPath = decodeURIComponent(url.pathname);
  if (reqPath === '/') reqPath = '/index.html';
  const safe = path.normalize(reqPath).replace(/^([/\\])+/, '');
  const file = path.resolve(distDir, safe);
  if (!file.startsWith(distDir)) {
    res.statusCode = 403;
    res.end('forbidden');
    return;
  }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.statusCode = 404;
    res.end('not found');
    return;
  }
  res.setHeader('Content-Type', mime[path.extname(file).toLowerCase()] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});

async function fetchOk(url) {
  const res = await fetch(url);
  const body = await res.arrayBuffer();
  return { status: res.status, type: res.headers.get('content-type') || '', bytes: body.byteLength };
}

server.listen(0, '127.0.0.1', async () => {
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    const index = await fetchOk(`${base}/`);
    if (index.status !== 200) fail(`GET / returned ${index.status}`);
    if (index.bytes < 100) fail(`GET / body too small (${index.bytes} bytes)`);
    for (const ref of assetRefs) {
      const r = await fetchOk(`${base}/${ref.replace(/^\.\//, '')}`);
      if (r.status !== 200) fail(`GET ${ref} returned ${r.status}`);
      if (r.bytes < 10) fail(`GET ${ref} body too small (${r.bytes} bytes)`);
    }
    console.log(`[smoke-http] ok (index ${index.bytes} bytes, ${assetRefs.length} asset(s) served on ${base})`);
    server.close();
    process.exit(0);
  } catch (err) {
    console.error(err);
    try { server.close(); } catch {}
    process.exit(1);
  }
});

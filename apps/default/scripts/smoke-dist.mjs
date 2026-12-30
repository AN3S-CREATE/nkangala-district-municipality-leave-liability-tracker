import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';

const root = resolve(process.cwd());
const dist = resolve(root, 'dist');
const indexPath = resolve(dist, 'index.html');

function fail(msg) {
  console.error(`[smoke-dist] ${msg}`);
  process.exit(1);
}

if (!existsSync(indexPath)) fail('Missing dist/index.html. Run `npm run build` first.');
const html = readFileSync(indexPath, 'utf8');
if (!html.includes('<div id="root">')) fail('dist/index.html missing root mount.');
if (html.includes('src="/assets/') || html.includes("src='/assets/")) {
  fail('dist/index.html contains absolute /assets/ references; build is not portable.');
}
if (!html.includes('./assets/')) fail('dist/index.html does not reference ./assets/ (expected relative build).');

const assetsDir = resolve(dist, 'assets');
if (!existsSync(assetsDir)) fail('Missing dist/assets directory.');
const assets = readdirSync(assetsDir);
if (!assets.some((f) => f.endsWith('.js'))) fail('No JS asset found in dist/assets.');
if (!assets.some((f) => f.endsWith('.css'))) fail('No CSS asset found in dist/assets.');

// Ensure referenced asset files exist.
const refs = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1]);
for (const ref of refs) {
  const p = resolve(dist, ref.replace(/^\.\//, ''));
  if (!existsSync(p)) fail(`Referenced asset missing: ${ref}`);
}

console.log(`[smoke-dist] ok (${refs.length} asset refs, ${assets.length} asset files)`);

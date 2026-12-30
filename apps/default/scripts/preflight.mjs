import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(process.cwd());
const pkgPath = resolve(root, 'package.json');
const distIndex = resolve(root, 'dist/index.html');

function fail(msg) {
  console.error(`[preflight] ${msg}`);
  process.exit(1);
}

if (!existsSync(pkgPath)) fail(`Run this from apps/default (missing ${pkgPath}).`);

const major = Number(process.versions.node.split('.')[0] || 0);
if (major < 20) fail(`Node.js 20+ required. Detected ${process.version}.`);

const mode = process.argv[2] || 'start';
if (mode === 'serve-dist') {
  if (!existsSync(distIndex)) {
    fail('dist/index.html not found. Run `npm run start` (or `npm run build`) first.');
  }
  const html = readFileSync(distIndex, 'utf8');
  if (!html.includes('<div id="root">')) fail('dist/index.html looks invalid (missing #root).');
  console.log('[preflight] dist looks ready.');
}

console.log(`[preflight] ok (node ${process.version}, mode=${mode})`);

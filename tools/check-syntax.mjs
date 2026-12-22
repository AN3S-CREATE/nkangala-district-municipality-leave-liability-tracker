/**
 * Syntax-checks every TypeScript/TSX file in the Genesis app with esbuild.
 *
 * The app's full build needs the Taskade toolchain (its build script and
 * `@taskade/*` packages only exist inside the Taskade environment), but a
 * parse/transform pass catches syntax errors in this repo with no import
 * resolution at all. Run in CI next to the logic tests.
 */
import { transform } from 'esbuild';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve('apps/default/src');

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else yield full;
  }
}

let checked = 0;
let failures = 0;

for await (const file of walk(ROOT)) {
  if (!/\.(ts|tsx)$/.test(file)) continue;
  const source = await readFile(file, 'utf8');
  try {
    await transform(source, {
      loader: file.endsWith('.tsx') ? 'tsx' : 'ts',
      sourcefile: file,
      logLevel: 'silent',
    });
    checked += 1;
  } catch (err) {
    failures += 1;
    console.error(`✖ ${path.relative(process.cwd(), file)}`);
    console.error(err instanceof Error ? err.message : String(err));
  }
}

console.log(`Syntax check: ${checked} file(s) parsed, ${failures} failure(s).`);
if (failures > 0) process.exit(1);

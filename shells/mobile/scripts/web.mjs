// Builds the web app (../../mobile) and copies it in as www/, with the phone bridge in front of it.
//   node scripts/web.mjs            build, then copy
//   node scripts/web.mjs --copy     copy the build that is already in ../../mobile/dist-shell
// Follow it with `npx cap sync` (or use `npm run sync`, which does both).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const mobile = path.resolve(here, '../../mobile');
const www = path.join(here, 'www');

if (!process.argv.includes('--copy')) {
  const built = spawnSync('npm', ['run', 'build:shell'], { cwd: mobile, stdio: 'inherit', shell: process.platform === 'win32' });
  if (built.status !== 0) process.exit(built.status ?? 1);
}
const from = path.join(mobile, 'dist-shell');
if (!fs.existsSync(path.join(from, 'index.html'))) {
  console.error('No web build found in mobile/dist-shell. Run without --copy.');
  process.exit(1);
}
fs.rmSync(www, { recursive: true, force: true });
fs.cpSync(from, www, { recursive: true });

await build({ entryPoints: [path.join(here, 'bridge.js')], bundle: true, format: 'iife', minify: true, target: 'es2020', outfile: path.join(www, 'shell-bridge.js') });
// The bridge goes first in the page, so the app finds it when it starts.
const page = path.join(www, 'index.html');
const html = fs.readFileSync(page, 'utf8');
if (!html.includes('<head>')) throw new Error('index.html has no <head> to put the bridge in.');
fs.writeFileSync(page, html.replace('<head>', '<head><script src="/shell-bridge.js"></script>'));
console.log('Copied the web app into www/');

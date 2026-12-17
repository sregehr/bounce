// Builds the web app (../../mobile) and copies it in as web/, with the icon the installers use.
//   node scripts/web.mjs            build, then copy
//   node scripts/web.mjs --copy     copy the build that is already in ../../mobile/dist-shell
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const mobile = path.resolve(here, '../../mobile');

if (!process.argv.includes('--copy')) {
  const built = spawnSync('npm', ['run', 'build:shell'], { cwd: mobile, stdio: 'inherit', shell: process.platform === 'win32' });
  if (built.status !== 0) process.exit(built.status ?? 1);
}
const from = path.join(mobile, 'dist-shell');
if (!fs.existsSync(path.join(from, 'index.html'))) {
  console.error('No web build found in mobile/dist-shell. Run without --copy.');
  process.exit(1);
}
fs.rmSync(path.join(here, 'web'), { recursive: true, force: true });
fs.cpSync(from, path.join(here, 'web'), { recursive: true });
fs.mkdirSync(path.join(here, 'build'), { recursive: true });
fs.copyFileSync(path.join(mobile, 'assets/icon.png'), path.join(here, 'build/icon.png'));
console.log('Copied the web app into web/');

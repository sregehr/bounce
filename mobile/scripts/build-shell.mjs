// Builds the web app for the installed apps (../shells): Electron on a computer, Capacitor on a phone.
//   node scripts/build-shell.mjs      into dist-shell/
// It is the same app as the site, pointed at the live server. To build against another server set
// BOUNCE_SERVER_URL (its .convex.cloud address); listening links then carry that server's own
// address unless BOUNCE_LINKS_ORIGIN names a site that passes /s/<code> through to it.
import { spawnSync } from 'node:child_process';

const LIVE_SERVER = 'https://adjoining-bulldog-168.convex.cloud';
const LIVE_SITE = 'https://wavfwd.stefanstudio.com';

const server = process.env.BOUNCE_SERVER_URL || LIVE_SERVER;
const links = process.env.BOUNCE_LINKS_ORIGIN ?? (server === LIVE_SERVER ? LIVE_SITE : '');

const result = spawnSync('npx', ['expo', 'export', '-p', 'web', '--output-dir', 'dist-shell'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, EXPO_PUBLIC_CONVEX_URL: server, EXPO_PUBLIC_CONVEX_SITE_URL: '', EXPO_PUBLIC_LINKS_ORIGIN: links, EXPO_PUBLIC_LINKS_HERE: '' },
});
process.exit(result.status ?? 1);

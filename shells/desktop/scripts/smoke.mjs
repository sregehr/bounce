// Starts the desktop app with a made-up microphone and checks the things the shell is there for:
// the app loads from its own address, can record, saves a download, and takes a sign-in back.
//   node scripts/smoke.mjs      needs web/ (npm run web). A screenshot goes to $SHOTS if set.
//   APP=release/mac-arm64/WAVFWD.app/Contents/MacOS/WAVFWD node scripts/smoke.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import electron from 'electron';
import puppeteer from 'puppeteer-core';

const PORT = 9339;
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'wavfwd-smoke-'));
const downloads = path.join(home, 'Downloads');
fs.mkdirSync(downloads, { recursive: true });
// A home of its own, so the run leaves the real library and Downloads folder alone.
const env = { ...process.env, HOME: home, CFFIXED_USER_HOME: home, USERPROFILE: home, XDG_DOWNLOAD_DIR: downloads };
const flags = [`--user-data-dir=${path.join(home, 'data')}`, '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];
// APP=<path to a packaged WAVFWD> checks a built app in place of the source.
const start = (...more) => (process.env.APP ? spawn(process.env.APP, [...flags, ...more], { env, stdio: 'ignore' }) : spawn(electron, ['.', ...flags, ...more], { env, stdio: 'ignore' }));

const failed = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
  if (!ok) failed.push(name);
};
const until = async (test, ms = 15000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 200))) {
    const found = await test();
    if (found) return found;
  }
  return null;
};

const app = start(`--remote-debugging-port=${PORT}`);
try {
  const browser = await until(() => puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null }).catch(() => null));
  if (!browser) throw new Error('The app did not start.');
  const page = await until(async () => (await browser.pages()).find((p) => p.url().startsWith('app://')));
  if (!page) throw new Error('The app opened no window.');
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e).slice(0, 200)));
  page.on('requestfailed', (r) => problems.push(`${r.url().slice(0, 120)} ${r.failure()?.errorText}`));

  check('opens at its own address', page.url().startsWith('app://wavfwd/'), page.url());
  const text = await until(() => page.evaluate(() => (document.body.innerText.trim().length > 40 ? document.body.innerText : '')));
  check('shows the app', !!text, (text ?? '').replace(/\s+/g, ' ').slice(0, 80));
  check('knows it is the desktop app', (await page.evaluate(() => window.wavfwdShell?.platform)) === 'desktop');
  check('is a secure page', await page.evaluate(() => window.isSecureContext));

  const sound = await page.evaluate(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const context = new AudioContext();
    await context.audioWorklet.addModule('/capture-worklet.js');
    const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
    stream.getTracks().forEach((t) => t.stop());
    await context.close();
    return { inputs: inputs.length, named: inputs.every((d) => d.label) };
  }).catch((e) => ({ error: String(e) }));
  check('can record: microphone, capture worklet, named inputs', sound.inputs > 0 && sound.named, JSON.stringify(sound));

  const served = await page.evaluate(async () => {
    const screen = await fetch('/vocals');
    const part = await fetch('/capture-worklet.js', { headers: { Range: 'bytes=0-9' } });
    return { screen: screen.headers.get('content-type'), part: part.status, bytes: (await part.arrayBuffer()).byteLength };
  });
  check('serves screens and parts of files', served.screen?.startsWith('text/html') && served.part === 206 && served.bytes === 10, JSON.stringify(served));

  const kept = await page.evaluate(() => new Promise((done) => {
    const open = indexedDB.open('smoke', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('s');
    open.onsuccess = () => done(true);
    open.onerror = () => done(false);
  }));
  check('has storage for the library', kept);

  await page.evaluate(() => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['RIFF'], { type: 'audio/wav' }));
    a.download = 'Smoke test.wav';
    document.body.appendChild(a);
    a.click();
    a.remove();
  });
  const saved = await until(() => fs.existsSync(path.join(downloads, 'Smoke test.wav')), 5000);
  const stray = path.join(os.userInfo().homedir, 'Downloads', 'Smoke test.wav');
  check('saves a download to the Downloads folder', !!saved, saved ? '' : fs.existsSync(stray) ? 'it went to the real Downloads folder' : 'no file');

  // Leaving for somewhere the system cannot open: the app must stay where it is.
  await page.evaluate(() => (window.location.href = 'ftp://example.invalid/'));
  await new Promise((r) => setTimeout(r, 800));
  check('stays put when a page tries to leave', page.url().startsWith('app://wavfwd/'), page.url());

  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'desktop.png') });

  // A sign-in coming back: a second start with the link, as Windows and Linux do it.
  start('bounce://auth?to=%2Fprofile&convexAuthCode=smoke-code&other=dropped');
  const back = await until(async () => {
    const seen = await page.evaluate(() => performance.getEntriesByType('navigation')[0]?.name).catch(() => '');
    return seen?.includes('convexAuthCode') ? seen : null;
  }, 8000);
  check('reopens the page with a sign-in that came back', back === 'app://wavfwd/profile?convexAuthCode=smoke-code', back ?? 'nothing came back');

  check('no page errors', problems.length === 0, problems.join(' | '));
  await browser.disconnect();
} finally {
  app.kill();
  await new Promise((r) => setTimeout(r, 500));
  fs.rmSync(home, { recursive: true, force: true });
}
console.log(failed.length ? `\n${failed.length} failed` : '\nAll passed');
process.exit(failed.length ? 1 : 0);

// WAVFWD on a computer: the web app (web/, built from ../../mobile) in its own window.
//
// The app is served to the window from app://wavfwd, an address of its own. That keeps the
// library, which lives in the window's storage, in one place from one version to the next, and
// it counts as a secure page, which the microphone needs.
//
// Three things a browser tab gets from the site are done here instead:
// - Sign-in happens in the system browser, as Google will not sign in inside an app's window. It
//   comes back as a wavfwd://auth link (mobile/convex/http.ts), and the page is reopened with it.
// - Send to Suno's calls (/suno-api/...) are passed on to Suno, as the site's Worker does.
// - A download goes straight to the Downloads folder, where the app says it went.
import { app, BrowserWindow, Menu, net, protocol, session, shell, systemPreferences } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const HOST = 'wavfwd';
const ORIGIN = `app://${HOST}`;
const LINK = 'wavfwd';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'web');

const parse = (address) => {
  try {
    return new URL(address);
  } catch {
    return null;
  }
};
/** True for the app's own pages. */
const ours = (address) => {
  const url = parse(address ?? '');
  return !!url && url.protocol === 'app:' && url.host === HOST;
};
/** Suno's sign-in is the one outside page shown in the window: it has to come back to the app's own address. */
const suno = (address) => {
  const url = parse(address ?? '');
  return !!url && url.protocol === 'https:' && /(^|\.)suno\.com$/.test(url.hostname);
};

// ---------- The app's own address ----------

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.css': 'text/css',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.map': 'application/json',
};

async function file(request, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
  let target = path.join(root, decodeURIComponent(url.pathname));
  let stat = target.startsWith(root + path.sep) ? await fs.promises.stat(target).catch(() => null) : null;
  // Any address that is not a file is one of the app's own screens (/vocals, /player, ...).
  if (!stat?.isFile()) {
    target = path.join(root, 'index.html');
    stat = await fs.promises.stat(target);
  }
  const headers = { 'Content-Type': TYPES[path.extname(target).toLowerCase()] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes' };
  // A player asks for part of a sound file when it seeks.
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '');
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, stat.size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
    if (start > end || start >= stat.size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${stat.size}` } });
    const body = request.method === 'HEAD' ? null : Readable.toWeb(fs.createReadStream(target, { start, end }));
    return new Response(body, { status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Content-Length': String(end - start + 1) } });
  }
  return new Response(request.method === 'HEAD' ? null : Readable.toWeb(fs.createReadStream(target)), { headers: { ...headers, 'Content-Length': String(stat.size) } });
}

// ---------- Send to Suno ----------
// The same passing-on as worker.js at the top of the repository; keep the two in step.

const SUNO = {
  'oauth/register/': 'https://studio-api-prod.suno.com/api/v2/external/oauth/register/',
  'oauth/token/': 'https://studio-api-prod.suno.com/api/v2/external/oauth/token/',
  mcp: 'https://api.suno.com/mcp',
};
const UPLOAD_HOSTS = /(^|\.)suno\.(com|ai)$|\.amazonaws\.com$|\.r2\.cloudflarestorage\.com$|^storage\.googleapis\.com$|\.blob\.core\.windows\.net$/;
const SUNO_REQUEST_HEADERS = ['content-type', 'accept', 'authorization', 'mcp-protocol-version', 'mcp-session-id', 'last-event-id'];

const pick = (from, names) => {
  const headers = new Headers();
  for (const name of names) {
    const value = from.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
};

async function sunoCall(request, url) {
  // Only the app's own pages may use it, not Suno's sign-in page while it is in the window.
  const origin = request.headers.get('origin');
  if (origin ? !ours(origin) : !ours(request.referrer)) return new Response('Not from this app', { status: 403 });
  const to = url.pathname.slice('/suno-api/'.length);
  if (to === 'upload') {
    if (request.method !== 'PUT') return new Response('Method not allowed', { status: 405 });
    const target = parse(url.searchParams.get('to') ?? '');
    if (!target) return new Response('No upload address', { status: 400 });
    if (target.protocol !== 'https:' || !UPLOAD_HOSTS.test(target.hostname)) return new Response(`Uploads to ${target.hostname} are not passed on`, { status: 400 });
    // The address is signed for the bytes alone, so nothing else goes with them.
    return net.fetch(target.href, { method: 'PUT', body: await request.arrayBuffer() });
  }
  const upstream = SUNO[to];
  if (!upstream) return new Response('Not found', { status: 404 });
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const response = await net.fetch(upstream, { method: 'POST', headers: pick(request.headers, SUNO_REQUEST_HEADERS), body: await request.arrayBuffer(), redirect: 'manual' });
  const headers = new Headers(response.headers);
  for (const name of [...headers.keys()]) if (name.startsWith('access-control-')) headers.delete(name);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

// ---------- Sign-in coming back ----------

let win = null;
/** A sign-in that came back before there was a window to show it in. */
let waiting = null;

/** The page to open for a wavfwd://auth link, or null when the link is something else. */
function returned(link) {
  const url = parse(link ?? '');
  if (!url || url.protocol !== `${LINK}:` || url.host !== 'auth') return null;
  // Back to the screen that asked (`to`), or the one that is open.
  const to = url.searchParams.get('to') ?? '';
  const open = win && ours(win.webContents.getURL()) ? parse(win.webContents.getURL()) : null;
  const target = new URL(to.startsWith('/') && !to.startsWith('//') ? to : open ? open.pathname + open.search : '/', ORIGIN);
  // Only what the sign-in itself sends is carried over: a one-time code, or why there is none.
  for (const name of ['convexAuthCode', 'convexAuthError']) {
    const value = url.searchParams.get(name);
    if (value !== null) target.searchParams.set(name, value);
  }
  return target.href;
}

function comeBack(link) {
  const page = returned(link);
  if (!page) return;
  if (!win) {
    waiting = page;
    return;
  }
  void win.loadURL(page);
  if (win.isMinimized()) win.restore();
  win.focus();
}

// ---------- The window ----------

const ALLOWED = new Set(['media', 'clipboard-sanitized-write', 'fullscreen', 'persistent-storage', 'speaker-selection']);

function permissions(ses) {
  ses.setPermissionCheckHandler((_contents, permission, origin) => ours(origin) && ALLOWED.has(permission));
  ses.setPermissionRequestHandler(async (contents, permission, answer, details) => {
    if (!ours(details.requestingUrl ?? contents.getURL()) || !ALLOWED.has(permission)) return answer(false);
    if (permission !== 'media') return answer(true);
    // Sound only: WAVFWD has no use for the camera.
    if ((details.mediaTypes ?? []).includes('video')) return answer(false);
    // macOS asks the person once, in its own dialog. A test run with a made-up microphone has nobody to ask.
    if (process.platform === 'darwin' && !app.commandLine.hasSwitch('use-fake-device-for-media-stream')) return answer(await systemPreferences.askForMediaAccess('microphone').catch(() => false));
    answer(true);
  });
}

/** A name in the Downloads folder that is not taken: "Song.wav", then "Song (1).wav". */
function freeName(name) {
  const folder = app.getPath('downloads');
  const { name: base, ext } = path.parse(path.basename(name) || 'WAVFWD export');
  for (let n = 0; ; n++) {
    const candidate = path.join(folder, n ? `${base} (${n})${ext}` : `${base}${ext}`);
    if (!fs.existsSync(candidate)) return candidate;
  }
}

function open() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 380,
    minHeight: 600,
    title: 'WAVFWD',
    backgroundColor: '#090a0a',
    webPreferences: { preload: path.join(path.dirname(fileURLToPath(import.meta.url)), 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  const outside = (address) => {
    const url = parse(address);
    if (url && ['https:', 'http:', 'mailto:'].includes(url.protocol)) void shell.openExternal(url.href);
  };
  // Leaving for anywhere else (a sign-in, a link) happens in the system browser, and the app stays put.
  const stay = (event, address) => {
    if (ours(address) || suno(address)) return;
    event.preventDefault();
    outside(address);
  };
  win.webContents.on('will-navigate', stay);
  win.webContents.on('will-redirect', stay);
  win.webContents.setWindowOpenHandler(({ url }) => (outside(url), { action: 'deny' }));
  win.on('closed', () => (win = null));
  void win.loadURL(waiting ?? `${ORIGIN}/`);
  waiting = null;
}

const template = [...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []), { role: 'fileMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }];

// One WAVFWD at a time: a second start, such as a sign-in link on Windows or Linux, is handed to the first.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Links are only claimed by the installed app, so running it from source leaves the system alone.
  if (app.isPackaged) app.setAsDefaultProtocolClient(LINK);
  const linkIn = (args) => args.find((a) => a.startsWith(`${LINK}://`));
  waiting = returned(linkIn(process.argv));
  // macOS hands a link over as an event; Windows and Linux start the app again with it.
  app.on('open-url', (event, link) => {
    event.preventDefault();
    comeBack(link);
  });
  app.on('second-instance', (_event, args) => {
    const link = linkIn(args);
    if (link) comeBack(link);
    else if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  app.on('activate', () => {
    if (!win && app.isReady()) open();
  });

  // Not awaited: the app only becomes ready once this file has finished loading.
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
    protocol.handle('app', (request) => {
      const url = new URL(request.url);
      if (url.host !== HOST) return new Response('Not found', { status: 404 });
      return url.pathname.startsWith('/suno-api/') ? sunoCall(request, url) : file(request, url);
    });
    permissions(session.defaultSession);
    session.defaultSession.on('will-download', (_event, item) => item.setSavePath(freeName(item.getFilename())));
    open();
  });
}

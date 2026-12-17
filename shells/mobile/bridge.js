// What the phone app does for the web app inside it (see mobile/src/shell.ts). This file is
// bundled into www/shell-bridge.js and runs before the app starts.
//
// - Saving and sharing: a page inside an app has no downloads folder and no share sheet of its
//   own, so files are written through the phone and handed to the system sheet.
// - Sign-in: the provider's page opens in the phone's browser, as any outside address does here,
//   and comes back as a bounce://auth link (mobile/convex/http.ts). The page is reopened with it.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

// Files cross to the phone as text, a piece at a time, so a long song is never held twice over.
// The piece size divides by three, which keeps each piece's base64 whole.
const PIECE = 3 * 256 * 1024;

const base64 = async (blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(text);
};

async function write(path, directory, blob) {
  await Filesystem.writeFile({ path, directory, recursive: true, data: await base64(blob.slice(0, PIECE)) });
  for (let at = PIECE; at < blob.size; at += PIECE) await Filesystem.appendFile({ path, directory, data: await base64(blob.slice(at, at + PIECE)) });
  return (await Filesystem.getUri({ path, directory })).uri;
}

const exists = (path, directory) => Filesystem.stat({ path, directory }).then(() => true, () => false);
// A file's name must not name a folder.
const plain = (name) => name.replace(/[/\\:]/g, '-');

/** A name in Documents that is not taken: "Song.wav", then "Song (1).wav". */
async function freeName(name) {
  const dot = name.lastIndexOf('.');
  const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let n = 0; ; n++) {
    const candidate = n ? `${base} (${n})${ext}` : name;
    if (!(await exists(candidate, Directory.Documents))) return candidate;
  }
}

window.wavfwdShell = {
  platform: Capacitor.getPlatform(),
  // Into the app's Documents: on an iPhone that is the WAVFWD folder in Files.
  async saveFile(file) {
    await write(await freeName(plain(file.name)), Directory.Documents, file.data);
  },
  async shareFiles(files, title) {
    const uris = [];
    for (const file of files) uris.push(await write(`share/${plain(file.name)}`, Directory.Cache, file.data));
    try {
      await Share.share({ title, dialogTitle: title, files: uris });
      return 'shared';
    } catch (e) {
      if (/cancel/i.test(String(e?.message ?? e))) return 'cancelled';
      throw e;
    }
  },
};

// ---------- Navigation ----------

// On an iPhone the tabs are the phone's own tab bar, drawn by the app around the page
// (ios/App/App/CapacitorView.swift), so they look and behave as the system's do.
if (Capacitor.getPlatform() === 'ios') {
  const TabBar = registerPlugin('TabBar');
  window.wavfwdShell.tabBar = {
    show: (state) => TabBar.show(state).then((shown) => shown.room),
    onSelect(tapped) {
      const listening = TabBar.addListener('select', (event) => tapped(event.id));
      return () => void listening.then((l) => l.remove());
    },
  };
}

// ---------- Sign-in coming back ----------

const HANDLED = 'wavfwd.shell.link';

function comeBack(link) {
  let url;
  try {
    url = new URL(link);
  } catch {
    return;
  }
  if (url.protocol !== 'bounce:' || !/^\/*auth\/?$/.test(url.host + url.pathname)) return;
  // Back to the screen that asked (`to`), or the one that is open.
  const to = url.searchParams.get('to') ?? '';
  const target = new URL(to.startsWith('/') && !to.startsWith('//') ? to : window.location.pathname + window.location.search, window.location.origin);
  // Only what the sign-in itself sends is carried over: a one-time code, or why there is none.
  for (const name of ['convexAuthCode', 'convexAuthError']) {
    const value = url.searchParams.get(name);
    if (value !== null) target.searchParams.set(name, value);
  }
  window.location.replace(target.href);
}

void App.addListener('appUrlOpen', (event) => comeBack(event.url));
// The phone may have closed the app while its browser was in front; then the link is what started it.
// The page reloads with the code in its address, so the same link must not be taken twice.
void App.getLaunchUrl().then((launch) => {
  if (!launch?.url || sessionStorage.getItem(HANDLED) === launch.url) return;
  sessionStorage.setItem(HANDLED, launch.url);
  comeBack(launch.url);
});

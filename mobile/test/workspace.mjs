import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { writeTestBeat } from './fixtures/writeBeat.mjs';

const out = path.resolve(process.env.SHOTS ?? '.e2e/workspace');
fs.mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  ignoreDefaultArgs: process.argv[2] === 'wrap' ? ['--hide-scrollbars'] : [],
  args: [
    ...(process.argv[2] === 'unplugged' ? [] : ['--use-fake-ui-for-media-stream']),
    '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--mute-audio',
  ],
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => {
  errors.push(e.message);
  console.error(e.message.slice(0, 350));
});
page.on('console', (msg) => {
  if (msg.type() === 'error') {
    errors.push(msg.text());
    console.error(msg.text().slice(0, 240));
  }
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const size = async (width, height) => {
  await page.setViewport({ width, height });
  await sleep(420);
};
const shot = async (name) => {
  await sleep(450);
  await page.screenshot({ path: path.join(out, name + '.png') });
  console.log(name);
};
const sizes = async (name) => {
  for (const [w, h] of [
    [390, 844],
    [834, 1194],
    [1194, 834],
    [1440, 900],
  ]) {
    await size(w, h);
    await shot(name + '-' + w);
  }
};
const target = (label) =>
  page.waitForFunction(
    (label) =>
      [...document.querySelectorAll('[role=button],[role=link],[role=tab],[role=radio],[role=switch],button')]
        .reverse()
        .find(
          (n) =>
            n.getBoundingClientRect().width &&
            n.getAttribute('aria-disabled') !== 'true' &&
            (n.getAttribute('aria-label') ?? n.textContent).trim() === label,
        ),
    { timeout: 15000 },
    label,
  );
const tap = async (label) => {
  const e = await target(label);
  await e.asElement().click();
  await sleep(450);
};
const see = (text) => page.waitForFunction((t) => document.body.innerText.includes(t), { timeout: 25000 }, text);
const upload = async (name) => {
  const file = writeTestBeat(out, name);
  const [chooser] = await Promise.all([page.waitForFileChooser(), tap('Import file')]);
  await chooser.accept([file]);
  await see(name);
  await sleep(1100);
};
const current = () =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const db = indexedDB.open('bounce');
        db.onsuccess = () => {
          const request = db.result.transaction('kv').objectStore('kv').get('library');
          request.onsuccess = () => {
            db.result.close();
            resolve(request.result.projects.find((p) => p.id === request.result.currentId));
          };
          request.onerror = () => reject(request.error);
        };
      }),
  );
try {
  if (process.env.STILL) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await size(1440, 900);
  await page.goto(process.env.BASE ?? 'http://localhost:8081', { waitUntil: 'domcontentloaded' });
  await see('Record vocals');
  await sleep(800);
  if (process.argv[2] === 'demo') {
    const demo = 'Open demo · Chopped Soul';
    const requests = [];
    page.on('request', (req) => {
      const path = new URL(req.url()).pathname;
      if (path.startsWith('/demo/')) requests.push(path);
    });
    await size(390, 844);
    await target(demo);
    await shot('demo-welcome');
    await tap('Open Library');
    await see('Start your first session');
    await shot('demo-library');
    assert.equal(requests.length, 0);
    await tap(demo);
    await see('Lyrics');
    await tap('Play');
    await tap('Pause');
    const saved = await current();
    assert.equal(saved.name, 'Chopped Soul');
    assert.equal(saved.beat.source, 'demo');
    assert.ok(Math.abs(saved.beat.durationSec - 157.48) < 0.2);
    assert.equal(saved.beat.channels, 2);
    await shot('demo-session');
    await tap('Library');
    await size(1440, 900);
    await tap('New session');
    await tap(demo);
    await see('Lyrics');
    await sleep(600);
    assert.equal((await current()).id, saved.id);
    assert.deepEqual(requests, ['/demo/chopped-soul.mp3']);
  } else if (process.argv[2] === 'recovery') {
    await upload('Night bus');
    await tap('Lyrics');
    await page.focus('textarea[aria-label="Lyrics"]');
    await page.keyboard.sendCharacter('Streetlights on the ceiling');
    await tap('Library');
    await tap('More for Night bus');
    await tap('Version history');
    await tap('Save version');
    await see('Streetlights on the ceiling');
    await shot('versions');
    await size(390, 844);
    await shot('versions-phone');
    await size(1440, 900);
    await tap('Restore a copy');
    await see('Night bus (restored)');
    await tap('Library');
    await tap('More for Night bus');
    await tap('Delete session');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await tap('Settings');
    await see('Recently deleted');
    await shot('settings');
    await tap('Recently deleted');
    await see('Streetlights on the ceiling');
    await size(390, 844);
    await shot('recently-deleted');
    await tap('Restore');
    await see('Night bus');
    await sleep(500);
    assert.equal((await current()).lyrics, 'Streetlights on the ceiling');
    await size(1440, 900);
    await tap('Library');
    await target('Play Night bus (restored)');
    await tap('Play Night bus');
    await target('Pause Night bus');
  } else if (process.argv[2] === 'empty-releases') {
    await tap('Open Library');
    await tap('Releases');
    await see('Nothing finished yet');
    await target('Add a beat');
    for (const [w, h] of [[390, 844], [834, 1194], [1127, 987], [1440, 900], [844, 390]]) {
      await size(w, h);
      const waves = () => page.evaluate(() => [...document.querySelectorAll('svg')].find(el =>
        el.getBoundingClientRect().width === innerWidth && el.getBoundingClientRect().height === innerHeight
      )?.querySelector('path')?.getAttribute('d'));
      const before = await waves();
      assert.ok(before, 'Full-screen wave background at ' + w);
      await shot('releases-' + w);
      assert.equal(before === await waves(), !!process.env.STILL);
    }
    await size(1127, 987);
    await tap('Library');
    await upload('Night bus');
    await tap('Releases');
    await tap('Open your song');
    await see('Record vocals');
    assert.equal(new URL(page.url()).pathname, '/song');
  } else if (process.argv[2] === 'empty') {
    await size(390, 844);
    await shot('welcome-phone');
    await tap('Open Library');
    await see('Start your first session');
    await sizes('empty');
    await size(844, 390);
    await shot('empty-landscape');
    await size(320, 650);
    await shot('empty-small');
    await size(390, 844);
    await tap('Record vocals');
    assert.equal(new URL(page.url()).pathname, '/capture');
    assert.equal(new URL(page.url()).searchParams.get('voice'), '1');
    await see('Import backing track');
    await shot('voice-direct');
    await tap('Back');
    await see('Start your first session');
    await tap('Connect gear');
    assert.equal(new URL(page.url()).pathname, '/capture');
    assert.equal(new URL(page.url()).searchParams.has('voice'), false);
    await see('Import file');
    await shot('gear-direct');
    await tap('Back');
    await see('Start your first session');
    const [picker] = await Promise.all([page.waitForFileChooser(), tap('Import file')]);
    await picker.cancel();
    await target('Import file');
    assert.equal(new URL(page.url()).pathname, '/');
    await upload('Direct import');
    assert.equal(new URL(page.url()).pathname, '/song');
    await tap('Library');
    await see('Direct import');
    await shot('library-after-import');
    await tap('Connect gear');
    await see('Start on sound');
    await tap('Back');
    await see('Direct import');
    await size(1440, 900);
    await shot('library-desktop');
    await upload('Second import');
    assert.equal(new URL(page.url()).pathname, '/song');
  } else if (process.argv[2] === 'unplugged') {
    await browser.defaultBrowserContext().overridePermissions(new URL(page.url()).origin, []);
    await tap('Connect gear');
    await see('Plug in your gear');
    await sizes('no-input');
    await size(320, 650);
    await shot('small-setup');
    const connect = await target('Connect');
    assert(await connect.asElement().isIntersectingViewport({ threshold: 1 }));
    await size(390, 844);
    await tap('Connect');
    await see('Try again');
    await shot('permission');
    await upload('Backup import');
    assert.equal(new URL(page.url()).pathname, '/song');
  } else if (process.argv[2] === 'wrap') {
    await upload('Night bus');
    await tap('Lyrics');
    const words = 'Last ride through the city with the windows down and the lights turned low\n' +
      'We let the night run long, counting streetlights on the ceiling\n\nAlmost home by dawn';
    await page.focus('textarea[aria-label="Lyrics"]');
    await page.keyboard.sendCharacter(words);
    await sleep(400);
    const widths = [[390, 844], [834, 1194], [1024, 768], [1127, 987], [1194, 834], [1440, 900], [1920, 1080]];
    // Read Chromium's actual visual line boundaries in both the textarea and the lyric sheet.
    const measure = (edit) => page.evaluate((edit) => {
      const box = document.querySelector(edit ? 'textarea[aria-label="Lyrics"]' : '[aria-label="Lyric sheet"]');
      const node = edit ? box : document.createTreeWalker(box, NodeFilter.SHOW_TEXT).nextNode();
      const text = edit ? box.value : node.data;
      const selection = window.getSelection();
      const lines = [];
      if (edit) box.focus();
      for (let start = 0; start < text.length;) {
        if (edit) box.setSelectionRange(start, start);
        else selection.collapse(node, start);
        selection.modify('move', 'forward', 'lineboundary');
        const end = edit ? box.selectionEnd : selection.focusOffset;
        if (end <= start) throw Error('Missing line boundary at ' + start);
        lines.push(text.slice(start, end).trimEnd());
        start = end;
        while (/\s/.test(text[start] ?? '')) start++;
      }
      if (edit) box.setSelectionRange(0, 0);
      else selection.removeAllRanges();
      box.scrollTop = 0;
      const leaf = edit ? box : node.parentElement;
      const style = getComputedStyle(leaf);
      const width = leaf.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return { width, fontSize: style.fontSize, lineHeight: style.lineHeight, lines };
    }, edit);
    const reference = new Map();
    for (const [w,h] of widths) {
      await size(w,h);
      const result = await measure(true);
      assert.ok(result.lines.length > 3);
      reference.set(w, result);
      if (w === 1127 || w === 1440) await shot('edit-' + w);
    }
    await tap('Record vocals');
    await target('Edit lyrics');
    for (const [w,h] of widths) {
      await size(w,h);
      const result = await measure(false);
      console.log(w, result.width, result.lines.length);
      if (w === 1127 || w === 1440) await shot('record-' + w);
      assert.deepEqual(result, reference.get(w), 'Lyrics wrap at ' + w);
    }
  } else if (process.argv[2] === 'edit-lyrics') {
    await size(1127,987);
    await upload('Night bus');
    await tap('Lyrics');
    const words = 'Last ride through the city';
    await page.keyboard.sendCharacter(words);
    await tap('Record vocals');
    const readSize = () => page.evaluate(() => {
      const walker = document.createTreeWalker(document.querySelector('[aria-label="Lyric sheet"]'), NodeFilter.SHOW_TEXT);
      return parseFloat(getComputedStyle(walker.nextNode().parentElement).fontSize);
    });
    const original = await readSize();
    await tap('Larger lyrics');
    assert.equal(await readSize(),original+3);
    await page.reload({waitUntil:'domcontentloaded'});
    await target('Edit lyrics');
    assert.equal(await readSize(),original+3);
    await tap('Edit lyrics');
    await sleep(600);
    assert.equal(new URL(page.url()).pathname, '/song');
    assert(await page.evaluate(() => document.activeElement.matches('textarea[aria-label="Lyrics"]')));
    assert.equal(await page.evaluate(() => parseFloat(getComputedStyle(document.activeElement).fontSize)),original+3);
    await page.keyboard.sendCharacter('!');
    assert.equal(await page.evaluate(() => document.activeElement.value.length), words.length+1);
    await sleep(500);
    const saved = (await current()).lyrics;
    assert.equal(saved.replace('!', ''), words);
    assert.equal(saved.length, words.length+1);
    await tap('Larger lyrics');
    assert(await page.evaluate(() => document.activeElement.matches('textarea[aria-label="Lyrics"]')));
    assert.equal(await page.evaluate(() => parseFloat(getComputedStyle(document.activeElement).fontSize)),original+6);
    await shot('edit');
    await tap('Record vocals');
    await target('Edit lyrics');
    assert.equal(await readSize(),original+6);
    await tap('Smaller lyrics');
    await size(390,844);
    const phone = await readSize();
    await tap('Edit lyrics');
    await sleep(400);
    assert(await page.evaluate(() => document.activeElement.matches('textarea[aria-label="Lyrics"]')));
    assert.equal(await page.evaluate(() => parseFloat(getComputedStyle(document.activeElement).fontSize)),phone);
    await tap('Smaller lyrics');
    assert.equal(await page.evaluate(() => parseFloat(getComputedStyle(document.activeElement).fontSize)),phone-3);
  } else if (['booth', 'booth-off'].includes(process.argv[2])) {
    if (process.argv[2] === 'booth-off') await browser.defaultBrowserContext().overridePermissions(new URL(page.url()).origin, []);
    await upload('Night bus');
    await tap('Lyrics');
    await page.focus('textarea[aria-label="Lyrics"]');
    await page.keyboard.sendCharacter('Last ride through the city\nWe let the night run long\nStreetlights on the ceiling\nAlmost home by dawn\n\n'.repeat(10));
    await tap('Record vocals');
    await see('FULL TRACK');
    await size(1127,987);
    await shot('desktop');
    await size(320,640);
    await shot('small');
    await sizes('studio');
    await tap('Play the beat');
    await tap('Auto-scroll');
    await sleep(1400);
    const lyricSheet = '[aria-label="Lyric sheet"]';
    assert.ok(await page.$eval(lyricSheet,(el) => el.scrollTop > 0));
    const point = await page.$eval(lyricSheet,el => {
      const r = el.getBoundingClientRect();
      return {x:r.left + r.width / 2, y:r.top + r.height / 2};
    });
    await page.mouse.move(point.x, point.y);
    await page.mouse.wheel({deltaY:80});
    await sleep(350);
    const manual = await page.$eval(lyricSheet,(el) => el.scrollTop);
    await sleep(400);
    assert.equal(await page.$eval(lyricSheet,(el) => el.scrollTop), manual);
    await tap('Pause the beat');
    await tap('Auto-scroll');
    await tap('Back to start');
    assert.equal(await page.$eval(lyricSheet,(el) => el.scrollTop),0);
    await tap('Larger lyrics');
    await tap('Expand lyrics');
    await shot('focus');
    await tap('Exit lyrics focus');
    await tap('Hide lyrics');
    await shot('freestyle');
    await tap('Show lyrics');
    if (process.argv[2] === 'booth') {
      await tap('Start recording');
      await shot('count');
      await tap('Cancel count-in');
      assert.equal((await current()).takes.length,0);
      await tap('Start recording');
      await target('Stop recording');
      await sleep(900);
      await shot('performance');
      await size(390,844);
      await shot('perform-phone');
      await tap('Stop recording');
      await see('Take 1 saved');
      await shot('review');
      await tap('Redo');
      await target('Stop recording');
      await sleep(1600);
      await tap('Stop recording');
      await see('Take 2 saved');
      assert.equal((await current()).takes.length,1);
      await tap('Show lyrics');
      await tap('Recording setup');
      await shot('settings');
    }
  } else if (process.argv[2] === 'lyrics') {
    await upload('Night bus');
    await tap('Lyrics');
    const editor = 'textarea[aria-label="Lyrics"]';
    await page.waitForSelector(editor);
    const checkHeader = async () => {
      const aligned = await page.$eval(editor, (input) => {
        const row = input.previousElementSibling;
        const heading = row.firstElementChild;
        const size = row.querySelector('[aria-label="Larger lyrics"]');
        const middle = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
        return heading.textContent === 'Lyrics' && !!size && Math.abs(middle(heading) - middle(size)) < 2;
      });
      assert.ok(aligned, 'Lyrics and size controls share one row');
    };
    await checkHeader();
    await page.focus(editor);
    const lyrics = 'Last ride through the city\nWe let the night run long\nStreetlights on the ceiling\nAlmost home by dawn\n'.repeat(12);
    await page.keyboard.sendCharacter(lyrics);
    await sleep(250);
    for (const [w, h] of [[1127, 987], [1280, 720], [1194, 834], [834, 1194], [390, 844]]) {
      await size(w, h);
      const box = await page.$eval(editor, (node) => {
        node.scrollTop = 0;
        const { height, bottom } = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        return { height, bottom, scroll: node.scrollHeight, theme: style.colorScheme, bar: style.scrollbarColor };
      });
      console.log(w, box);
      await checkHeader();
      await shot('lyrics-' + w);
      assert.equal(box.theme, 'dark');
      assert.notEqual(box.bar, 'auto');
      assert.ok(box.scroll > box.height);
      if (w >= 960) assert.ok(Math.abs(h - 90 - 22 - box.bottom) <= 2);
      assert.equal(await page.$eval(editor, (node) => node.value), lyrics);
    }
  } else if (process.argv[2] === 'art') {
    // Route a known beat into the real capture worklet with deterministic start and stop.
    await page.evaluate(async (wav) => {
      const context = new AudioContext();
      const input = context.createMediaStreamDestination();
      const source = context.createBufferSource();
      source.buffer = await context.decodeAudioData(Uint8Array.from(atob(wav), (c) => c.charCodeAt(0)).buffer);
      source.loop = true;
      source.connect(input);
      navigator.mediaDevices.getUserMedia = async () => input.stream;
      window.beat = source;
    }, fs.readFileSync(writeTestBeat(out)).toString('base64'));
    await tap('Connect gear');
    await see('CONNECTED');
    const motion = '[data-testid="gear-motion"]';
    const trace = () => page.$eval(motion + ' svg path', (node) => node.getAttribute('d'));
    const silent = await trace();
    await page.evaluate(() => window.beat.start());
    await see('Signal detected');
    await sleep(1100);
    for (const [name, file] of [['MPC Sample', 'sample'], ['SP-1200', 'sp'], ['MPC Live III', 'live'], ['Behringer UMC404HD', 'umc']]) {
      await see(name);
      await shot(file);
      const before = await trace();
      await sleep(340);
      assert.notEqual(await trace(), before);
      if (file === 'umc') {
        await size(390, 844);
        await shot('compact');
      }
      await tap('Next illustration');
    }
    await see('MPC Sample');
    await sleep(500);
    assert.notEqual(await trace(), silent);
    await page.evaluate(() => window.beat.stop());
    await sleep(2700);
    assert.equal(await trace(), silent);
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await page.waitForSelector(motion, { hidden: true, timeout: 3500 });
    await see('CONNECTED');
  } else if (process.argv[2] === 'interface') {
    // Four real Web Audio channels feeding the production worklet. Only the
    // device discovery and source are simulated. No physical input is opened.
    await page.evaluate(() => {
      const devices = ['USB Interface', 'Studio Mic', 'Headset Mic'].map((label, i) => ({ kind: 'audioinput', label, deviceId: 'port' + i }));
      navigator.mediaDevices.enumerateDevices = async () => devices;
      navigator.mediaDevices.getUserMedia = async ({ audio }) => {
        const device = devices.find(d => d.deviceId === audio.deviceId?.exact) ?? devices[0];
        // The third device disappears between discovery and opening.
        if (device === devices[2]) throw new DOMException('Unplugged', 'NotFoundError');
        const track = { ...device, stop() {}, getSettings: () => ({ deviceId: device.deviceId, channelCount: device === devices[0] ? 4 : 1, sampleRate: 48000 }) };
        window.testTrack = track;
        return { getTracks: () => [track], getAudioTracks: () => [track] };
      };
      AudioContext.prototype.createMediaStreamSource = function (stream) {
        const gear = stream.getTracks()[0].deviceId === 'port0';
        const merger = this.createChannelMerger(gear ? 4 : 1);
        window.lines = Array.from({ length: gear ? 4 : 1 }, (_, i) => {
          const source = this.createOscillator();
          source.frequency.value = 220 * (i + 1);
          const gain = this.createGain();
          gain.gain.value = gear ? 0 : 0.15;
          source.connect(gain).connect(merger, 0, i);
          source.start();
          return gain.gain;
        });
        return merger;
      };
    });
    await size(390, 844);
    await tap('Connect gear');
    await see('USB Interface');
    await see('inputs 1–2 of 4');
    await shot('connected');
    await tap('Start on sound');
    await see('Press play');
    await shot('armed');
    await page.evaluate(() => { window.testTrack.muted = true; window.testTrack.onmute(); });
    await see('Input muted');
    await shot('muted');
    await page.evaluate(() => { window.testTrack.muted = false; window.testTrack.onunmute(); });
    await see('Waiting for sound');
    await page.evaluate(() => { window.lines[2].value = .12; window.lines[3].value = .2; });
    await see('remaining');
    await page.evaluate(() => { window.lines[0].value = .96; });
    await sleep(1400);
    await see('INPUTS 3–4 OF 4');
    await shot('recording');
    for (const [w, h] of [[320, 568], [844, 390], [1194, 834], [390, 844]]) {
      await size(w, h);
      for (const label of ['Stop recording', 'Stop & add vocals']) {
        const box = await (await target(label)).asElement().boundingBox();
        assert(box.x >= 0 && box.y >= 0 && box.x + box.width <= w && box.y + box.height <= h, label + ' visible at ' + w);
      }
      if (w !== 390) await shot('recording-' + w);
    }
    await tap('Stop & add vocals');
    await see('FULL TRACK');
    await target('Change microphone, USB Interface');
    const beat = await current();
    assert.equal(beat.loop.bars, 0);
    assert(beat.beat.peakDb > -15 && beat.beat.peakDb < -13, 'stayed on inputs 3–4');
    await tap('Change microphone, USB Interface');
    await shot('choose-mic');
    await tap('Studio Mic');
    await target('Change microphone, Studio Mic');
    await shot('ready');
    await tap('Change microphone, Studio Mic');
    await tap('Headset Mic');
    await target('Change microphone, USB Interface');
    await tap('Write lyrics');
    await page.waitForSelector('textarea[aria-label="Lyrics"]', { visible: true });
    assert(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Lyrics'));
    await page.keyboard.sendCharacter('Keep the beat moving');
    await tap('Record');
    await target('Change microphone, Studio Mic');
    await see('Keep the beat moving');
    await shot('lyrics-ready');
    await tap('Start recording');
    await see('Take 1 saved');
    await shot('take-saved');
    assert.equal((await current()).takes.length, 1);
    await tap('Mix it');
    await see('Compare masters');
    await target('Save release');
    await size(1194, 834);
    await shot('mix');
    await tap('Share');
    // The row's name runs into its state: it reads "Off" until someone signs in to Suno.
    await tap('Send to SunoOff');
    await tap('Preview full song for Suno');
    await see('Beat + take 1 mix');
    await see('Sign in to Suno');
    await shot('suno-preview');
    // The preview sits on top of the Share sheet it was opened from, so each is closed in turn.
    await tap('Close');
    await tap('Close');
    await page.waitForSelector('[role="dialog"]', { hidden: true });
    await tap('Mix');
    await size(390, 844);
    await tap('Save release');
    await target('Save to Releases');
    await tap('Save to Releases');
    await sleep(1200);
    const release = await current();
    assert.equal(release.saved.from, beat.id);
    assert.equal(release.lyrics, 'Keep the beat moving');
    assert.equal(release.takes.length, 1);
    await shot('release-phone');
    await size(1194, 834);
    await shot('release');
  } else if (process.argv[2] === 'guide') {
    await tap('Connect gear');
    await see('CONNECTED');
    await sizes('gear');
    await see('MPC Sample');
    await tap('Next illustration');
    await see('SP-1200');
    await see('CONNECTED');
    await shot('sp1200');
    await tap('Channels');
    await tap('Left');
    await see('Mono · Left');
    await shot('mono');
    await tap('Next illustration');
    await see('MPC Live III');
    await tap('Next illustration');
    await see('Behringer UMC404HD');
    await tap('Next illustration');
    await see('MPC Sample');
    await see('Mono · Left');
    await tap('How to connect');
    await see('Line outputs');
    await tap('How to connect');
    await size(390, 844);
    await tap('Channels');
    await tap('Start on sound');
    await see('remaining');
    await sleep(1600);
    await shot('beat-live');
    await tap('Stop & add vocals');
    await see('FULL TRACK');
    await shot('direct-vocals');
    assert.equal(new URL(page.url()).pathname, '/vocals');
    assert.equal((await current()).beat.source, 'capture');
    assert.equal((await current()).loop.bars, 0);
    await tap('Start recording');
    await see('Take 1 saved');
    await shot('vocal-saved');
  } else if (process.argv[2] === 'gear') {
    await shot('welcome-desktop');
    await tap('Connect gear');
    await see('CONNECTED');
    await tap('Start now');
    await see('remaining');
    await sleep(3500);
    await tap('Stop recording');
    await see('Record vocals');
    await tap('Record vocals');
    await see('FULL TRACK');
    await shot('gear-to-vocals');
    assert.equal((await current()).beat.source, 'capture');
  } else if (process.argv[2] === 'backing') {
    await tap('Open Library');
    await see('Start your first session');
    await tap('Record vocals');
    await see('Import backing track');
    await shot('voice-desktop');
    const [picker] = await Promise.all([page.waitForFileChooser(), tap('Import backing track')]);
    await picker.accept([writeTestBeat(out, 'Direct backing')]);
    await see('FULL TRACK');
    assert.equal(new URL(page.url()).pathname, '/vocals');
    // Library writes are debounced. Wait for the imported project to reach IndexedDB.
    for (let i = 0; i < 30 && !(await current()); i++) await sleep(100);
    assert.equal((await current()).loop.bars, 0);
    await shot('backing-ready');
  } else if (process.argv[2] === 'listen') {
    await size(834, 1194);
    await tap('Connect gear');
    await see('CONNECTED');
    await shot('gear');
    await tap('Listen for a moment');
    await see('Keep last 15 s');
    await sleep(2900);
    await shot('listen');
    await tap('Keep last 15 s');
    await see('saved to Library');
    await sleep(900);
    assert((await current()).beat.durationSec <= 15);
    await shot('kept');
    await tap('Stop listening');
    await see('Library');
    await shot('after-listen');
  } else if (process.argv[2] === 'voice') {
    await size(390, 844);
    await tap('Record vocals');
    await tap('Voice alone');
    await see('CONNECTED');
    await shot('voice');
    await tap('Record vocals');
    await see('remaining');
    await sleep(3300);
    await tap('Stop recording');
    await see('Voice only');
    await sleep(1300);
    await shot('voice-saved');
    const project = await current();
    assert(project.beat.voiceOnly && project.takes.length === 1 && project.takeId === project.takes[0].id);
    await tap('Play');
    await target('Pause');
    await tap('Pause');
    await tap('Mix');
    await shot('voice-mix');
  } else if (process.argv[2] === 'section') {
    await size(390, 844);
    await upload('Full track test');
    await tap('Record');
    await see('Record vocals');
    await tap('Start recording');
    await tap('Cancel count-in');
    await sleep(500);
    assert.equal((await current()).takes.length, 0);
    await tap('Start recording');
    await sleep(5700);
    await tap('Stop recording');
    await see('Take 1 saved');
    await tap('Session');
    await see('Takes');
    await sleep(1500);
    await tap('Select section');
    await shot('range');
    await tap('Practice');
    await target('End practice');
    await tap('End practice');
    await tap('Start later');
    await tap('Replace vocal');
    await see('Replace vocal');
    await shot('replace');
    await tap('Start recording');
    await sleep(4900);
    await tap('Stop recording');
    await see('Take 2 saved');
    await sleep(700);
    const p = await current();
    assert.equal(p.takes.length, 2);
    assert.equal(p.takes[1].origin, 'punched');
    assert.equal(p.takes[1].loop.bars, 0);
    assert(p.takes[1].durationSec >= p.takes[0].durationSec);
    await tap('Session');
    await tap('Play take 1');
    await see('Previewing take 1');
    await sleep(1000);
    assert.equal((await current()).takeId, p.takes[1].id);
    await shot('audition');
    await tap('Use as lead');
    await sleep(700);
    assert.equal((await current()).takeId, p.takes[0].id);
    await tap('Record');
    await tap('Recording options');
    await tap('8 bars');
    await shot('arrange');
    await sleep(600);
    assert.equal((await current()).loop.bars, 8);
    assert.equal((await current()).takes[1].loop.bars, 0);
    await tap('Full track');
    await sleep(700);
    assert.equal((await current()).loop.bars, 0);
  } else {
    await sizes('welcome');
    await upload('Night bus');
    await sizes('session');
    await tap('Lyrics');
    await page.waitForSelector('textarea');
    await page.type('textarea', 'Last ride through the city\nWe let the night run long\nStreetlights on the ceiling\nAlmost home by dawn');
    await sizes('lyrics');
    await tap('Record vocals');
    await sleep(1200);
    await sizes('ready');
    await tap('Start recording');
    await shot('count');
    await sleep(3000);
    await shot('live');
    await tap('Stop recording');
    await see('Take 1 saved');
    await shot('saved');
    await tap('Mix it');
    await see('Compare masters');
    await sleep(1800);
    await sizes('mix');
    await tap('Play');
    await sleep(600);
    await tap('Takes');
    await shot('takes');
    await tap('Pause');
    await tap('Share');
    await see('Share clip');
    await shot('share');
    await tap('Share clip');
    await see('Snippet');
    await shot('clip');
    await page.goBack();
    await sleep(900);
    await page.goBack();
    await sleep(800);
    await tap('Library');
    await see('Night bus');
    await sizes('library');
    await tap('Play Night bus');
    await sleep(1000);
    await shot('preview');
    await tap('Pause Night bus');
    await page.type('[aria-label="Search Library"]', 'ceiling');
    await see('Streetlights on');
    await shot('match');
    await tap('Clear search');
    await tap('Settings');
    await shot('settings');
  }
} catch (e) {
  console.error(await page.evaluate(() => document.body.innerText.slice(0, 900)));
  await shot('failed');
  throw e;
} finally {
  await browser.close();
}
assert.deepEqual(errors, []);

import { detectKey, detectTempo, measureVoice, strongestStretch, tonalBalance } from '../src/dsp/analysis';
import { biquad, filter, finalise, integratedLufs, limit, peakOf, reduceNoise, toDb, trimRange, truePeakDb, wavePeaks, rmsDb } from '../src/dsp/core';
import { TEST_BEAT, makeTestBeat } from './fixtures/beat';
import { duck } from '../src/dsp/effects';
import { m4aTags } from '../src/dsp/tags';
import { encodeWav, parseWav } from '../src/dsp/wav';
import { analyseClaps, analyseClicks, analyseTaps, makeClickTrain, TAPS, tapTrainSeconds } from '../src/dsp/latency';

let failed = 0;
function check(name: string, ok: boolean, detail: string) {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`);
}
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const sine = (freq: number, amp: number, seconds: number, sr: number) => {
  const x = new Float32Array(Math.round(seconds * sr));
  for (let i = 0; i < x.length; i++) x[i] = amp * Math.sin((2 * Math.PI * freq * i) / sr);
  return x;
};

const sr = 48000;
// EBU reference: a 1 kHz sine at −23 dBFS in both channels reads −23 LUFS.
const ref = sine(1000, Math.pow(10, -23 / 20), 10, sr);
const l = integratedLufs([ref, ref.slice()], sr);
check('LUFS reference tone', near(l, -23, 0.2), `${l.toFixed(2)} LUFS (want −23)`);
check('true peak of a sine', near(truePeakDb([sine(997, 0.5, 1, sr)]), -6.02, 0.2), `${truePeakDb([sine(997, 0.5, 1, sr)]).toFixed(2)} dB (want −6.02)`);

const t0 = Date.now();
const [L, R] = makeTestBeat();
check('test beat length', near(L.length / TEST_BEAT.sampleRate, (240 / TEST_BEAT.bpm) * TEST_BEAT.bars, 0.01), `${(L.length / TEST_BEAT.sampleRate).toFixed(2)} s, built in ${Date.now() - t0} ms`);
check('test beat peak', near(toDb(peakOf([L, R])), -3, 0.1), `${toDb(peakOf([L, R])).toFixed(2)} dB`);

const t1 = Date.now();
const tempo = detectTempo([L, R], TEST_BEAT.sampleRate);
check('tempo', !!tempo && near(tempo.bpm, TEST_BEAT.bpm, 0.15), `${tempo?.bpm.toFixed(2)} BPM in ${Date.now() - t1} ms (want ${TEST_BEAT.bpm}), confidence ${tempo?.confidence.toFixed(2)}`);
const t2 = Date.now();
const key = detectKey([L, R], TEST_BEAT.sampleRate);
check('key', key?.name === TEST_BEAT.key, `${key?.name} in ${Date.now() - t2} ms (want ${TEST_BEAT.key}), confidence ${key?.confidence.toFixed(2)}`);

// Tempo at a few other speeds, using a bare click-and-kick pattern.
for (const bpm of [74, 86.5, 120, 140]) {
  const beat = 60 / bpm, rate = 44100;
  const x = new Float32Array(Math.round(rate * beat * 64));
  for (let b = 0; b < 64; b++) {
    const at = Math.round(b * beat * rate);
    for (let i = 0; i < 4000 && at + i < x.length; i++) x[at + i] += Math.sin((2 * Math.PI * (b % 2 ? 190 : 60) * i) / rate) * Math.exp(-i / 700) * 0.8;
    const off = Math.round((b + 0.5) * beat * rate);
    for (let i = 0; i < 800 && off + i < x.length; i++) x[off + i] += (((i * 7919) % 13) / 13 - 0.5) * Math.exp(-i / 150) * 0.3;
  }
  const got = detectTempo([x], rate);
  check(`tempo ${bpm}`, !!got && near(got.bpm, bpm, 0.2), `${got?.bpm.toFixed(2)} BPM`);
}

// Limiter: nothing may exceed the ceiling, and quiet material is left alone.
const hot = [L.map((v) => v * 4), R.map((v) => v * 4)];
const red = limit(hot, TEST_BEAT.sampleRate, -1, 80);
check('limiter ceiling', toDb(peakOf(hot)) <= -1 + 0.01, `peak ${toDb(peakOf(hot)).toFixed(2)} dB, reduction ${red.toFixed(1)} dB`);
const quiet = [L.map((v) => v * 0.2)];
const before = peakOf(quiet);
limit(quiet, TEST_BEAT.sampleRate, -1, 80);
check('limiter leaves quiet audio', near(peakOf(quiet), before, 1e-6), 'unchanged');

for (const target of [-14, -9]) {
  const mix = [L.slice(), R.slice()];
  const t = Date.now();
  const out = finalise(mix, TEST_BEAT.sampleRate, target, -1, 80);
  check(`master to ${target} LUFS`, near(out.lufs, target, 0.6) && out.truePeakDb <= -0.95, `${out.lufs.toFixed(2)} LUFS, true peak ${out.truePeakDb.toFixed(2)} dB, gain ${out.gainDb.toFixed(1)} dB, reduction ${out.reductionDb.toFixed(1)} dB, ${Date.now() - t} ms`);
}

// Trim: half a second of silence either side of the beat.
const pad = Math.round(TEST_BEAT.sampleRate * 0.5);
const padded = new Float32Array(L.length + pad * 2);
padded.set(L, pad);
const range = trimRange([padded], TEST_BEAT.sampleRate);
check('trim silence', near(range.start / TEST_BEAT.sampleRate, 0.48, 0.02) && range.end <= padded.length, `start ${(range.start / TEST_BEAT.sampleRate).toFixed(3)} s, end ${(range.end / TEST_BEAT.sampleRate).toFixed(2)} s of ${(padded.length / TEST_BEAT.sampleRate).toFixed(2)} s`);
check('trim all silence', trimRange([new Float32Array(1000)], 44100).end === 0, 'empty');

// A fake vocal: bursts of tone over steady hiss.
const voice = new Float32Array(sr * 8);
for (let i = 0; i < voice.length; i++) {
  const on = Math.floor(i / (sr * 0.5)) % 2 === 0;
  voice[i] = (((i * 16807) % 2147483647) / 2147483647 - 0.5) * 0.01 + (on ? 0.3 * Math.sin((2 * Math.PI * 220 * i) / sr) : 0);
}
const gapBefore = rmsDb([voice.subarray(sr * 0.75, sr * 0.95)]);
const cleaned = [voice.slice()];
const threshold = reduceNoise(cleaned, sr);
const gapAfter = rmsDb([cleaned[0].subarray(sr * 0.75, sr * 0.95)]);
const bodyAfter = rmsDb([cleaned[0].subarray(sr * 1.1, sr * 1.4)]);
check('noise reduction', gapAfter < gapBefore - 6 && near(bodyAfter, rmsDb([voice.subarray(sr * 1.1, sr * 1.4)]), 0.5), `gaps ${gapBefore.toFixed(1)} → ${gapAfter.toFixed(1)} dB, voice ${bodyAfter.toFixed(1)} dB, threshold ${threshold.toFixed(1)} dB`);
const stats = measureVoice([voice], sr);
check('voice stats', near(stats.bodyDb, -13.5, 1.5) && near(stats.activity, 0.5, 0.1), `body ${stats.bodyDb.toFixed(1)} dB, activity ${stats.activity.toFixed(2)}, sibilance ${stats.sibilanceDb.toFixed(1)} dB`);

const bal = tonalBalance([L, R], TEST_BEAT.sampleRate);
check('tonal balance', bal.low > bal.high, `low ${bal.low.toFixed(1)}, mid ${bal.mid.toFixed(1)}, high ${bal.high.toFixed(1)} dB`);

const quietThenLoud = new Float32Array(sr * 30);
for (let i = sr * 12; i < sr * 22; i++) quietThenLoud[i] = 0.5 * Math.sin((2 * Math.PI * 300 * i) / sr);
check('strongest stretch', near(strongestStretch([quietThenLoud], sr, 10, 1), 12, 0.01), `${strongestStretch([quietThenLoud], sr, 10, 1)} s (want 12)`);

const peaks = wavePeaks([L, R], 59);
check('wave peaks', peaks.length === 59 && Math.max(...peaks) === 1, `${peaks.length} bins`);
const wav = new DataView(encodeWav([L, R], TEST_BEAT.sampleRate, 24));
check('wav header', wav.getUint32(40, true) === L.length * 6 && wav.getUint16(34, true) === 24, `${wav.byteLength} bytes`);

const back = parseWav(encodeWav([L, R], TEST_BEAT.sampleRate, 24));
let worst = 0;
if (back) for (let i = 0; i < L.length; i += 97) worst = Math.max(worst, Math.abs(back.channels[0][i] - L[i]), Math.abs(back.channels[1][i] - R[i]));
check('wav round trip', !!back && back.sampleRate === TEST_BEAT.sampleRate && back.channels.length === 2 && back.channels[0].length === L.length && worst < 1e-6, `worst error ${worst.toExponential(1)}`);
// Tags follow the audio: the audio is where it was, the file's stated length covers the tags, and it still reads back.
{
  const odd = [new Float32Array(3).fill(0.25)];
  const tagged = encodeWav(odd, 44100, 24, { title: 'Night bus', artist: 'Mina Cole', producer: 'Jay Oh', comment: 'Credits: Mina Cole (Performer, 50%)' });
  const view = new DataView(tagged);
  const bytes = new Uint8Array(tagged);
  const said = new TextDecoder().decode(bytes.subarray(44 + 9));
  check('wav tags sit after the audio, on an even byte', view.getUint32(40, true) === 9 && said.startsWith('\0LISTINFO'.slice(0, 5)) && view.getUint32(4, true) === tagged.byteLength - 8 && tagged.byteLength % 2 === 0, `${tagged.byteLength} bytes`);
  check('and name the song, the artist and the producer', said.includes('INAM') && said.includes('Night bus') && said.includes('IART') && said.includes('Mina Cole') && said.includes('Produced by Jay Oh.') && said.includes('50%'), '');
  check('a tagged wav still reads back', parseWav(tagged)?.channels[0].length === 3, '');
  check('a wav with nothing to say is as it was', encodeWav(odd, 44100, 24, {}).byteLength === 44 + 9, '');
  const udta = m4aTags({ title: 'Night bus', artist: 'Mina Cole', producer: 'Jay Oh' });
  const text = udta ? new TextDecoder('latin1').decode(udta) : '';
  check('m4a tags are one box as long as it says', !!udta && new DataView(udta.buffer).getUint32(0) === udta.length && text.slice(4, 8) === 'udta' && text.includes('\u00a9nam') && text.includes('\u00a9ART') && text.includes('PRODUCER') && text.includes('Jay Oh'), '');
  check('and there are none when there is nothing to say', m4aTags({}) === null, '');
}
check('wav rejects junk', parseWav(new ArrayBuffer(100)) === null, 'null');

// Latency: the click train delayed by 37.5 ms with some hiss should measure 37.5 ms.
const train = makeClickTrain(48000);
const delayFrames = Math.round(0.0375 * 48000);
const heard = new Float32Array(train.length + delayFrames);
for (let i = 0; i < train.length; i++) heard[i + delayFrames] = train[i] * 0.2;
for (let i = 0; i < heard.length; i++) heard[i] += (((i * 48271) % 2147483647) / 2147483647 - 0.5) * 0.002;
const lat = analyseClicks(heard, 48000);
check('latency test', lat.detected === 6 && lat.medianMs !== null && near(lat.medianMs, 37.5, 0.3), `${lat.medianMs?.toFixed(2)} ms from ${lat.detected} clicks`);
check('latency test in silence', analyseClicks(new Float32Array(train.length), 48000).medianMs === null, 'not detected');

// Beats made along to clicks every 600 ms, heard 180 ms late, with a wandering hand and one wild beat.
const clicksAt = Array.from({ length: TAPS.count }, (_, k) => 5000 + k * TAPS.spacing * 1000);
const wander = [260, -18, 12, -25, 20, 4, -9, 15];
const tapped = analyseTaps(clicksAt, clicksAt.map((t, k) => t + 180 + wander[k]));
check('tap-along timing', tapped.matched === 8 && tapped.medianMs !== null && near(tapped.medianMs, 180, 15), `${tapped.medianMs?.toFixed(0)} ms from ${tapped.matched} taps`);
check('tap-along with too few taps', analyseTaps(clicksAt, [clicksAt[0] + 180, clicksAt[3] + 170]).medianMs === null, 'not used');
check('tap-along with random taps', analyseTaps(clicksAt, clicksAt.map((t, k) => t + [20, 380, 150, 460, 60, 300, 410, 110][k])).medianMs === null, 'not used');

// Clapping along through earbuds: the mic hears no clicks, only claps that sit 230 ms after them, over room noise.
const room = new Float32Array(Math.round(tapTrainSeconds * 48000));
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
for (let i = 0; i < room.length; i++) room[i] = 0.004 * rand();
const sway = [35, -12, 8, -20, 15, 0, -6, 10];
for (let k = 0; k < TAPS.count; k++) {
  const start = Math.round((TAPS.first + TAPS.spacing * k + 0.23 + sway[k] / 1000) * 48000);
  for (let i = 0; i < 2400; i++) room[start + i] += 0.5 * Math.exp(-i / 500) * rand();
}
const clapped = analyseClaps(room, 48000);
check('clap-along timing', clapped.matched === 8 && clapped.medianMs !== null && near(clapped.medianMs, 230, 15), `${clapped.medianMs?.toFixed(0)} ms from ${clapped.matched} claps`);
check('clap-along in a quiet room', analyseClaps(room.map((_, i) => 0.004 * Math.sin(i)), 48000).medianMs === null, 'not used');

// Ducking: the beat's voice range goes down while the vocal sings and is left exactly as it was between phrases.
{
  const n = sr * 2;
  const beatL = new Float32Array(n), beatR = new Float32Array(n), key = new Float32Array(n);
  let s2 = 11;
  const noise = () => ((s2 = (s2 * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < n; i++) { beatL[i] = 0.2 * noise(); beatR[i] = 0.2 * noise(); }
  // The vocal sings for the first half second only.
  for (let i = 0; i < sr * 0.5; i++) key[i] = 0.3 * Math.sin((2 * Math.PI * 220 * i) / sr);
  const original = [beatL.slice(), beatR.slice()];
  const cut = duck([beatL, beatR], key, toDb(0.3 / Math.SQRT2), sr, 4);
  // Measured in a narrow band at the middle of the dip, where all of it should be heard.
  const narrow = (x: Float32Array) => { const hp = biquad('highpass', 1800, sr), lp = biquad('lowpass', 2200, sr); return [filter(filter(filter(filter(x, hp), hp), lp), lp)]; };
  const drop = rmsDb(narrow(original[0].subarray(sr * 0.1, sr * 0.45))) - rmsDb(narrow(beatL.subarray(sr * 0.1, sr * 0.45)));
  let untouched = true;
  for (let i = Math.round(sr * 1.6); i < n; i++) if (beatL[i] !== original[0][i] || beatR[i] !== original[1][i]) { untouched = false; break; }
  check('ducking makes room while singing', cut > 3.4 && cut <= 4 && near(drop, cut, 0.5), `cut ${cut.toFixed(1)} dB, beat ${drop.toFixed(1)} dB lower around 2 kHz`);
  check('ducking lets the beat back between phrases', untouched, untouched ? 'beat unchanged a second after the vocal stops' : 'beat still changed');
  check('ducking with no vocal does nothing', duck([original[0].slice()], new Float32Array(n), -180, sr, 4) === 0, 'no cut');
}

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);

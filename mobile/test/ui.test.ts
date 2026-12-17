// The rules behind how controls feel and read aloud: when a haptic fires, and what is spoken.
import { pastThreshold, reachedDetent } from '../src/ui/feel';
import { actionDir, percentText, positionText, stepFraction, stepFrequency, stepValue, stretchText } from '../src/ui/spoken';
import { GearSignal } from '../src/engine/gearSignal';
import { gearChannels, gearFallback } from '../src/engine/gear';
import { db } from '../src/ui/theme';
import { barLabel, barLines, leastSection, nudgeSection, sectionAt, snapSection, type Range } from '../src/ui/section';

let failed = 0;
const assert = {
  equal<T>(got: T, want: T) {
    if (got !== want) throw new Error(`got ${String(got)}, wanted ${String(want)}`);
  },
};
function test(name: string, run: () => void) {
  try {
    run();
    console.log(`ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

// 120 BPM: a beat every half second and a bar every two, so the sums below are exact.
const near = (got: Range, want: Range) => {
  if (Math.abs(got[0] - want[0]) > 1e-6 || Math.abs(got[1] - want[1]) > 1e-6) throw new Error(`got ${got.join('–')}, wanted ${want.join('–')}`);
};
test('a new section starts on the bar under the playhead and runs four bars', () => {
  near(sectionAt(5.3, 60, 120), [4, 12]);
  near(sectionAt(4, 60, 120), [4, 12]);
  near(sectionAt(0.4, 60, 120), [0, 8]);
});
test('near the end it stops at the end of the track, and starts a bar sooner when the last bar has no room', () => {
  near(sectionAt(55, 60, 120), [54, 60]);
  near(sectionAt(20.5, 20.6, 120), [18, 20.6]);
});
test('at a tempo that is not a round number the start is still a whole number of bars', () => {
  const bar = 240 / 92;
  near(sectionAt(bar * 3 + 0.01, 60, 92), [bar * 3, bar * 7]);
  near(sectionAt(bar * 3 - 0.01, 60, 92), [bar * 2, bar * 6]);
});
test('an edge moves one beat at a time and stays on the beat', () => {
  near(nudgeSection([4, 12], 0, 1, 60, 120), [4.5, 12]);
  near(nudgeSection([4, 12], 0, -1, 60, 120), [3.5, 12]);
  near(nudgeSection([4, 12], 1, 1, 60, 120), [4, 12.5]);
  near(nudgeSection([4, 12], 1, -1, 60, 120), [4, 11.5]);
});
test('an end resting on the end of the track goes back to the last beat, then forward to the end again', () => {
  near(nudgeSection([18, 20.6], 1, -1, 20.6, 120), [18, 20.5]);
  near(nudgeSection([18, 20.5], 1, 1, 20.6, 120), [18, 20.6]);
  near(nudgeSection([18, 20.6], 1, 1, 20.6, 120), [18, 20.6]);
});
test('the edges stop at the start of the track and a second apart, in whole beats', () => {
  near(nudgeSection([0, 8], 0, -1, 60, 120), [0, 8]);
  near(nudgeSection([7, 8], 0, 1, 60, 120), [7, 8]);
  near(nudgeSection([7, 8], 1, -1, 60, 120), [7, 8]);
  assert.equal(Math.abs(leastSection(60, 92) - (60 / 92) * 2) < 1e-9, true);
});
test('a dragged edge lands on the nearest beat, or on the end of the track when that is nearer', () => {
  near(snapSection([4, 12], [5.2, 12], 60, 120), [5, 12]);
  near(snapSection([4, 12], [4, 9.8], 60, 120), [4, 10]);
  near(snapSection([4, 12], [11.9, 12], 60, 120), [11, 12]);
  near(snapSection([4, 12], [4, 20.58], 20.6, 120), [4, 20.6]);
  near(snapSection([4, 12], [4, 20.3], 20.6, 120), [4, 20.5]);
});
test('without a tempo a section is ten seconds and its edges move in half seconds, as before', () => {
  near(sectionAt(5.3, 60, null), [5.3, 15.3]);
  near(sectionAt(59.8, 60, null), [59, 60]);
  near(nudgeSection([5.3, 15.3], 0, 1, 60, null), [5.8, 15.3]);
  near(nudgeSection([5.3, 6.3], 1, -1, 60, null), [5.3, 6.3]);
  near(snapSection([5.3, 15.3], [6.1, 15.3], 60, null), [6.1, 15.3]);
});
test('the lines behind the track fall on the bars, thinning out before they crowd', () => {
  // 20 seconds at 120 BPM is ten bars: at 400 points every bar has a line, 40 points apart.
  const short = barLines(20, 120, 400)!;
  assert.equal(short.length, 11);
  assert.equal(short[1].at, 0.1);
  assert.equal(short.filter((l) => l.strong).length, 3);
  // Three minutes is ninety bars, 3.6 points apart at 320: every fourth bar is drawn, 14.2 points apart.
  const long = barLines(180, 120, 320)!;
  assert.equal(Math.abs(long[1].at - 8 / 180) < 1e-9, true);
  assert.equal(long[4].strong && !long[1].strong, true);
  // A track that ends between bars has no line at its end.
  assert.equal(barLines(21, 120, 400)!.at(-1)!.at < 1, true);
  assert.equal(barLines(20, null, 400), null);
});
test('an edge says which bar and beat it is on', () => {
  assert.equal(barLabel(0, 120), 'Bar 1');
  assert.equal(barLabel(4, 120), 'Bar 3');
  assert.equal(barLabel(5, 120), 'Bar 3.3');
  assert.equal(barLabel(20.6, 120), null);
  assert.equal(barLabel(4, null), null);
});

test('the system interface stays selected regardless of brand, with any interface available as a mic fallback', () => {
  const mic = {deviceId: 'mic', label: 'Built-in Microphone'};
  const line = {deviceId: 'line', label: 'Studio AD 8'};
  const sampler = {deviceId: 'pads', label: 'MPC Sample'};
  assert.equal(gearFallback(line.label, [sampler, line]), undefined);
  assert.equal(gearFallback(mic.label, [mic, line, sampler]), line);
  assert.equal(gearFallback(mic.label, [mic]), undefined);
});

test('gear routing preserves stereo and centers the selected mono input without mixing in the other side', () => {
  const left = Float32Array.of(0, 1);
  const right = Float32Array.of(0.5, 0);
  const stereo = gearChannels(left, right, 'Stereo');
  assert.equal(stereo.l, left);
  assert.equal(stereo.r, right);
  for (const mode of ['Left', 'Right'] as const) {
    const routed = gearChannels(left, right, mode);
    assert.equal(routed.l, mode === 'Right' ? right : left);
    assert.equal(routed.r, routed.l);
  }
});

test('gear art follows bass, mids and treble even when stereo channels are out of phase', () => {
  const signal = new GearSignal();
  for (const [band, frequency] of [55, 750, 8500].entries()) {
    const tone = Float32Array.from({ length: 2048 }, (_, i) => 0.1 * Math.sin(2 * Math.PI * i * frequency / 48000));
    const original = tone.slice();
    signal.push(tone, tone.map((sample) => -sample), 0.1, 48000, band * 200);
    assert.equal(signal.levels.indexOf(Math.max(...signal.levels)), band);
    assert.equal(tone.every((sample, i) => sample === original[i]), true);
  }
});

test('gear art ignores the unused channel and silence, and retriggers on a fresh hit', () => {
  const tone = new Float32Array(2048).fill(0.25);
  const quiet = new Float32Array(2048).fill(0.001);
  const signal = new GearSignal();
  const { l, r } = gearChannels(tone, quiet, 'Right');
  signal.push(l, r, 0.001, 44100, 0);
  assert.equal(Math.max(...signal.levels), 0);
  assert.equal(signal.hits[0], 0);
  signal.push(tone, tone, 0.25, 44100, 50);
  signal.push(tone, tone, 0.25, 44100, 250);
  assert.equal(signal.hits[0], 1);
  assert.equal(signal.history.at(-1), 0.5);
  for (let i = 0; i < 48; i++) signal.push(quiet, quiet, 0.001, 44100, 300 + i * 46);
  assert.equal(Math.max(...signal.history), 0);
  signal.push(tone, tone, 0.25, 44100, 2600);
  assert.equal(signal.hits[0], 2);
});

test('a slider is felt when it arrives at its resting point', () => {
  assert.equal(reachedDetent(1.5, 0, [0]), true);
  assert.equal(reachedDetent(-0.5, 0, [0]), true);
});
test('and when a fast drag passes straight through it', () => {
  assert.equal(reachedDetent(-2, 3, [0]), true);
  assert.equal(reachedDetent(3, -2, [0]), true);
});
test('but not when it leaves it, sits on it, or moves elsewhere', () => {
  assert.equal(reachedDetent(0, 0.5, [0]), false);
  assert.equal(reachedDetent(0, 0, [0]), false);
  assert.equal(reachedDetent(2, 3, [0]), false);
  assert.equal(reachedDetent(2, 3, []), false);
});
test('a drag across a control is felt once, not on every move', () => {
  const path = [-6, -4.5, -3, -1.5, 0, 1.5, 3, 4.5, 6];
  let felt = 0;
  for (let i = 1; i < path.length; i++) if (reachedDetent(path[i - 1], path[i], [0])) felt++;
  assert.equal(felt, 1);
});
test('a swiped row is past its threshold once pulled beyond it', () => {
  assert.equal(pastThreshold(false, -40, -46), false);
  assert.equal(pastThreshold(false, -47, -46), true);
});
test('and a finger resting on the line does not flip it back and forth', () => {
  let past = false;
  let flips = 0;
  for (const x of [-44, -47, -45, -47, -44, -48, -45]) {
    const next = pastThreshold(past, x, -46);
    if (next !== past) flips++;
    past = next;
  }
  assert.equal(flips, 1);
  assert.equal(pastThreshold(true, -30, -46), false);
});

test('levels are spoken in dB with a real minus sign', () => {
  assert.equal(db(-3.5, 1), '−3.5 dB');
  assert.equal(db(2, 1), '+2.0 dB');
  assert.equal(db(0, 1), '0.0 dB');
});
test('a place in a track is spoken as a time, not a percentage', () => {
  assert.equal(positionText(42, 190), '0:42 of 3:10');
  assert.equal(positionText(500, 190), '3:10 of 3:10');
  assert.equal(stretchText(30, 20), '0:30 to 0:50');
  assert.equal(percentText(0.416), '42 percent');
});
test('one flick moves a seek bar a twentieth of the track and stops at the ends', () => {
  assert.equal(stepFraction(0.5, 1), 0.55);
  assert.equal(stepFraction(0.5, -1), 0.45);
  assert.equal(stepFraction(0.98, 1), 1);
  assert.equal(stepFraction(0.02, -1), 0);
});
test('one flick moves an EQ point half a dB, within ±12', () => {
  assert.equal(stepValue(-3.5, 1, 0.5, -12, 12), -3);
  assert.equal(stepValue(-3.5, -1, 0.5, -12, 12), -4);
  assert.equal(stepValue(12, 1, 0.5, -12, 12), 12);
});
test('and its frequency a third of an octave, within hearing', () => {
  assert.equal(stepFrequency(1000, 1), 1260);
  assert.equal(stepFrequency(1000, -1), 794);
  assert.equal(stepFrequency(19000, 1), 20000);
  assert.equal(stepFrequency(21, -1), 20);
});
test('only the system\'s increment and decrement move a control', () => {
  assert.equal(actionDir('increment'), 1);
  assert.equal(actionDir('decrement'), -1);
  assert.equal(actionDir('activate'), 0);
});

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
if (failed) process.exit(1);

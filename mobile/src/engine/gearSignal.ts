import { SIGNAL_THRESHOLD } from './gear';

// The artwork only needs energy and timing. Never retain or alter the input buffers.
// Two low-pass filters split the signal into three broad bands for the lights.
export function bandLevels(samples: Float32Array, rate: number) {
  const bass = 1 - Math.exp((-2 * Math.PI * 180) / rate);
  const body = 1 - Math.exp((-2 * Math.PI * 2400) / rate);
  let low = 0,
    mid = 0,
    a = 0,
    b = 0,
    c = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    low += bass * (x - low);
    mid += body * (x - mid);
    a += low * low;
    b += (mid - low) ** 2;
    c += (x - mid) ** 2;
  }
  return [a, b, c].map((power) => Math.sqrt(power / samples.length));
}

export class GearSignal {
  readonly history = new Array<number>(48).fill(0);
  readonly levels = [0, 0, 0];
  readonly hits = [0, 0, 0];
  private previous = [0, 0, 0];
  private lastHit = [-Infinity, -Infinity, -Infinity];
  lastBlock = -Infinity;

  push(l: Float32Array, r: Float32Array, peak: number, rate: number, now: number) {
    const audible = peak > SIGNAL_THRESHOLD;
    const left = audible ? bandLevels(l, rate) : [0, 0, 0];
    const right = audible && l !== r ? bandLevels(r, rate) : left;
    this.history.shift();
    this.history.push(audible ? Math.min(1, Math.sqrt(peak)) : 0);
    this.lastBlock = now;
    for (let i = 0; i < 3; i++) {
      // Measure channels separately so out-of-phase stereo cannot cancel the animation.
      const rms = Math.max(left[i], right[i]);
      this.levels[i] = Math.min(1, Math.sqrt(rms * [5, 8, 14][i]));
      if (rms > Math.max(0.002, this.previous[i] * 1.55) && now - this.lastHit[i] > 130) {
        this.hits[i]++;
        this.lastHit[i] = now;
      }
      this.previous[i] = Math.max(rms, this.previous[i] * 0.68);
    }
  }
}

// Only analyse while a visible, motion-enabled print is listening.
let active: GearSignal | undefined;
export function followGear(signal: GearSignal) {
  active = signal;
  return () => {
    if (active === signal) active = undefined;
  };
}

export function measureGear(l: Float32Array, r: Float32Array, peak: number, rate: number) {
  active?.push(l, r, peak, rate, performance.now());
}

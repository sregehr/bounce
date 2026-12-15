import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { followGear, GearSignal } from '@/engine/gearSignal';
import { useReduceMotion } from './motion';
import { C } from './theme';

type Print = 'sample' | 'sp' | 'live' | 'umc';
const lime = C.accent;
const ink = '#100e0b';
const paper = '#fff6de';

// Coordinates are in the original prints' 1254-square space. The ink stays fixed.
// Only the ribbons, lamps and scopes are drawn on this transparent layer.
const displays = {
  sample: 'matrix(386 -71 20 110 346 258)',
  sp: 'matrix(216 48 10 49 227 272)',
  live: 'matrix(376 -79 45 208 619 426)',
};

function scope(peaks: number[], print: keyof typeof displays) {
  let trace = '';
  for (let i = 0; i < peaks.length; i++) {
    const height = Math.max(1, Math.round(peaks[i] * 44));
    trace += 'M' + (i * 10 + 5) + ' ' + (50 - height) + 'v' + height * 2;
  }
  return (
    <G transform={displays[print]}>
      <G transform="scale(0.00208333 0.01)">
        <Rect width={480} height={100} fill={lime} />
        <Path d={trace} stroke={ink} strokeWidth={8} />
      </G>
    </G>
  );
}

// Bass hits land on the bottom row, midrange in the middle, highs at the top.
const pads = [
  [12, 15, 14, 13],
  [5, 10, 7, 8, 6, 9, 4, 11],
  [1, 3, 0, 2],
];
const keys = [
  [0, 1],
  [2, 4, 3],
  [5, 7, 6],
];
const spKeys = [
  [338, 895, 96],
  [459, 897, 90],
  [570, 900, 84],
  [675, 903, 79],
  [774, 904, 75],
  [868, 907, 70],
  [955, 909, 65],
  [1035, 911, 61],
];
const sockets = [
  [159, 670, 96],
  [373, 712, 87],
  [572, 749, 80],
  [757, 774, 74],
];

function lights(print: Print, levels: number[], hits: number[], decay: number[]) {
  if (print === 'umc') {
    const strength = [levels[0], levels[1], levels[2], Math.max(...levels)];
    return sockets.map(([x, y, r], i) => (
      <G key={x} opacity={strength[i]}>
        <Circle cx={x} cy={y} r={r + strength[i] * 13} stroke={lime} strokeWidth={4} fill="none" />
        <Circle
          cx={x}
          cy={y}
          r={r * 0.86}
          stroke={lime}
          strokeWidth={10}
          fill="none"
          strokeDasharray={[r * 5.4 * strength[i], r * 6]}
          transform={`rotate(125 ${x} ${y})`}
        />
      </G>
    ));
  }
  const sp = print === 'sp';
  const sample = print === 'sample';
  return hits.map((hit, band) => {
    const group = (sp ? keys : pads)[band];
    const index = group[(hit - 1) % group.length];
    const power = Math.max(decay[band], 0.64 * levels[band]);
    if (!hit || power < 0.02) return null;
    if (sp) {
      const [x, y, w] = spKeys[index];
      return <Path key={band} d={`M${x} ${y}h${w}l30 ${984 - y}h-${w}Z`} fill={lime} opacity={power} />;
    }
    const bright = (sample ? [2, 4, 11, 13] : [2, 4, 10, 15]).includes(index);
    const color = bright ? (sample ? paper : ink) : lime;
    const side = sample ? 103 : 94;
    return (
      <G key={band} transform={sample ? 'matrix(1 -.134 .16 1 315 549)' : 'matrix(1 -.21 .2 1 141 501)'}>
        <Rect
          x={(index % 4) * (sample ? 123 : 112)}
          y={Math.floor(index / 4) * (sample ? 126 : 117)}
          width={side}
          height={side}
          rx={6}
          fill={color}
          stroke={color}
          strokeWidth={5}
          opacity={power}
        />
      </G>
    );
  });
}

function ribbons(print: Print, phase: number, levels: number[]) {
  const [bass, mid, high] = levels;
  const y = { sample: 1110, sp: 1050, live: 1110, umc: 1100 }[print];
  let path = '';
  for (let i = -4; i <= 4; i++) {
    const a = Math.sin(phase + i * 0.21) * (74 + bass * 126);
    const b = Math.cos(phase * 1.2 + i * 0.31) * (68 + mid * 125);
    const c = Math.sin(phase * 1.55 + i * 0.38) * (50 + high * 155);
    path += `M-5 ${y + i * 17 + a}C340 ${y - 175 + b} 340 ${y + 135 + c} 627 ${y + i * 11 + b}S970 ${y - 115 + a} 1260 ${y + i * 19 + c}`;
  }
  return path;
}

function MotionLayer({ print, live }: { print: Print; live: boolean }) {
  const [frame, draw] = useState(() => ({
    phase: 0,
    levels: [0, 0, 0],
    hits: [0, 0, 0],
    decay: [0, 0, 0],
    peaks: new Array<number>(48).fill(0),
  }));
  useEffect(() => {
    const signal = new GearSignal();
    const hits = [0, 0, 0],
      decay = [0, 0, 0],
      levels = [0, 0, 0];
    let id = 0,
      last = 0,
      phase = 0;
    let stop: (() => void) | undefined;
    const tick = (now: number) => {
      id = requestAnimationFrame(tick);
      if (now - last < 1000 / 30 - 1) return;
      const dt = Math.min(0.08, (now - last) / 1000);
      last = now;
      const fresh = performance.now() - signal.lastBlock < 180;
      for (let i = 0; i < 3; i++) {
        const target = fresh ? signal.levels[i] : 0;
        levels[i] += (target - levels[i]) * (1 - Math.exp(-dt * (target > levels[i] ? 36 : 8)));
        decay[i] = fresh && hits[i] !== signal.hits[i] ? 1 : decay[i] * Math.exp(-dt * 6);
        hits[i] = signal.hits[i];
      }
      phase += dt * (0.72 + levels[0] * 2.2);
      draw({
        phase,
        levels: levels.slice(),
        hits: hits.slice(),
        decay: decay.slice(),
        peaks: fresh ? signal.history.slice() : new Array<number>(48).fill(0),
      });
    };
    const run = (active: boolean) => {
      stop?.();
      cancelAnimationFrame(id);
      if (active) {
        if (live) stop = followGear(signal);
        id = requestAnimationFrame(tick);
      }
    };
    const sub = AppState.addEventListener('change', (state) => run(state === 'active'));
    run(AppState.currentState === 'active');
    return () => {
      sub.remove();
      run(false);
    };
  }, [live]);

  const { phase, levels, hits, decay, peaks } = frame;
  const power = Math.max(...levels);
  const step = (hits[0] + hits[1] + hits[2]) % 16;
  return (
    <View pointerEvents="none" aria-hidden style={StyleSheet.absoluteFill} testID="gear-motion">
      <Svg width="100%" height="100%" viewBox="0 0 1254 1254">
        {live && print !== 'umc' && scope(peaks, print)}
        {live && lights(print, levels, hits, decay)}
        {live && print === 'live' && power > 0.02 && (
          <G transform="matrix(1 -.21 .2 1 71 435)" opacity={Math.min(1, power * 2)}>
            <Rect x={step * 64.7} y={0} width={44} height={33} rx={3} fill={lime} />
            <Rect x={step * 64.7 + 3} y={11} width={38} height={10} fill={ink} />
          </G>
        )}
        <Path d={ribbons(print, phase, levels)} stroke={lime} fill="none" strokeWidth={3 + power * 2} opacity={0.56 + power * 0.41} />
      </Svg>
    </View>
  );
}

export function GearMotion({ print, live }: { print: Print; live: boolean }) {
  const still = useReduceMotion();
  const focused = useIsFocused();
  return focused && !still ? <MotionLayer print={print} live={live} /> : null;
}

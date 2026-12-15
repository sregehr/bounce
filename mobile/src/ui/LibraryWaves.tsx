import { useEffect, useId, useState } from 'react';
import { AppState, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useReduceMotion } from './motion';
import { C } from './theme';

// Two ribbons on each edge. Varying the phase across the strands makes them
// gather into bright crests, then fan out, as in the WAVFWD sleeve artwork.
function ribbons(width: number, height: number, time: number) {
  const paths = ['', '', '', ''];
  const count = width < 640 ? 24 : 34;
  const dx = width / 6;
  const controls = Array.from({ length: 6 }, (_, i) => ((i + 2 / 3) * dx).toFixed(1));
  const ends = Array.from({ length: 6 }, (_, i) => ((i + 1) * dx).toFixed(1));
  const amplitude = Math.min(height * 0.12, width * 0.18);
  for (let band = 0; band < 4; band++) {
    const bottom = band >= 2;
    const outer = band === 0 || band === 3;
    const edge = outer ? 0.065 : 0.26;
    const base = height * (bottom ? 1 - edge : edge);
    const phase = band * 2.1 + time * (bottom ? -0.29 : 0.35);
    for (let i = 0; i < count; i++) {
      const strand = i / (count - 1) - 0.5;
      const tier = Math.floor(Math.abs(strand) * 7);
      const y = (x: number) => {
        const wave = Math.sin(5.4 * x + phase + strand * 2.8);
        const ripple = Math.sin(9 * x - phase * 0.72 + strand * 1.8);
        return base + amplitude * (wave * 0.78 + ripple * 0.3 + strand * 2.1);
      };
      // Join samples with smooth cubic curves. Group equal-intensity strands
      // into one path to keep the animated tree small even on desktop.
      let here = y(0);
      let next = y(1 / 6);
      const start = here + (next - y(-1 / 6)) / 6;
      let path = `M0 ${here.toFixed(1)}C${(dx / 3).toFixed(1)} ${start.toFixed(1)} `;
      for (let j = 1; j <= 6; j++) {
        const after = y((j + 1) / 6);
        const end = next - (after - here) / 6;
        if (j > 1) path += 'S';
        path += `${controls[j - 1]} ${end.toFixed(1)} ${ends[j - 1]} ${next.toFixed(1)}`;
        here = next;
        next = after;
      }
      paths[tier] += path;
    }
  }
  return paths;
}

function Strands({ focused }: { focused: boolean }) {
  const { width, height } = useWindowDimensions();
  const still = useReduceMotion();
  const [time, setTime] = useState(0);
  useEffect(() => {
    if (still || !focused) return;
    let frame: number | undefined;
    let last = 0;
    const tick = (now: number) => {
      if (!last) last = now;
      if (now - last >= 1000 / 30 - 1) {
        const elapsed = Math.min(64, now - last);
        setTime((t) => t + elapsed / 1000);
        last = now;
      }
      frame = requestAnimationFrame(tick);
    };
    const resume = (active: boolean) => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      last = 0;
      if (active) frame = requestAnimationFrame(tick);
    };
    const subscription = AppState.addEventListener('change', (state) => resume(state === 'active'));
    resume(AppState.currentState === 'active');
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      subscription.remove();
    };
  }, [still, focused]);

  return ribbons(width, height, time).map((d, i) => (
    <Path key={i} d={d} fill="none" stroke={C.accent} strokeWidth={width < 640 ? 1 : 1.25} strokeOpacity={[0.96, 0.64, 0.34, 0.14][i]} />
  ));
}

export function LibraryWaves({ focused, rail }: { focused: boolean; rail: number }) {
  const { width, height } = useWindowDimensions();
  // Library and Releases can both be mounted in the navigation stack.
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const center = (width + rail) / 2;
  const rx = Math.max(340, (width - rail) * 0.46);
  const ry = Math.max(320, height * 0.4);
  const header = Math.min(0.34, (rail ? 90 : width >= 640 ? 148 : 118) / height);
  return (
    <View aria-hidden pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#030404' }]}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        <Defs>
          <RadialGradient id={`quiet-${id}`} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#030404" />
            <Stop offset="0.5" stopColor="#030404" stopOpacity={0.97} />
            <Stop offset="1" stopColor="#030404" stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id={`shade-${id}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0" stopColor="#030404" stopOpacity={0.94} />
            <Stop offset={header} stopColor="#030404" stopOpacity={0.79} />
            <Stop offset={header + 0.11} stopColor="#030404" stopOpacity={0} />
            <Stop offset="0.88" stopColor="#030404" stopOpacity={0} />
            <Stop offset="1" stopColor="#030404" stopOpacity={0.63} />
          </LinearGradient>
        </Defs>
        <Strands focused={focused} />
        <Rect x={center - rx} y={height * 0.54 - ry} width={rx * 2} height={ry * 2} fill={`url(#quiet-${id})`} />
        <Rect width="100%" height="100%" fill={`url(#shade-${id})`} />
        {rail > 0 && <Rect width={rail} height="100%" fill="#030404" opacity={0.84} />}
      </Svg>
    </View>
  );
}

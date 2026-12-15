import { useEffect, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, View, useWindowDimensions } from 'react-native';

import { NATIVE, useReduceMotion } from './motion';

export const WAVES = require('../../assets/wavfwd/waves.jpg');
export const ARTIST = require('../../assets/wavfwd/hero.jpg');
const LOCKUP = require('../../assets/wavfwd/logo.png');

export function Logo({ width = 130 }: { width?: number }) {
  return <Image accessibilityLabel="WAVFWD" source={LOCKUP} resizeMode="contain" style={{ width, height: width * 328 / 1696 }} />;
}

/** Brand reveal on cold launch. No timeout holds up the library or blocks input. */
export function Launch({ ready }: { ready: boolean }) {
  const { width } = useWindowDimensions();
  const [progress] = useState(() => new Animated.Value(0));
  const still = useReduceMotion();
  const [done, setDone] = useState(still);
  useEffect(() => {
    if (!ready || done || still) return;
    const reveal = Animated.timing(progress, { toValue: 1, duration: 720, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE });
    reveal.start(({ finished }) => { if (finished) setDone(true); });
    return () => reveal.stop();
  }, [ready, done, progress, still]);
  if (done || still) return null;
  return (
    <Animated.View pointerEvents="none" aria-hidden style={[StyleSheet.absoluteFill, {
      backgroundColor: '#000', alignItems: 'center', justifyContent: 'center',
      opacity: progress.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 1, 0] }),
    }]}>
      <Animated.Image source={WAVES} resizeMode="stretch" style={[StyleSheet.absoluteFill, { width: '100%', height: '100%', transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.09] }) }] }]} />
      <Logo width={Math.min(width * 0.82, 510)} />
    </Animated.View>
  );
}

/** Loop-free entrance for the first frame, new takes and fresh masters. */
export function Reveal({ children }: React.PropsWithChildren) {
  const still = useReduceMotion();
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) return value.setValue(1);
    const animation = Animated.timing(value, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    animation.start();
    return () => animation.stop();
  }, [value, still]);
  return <Animated.View style={{ opacity: value, transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [9, 0] }) }] }}>{children}</Animated.View>;
}

export function Sleeve({ width }: { width: number }) {
  return (
    <View aria-hidden style={{ width, maxWidth: '100%', aspectRatio: 1.85, backgroundColor: '#000', borderRadius: 16, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' }}>
      <Image source={WAVES} resizeMode="stretch" style={{ position: 'absolute', width: '100%', height: '100%' }} />
      <Logo width={width * 0.6} />
    </View>
  );
}

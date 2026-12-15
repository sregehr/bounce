import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { ChevronDown, ChevronUp, Mic } from 'lucide-react-native';
import type { InputState } from '@/engine/types';
import { toDb } from '@/dsp/core';
import { AudioInputs, chooseInput } from './AudioInputs';
import { stopTransport } from '@/engine/engine';
import { Meter, Txt, s } from './kit';
import { C, db, meterPct } from './theme';
import { useReduceMotion } from './motion';

export function VocalInput({ input, height, recording, clipped, canSwitch }: { input: InputState; height: number; recording: boolean; clipped: boolean; canSwitch: boolean }) {
  const [open, show] = useState(false);
  const multiple = canSwitch && input.inputs.length > 1;
  const still = useReduceMotion();
  const peak = input.muted ? 0 : Math.max(input.levelL, input.levelR);
  const hot = clipped || peak >= 0.999;
  const color = hot ? C.recText : recording ? C.rec : C.text;
  let trace = '';
  if (!input.muted && !still && height) {
    const wave = input.micPeaks ?? [];
    for (let i = 0; i < wave.length; i++) {
      const h = Math.max(1, Math.min(50, Math.sqrt(wave[i]) * 50));
      trace += 'M' + ((128 - wave.length + i) * 5 + 2) + ' ' + (50 - h) + 'v' + h * 2;
    }
  }
  return (
    <View style={{ gap: 10 }}>
      <View style={[s.row, { gap: 10 }]}>
        <Pressable
          disabled={!multiple}
          accessibilityRole={multiple ? 'button' : 'text'}
          accessibilityLabel={multiple ? 'Change microphone, ' + input.label : input.label}
          accessibilityState={multiple ? { expanded: open } : undefined}
          onPress={() => show(!open)}
          style={[s.row, { flex: 1, minWidth: 0, minHeight: multiple ? 44 : 22, gap: 7 }]}
        >
          <Mic size={17} color={color} />
          <Txt w="semi" size={14} numberOfLines={1} style={{ flexShrink: 1 }}>
            {input.label || 'Microphone'}
          </Txt>
          {multiple && (open ? <ChevronUp size={16} color={C.accent} /> : <ChevronDown size={16} color={C.accent} />)}
        </Pressable>
        <Txt w="clock" size={14} color={hot || input.muted ? C.recText : C.muted}>
          {input.muted ? 'Muted' : hot ? 'Clipped · lower gain' : peak < 0.001 ? 'No signal' : db(toDb(peak), 1)}
        </Txt>
      </View>
      {multiple && open && (
        <AudioInputs input={input} onSelect={(id) => {
          show(false);
          if (id !== input.deviceId) {
            stopTransport();
            void chooseInput(id);
          }
        }} />
      )}
      {height > 0 && !still && (
        <View aria-hidden style={{ height, justifyContent: 'center' }}>
          <View style={{ height: 1, backgroundColor: C.borderStrong }} />
          <Svg width="100%" height="100%" viewBox="0 0 640 100" preserveAspectRatio="none" style={{ position: 'absolute' }}>
            {!!trace && <Path d={trace} stroke={color} strokeWidth={3.5} />}
          </Svg>
        </View>
      )}
      <Meter pct={meterPct(peak)} height={8} />
    </View>
  );
}

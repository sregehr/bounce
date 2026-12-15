import { memo, useEffect, useState, type ReactNode } from 'react';
import { Image, Pressable, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { ArrowRight, AudioLines, Cable, Check, ChevronDown, ChevronUp, CircleDot, History, RotateCw, SlidersHorizontal } from 'lucide-react-native';

import { openInput, setGearChannel, setPair, wake } from '@/engine/engine';
import { CLIP_THRESHOLD, SIGNAL_THRESHOLD, isMicrophone } from '@/engine/gear';
import type { InputState } from '@/engine/types';
import { toDb } from '@/dsp/core';
import { Action } from './Actions';
import { GearMotion } from './GearMotion';
import { Reveal } from './Logo';
import { Eyebrow, Meter, Muted, Pulse, Screen, Segmented, TopBar, Txt, s } from './kit';
import { pairLabel, Picker } from './parts';
import { C, db, meterPct, rateLabel } from './theme';
import { useTextScale } from './type';

const prints = [
  { id: 'sample', name: 'MPC Sample', image: require('../../assets/wavfwd/mpc-sample-print.jpg') },
  { id: 'sp', name: 'SP-1200', image: require('../../assets/wavfwd/sp-1200-print.jpg') },
  { id: 'live', name: 'MPC Live III', image: require('../../assets/wavfwd/mpc-live-iii-print.jpg') },
  { id: 'umc', name: 'Behringer UMC404HD', image: require('../../assets/wavfwd/umc404hd-print.jpg') },
] as const;
const channels = ['Stereo', 'Left', 'Right'] as const;

// Art is independent of input discovery and routing, including while metering.
const GearArt = memo(function GearArt({ wide, connected, source }: { wide: boolean; connected: boolean; source: string | null }) {
  const [index, select] = useState(0);
  const { height, width } = useWindowDimensions();
  const print = prints[index];
  const compact = !wide && (height < 770 || (connected && width < 680));
  const size = wide ? Math.min(width * 0.46, Math.max(320, height - 250), 610) : Math.min(width - 36, height * (connected ? 0.32 : 0.4), 440);
  return (
    <View style={{ flex: wide ? 1.12 : undefined, minWidth: 0, alignSelf: 'center', width: '100%', maxWidth: wide ? size : 620 }}>
      <View style={{ flexDirection: compact ? 'row' : 'column', alignItems: 'center', gap: compact ? 18 : 4 }}>
        <View
          style={{
            width: compact ? Math.min(width * 0.36, 138) : size,
            maxWidth: '100%',
            aspectRatio: 1,
            overflow: 'hidden',
            borderRadius: 12,
            backgroundColor: '#000',
          }}
        >
          <Reveal key={print.name}>
            <View style={{ width: '100%', aspectRatio: 1 }}>
              <Image
                source={print.image}
                accessibilityLabel={print.name + ' illustration'}
                resizeMode="contain"
                style={{ position: 'absolute', width: '100%', height: '100%' }}
              />
              <GearMotion key={source} print={print.id} live={source !== null} />
            </View>
          </Reveal>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next illustration"
          accessibilityHint="Show another gear illustration without changing the input"
          onPress={() => select((index + 1) % prints.length)}
          style={({ pressed }) => [
            s.row,
            {
              width: compact ? undefined : size,
              maxWidth: '100%',
              flex: compact ? 1 : undefined,
              minHeight: 48,
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              opacity: pressed ? 0.65 : 1,
              gap: 4,
            },
          ]}
        >
          <View style={{ flexShrink: 1, flexDirection: compact ? 'column' : 'row', alignItems: compact ? 'flex-start' : 'center', gap: compact ? 5 : 10 }}>
            <Eyebrow size={11}>Gear art · {index + 1}/{prints.length}</Eyebrow>
            <Txt size={15} w="semi">
              {print.name}
            </Txt>
          </View>
          <ArrowRight size={19} color={C.accent} />
        </Pressable>
      </View>
    </View>
  );
});

function SetupTips() {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ borderTopWidth: 1, borderColor: C.line, gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={[s.row, s.between, { minHeight: 44 }]}
      >
        <Txt w="semi" size={14}>
          How to connect
        </Txt>
        {open ? <ChevronUp color={C.muted} size={18} /> : <ChevronDown color={C.muted} size={18} />}
      </Pressable>
      {open && (
        <View style={{ gap: 10 }}>
          <Txt w="semi" size={15}>
            USB audio
          </Txt>
          <Muted>Connect your interface by USB, then choose it from the input list. A MIDI-only connection carries no sound.</Muted>
          <Txt w="semi" size={15}>
            Line outputs
          </Txt>
          <Muted>
            Run your instrument’s left and right outputs into two line inputs on the interface. For a single cable, open Channels and choose Left or
            Right to center that input.
          </Muted>
          <Txt w="semi" size={15}>
            Check the signal
          </Txt>
          <Muted>Play a few notes and watch the meters. If you see a clipped peak, lower the input gain and try again.</Muted>
        </View>
      )}
    </View>
  );
}

function Signal({ input }: { input: InputState }) {
  const peak = Math.max(input.levelL, input.levelR);
  const signal = peak > SIGNAL_THRESHOLD;
  const clipping = peak >= CLIP_THRESHOLD;
  const [hot, hold] = useState(false);
  const [heard, detected] = useState(false);
  if (signal && !heard) detected(true);
  if (clipping && !hot) hold(true);
  useEffect(() => {
    if (!hot || clipping) return;
    const timer = setTimeout(() => hold(false), 1800);
    return () => clearTimeout(timer);
  }, [clipping, hot]);
  const color = input.muted || hot ? C.recText : heard ? C.accent : C.muted;
  const status = input.muted ? 'Input muted' : hot ? 'Peak clipped' : signal ? 'Signal detected' : heard ? 'Signal checked' : 'Waiting for sound';
  return (
    <View style={{ gap: 8 }}>
      <View style={[s.row, s.between, { flexWrap: 'wrap', gap: 4 }]}>
        <Txt size={14} color={color} w="semi">
          {status}
        </Txt>
        <Txt w="clock" size={14} color={clipping ? C.recText : C.muted} style={{ fontVariant: ['tabular-nums'] }}>
          {peak < 0.001 ? '−∞ dB' : db(toDb(peak), 1)}
        </Txt>
      </View>
      <Meter label="L" pct={meterPct(input.levelL)} height={12} />
      <Meter label="R" pct={meterPct(input.levelR)} height={12} />
      <Muted size={13}>
        {input.muted
          ? 'Unmute the input or close any app using it.'
          : hot
            ? 'Turn down the output or interface gain and test again.'
            : isMicrophone(input.label)
              ? 'A microphone is selected. Choose your interface for a direct recording.'
              : heard
                ? 'Stop playback and cue the start of your beat.'
                : 'Play a few notes to check the levels. Nothing is recording yet.'}
      </Muted>
    </View>
  );
}

function InputControls({ input, pick }: { input: InputState; pick: (id: string) => void }) {
  const { width } = useWindowDimensions();
  const [devices, showDevices] = useState(false);
  const [routing, showRouting] = useState(false);
  const pairs = Math.ceil(input.channels / 2);
  const mode = input.gearChannel ?? 'Stereo';
  const multiple = input.inputs.length > 1;
  return (
    <View style={{ gap: 14 }}>
      <View style={[s.row, s.between, { flexWrap: 'wrap', gap: 6 }]}>
        <View style={[s.row, { gap: 8 }]}>
          <Pulse size={8} color={input.muted ? C.rec : C.accent} on={false} />
          <Eyebrow accent={!input.muted}>Connected</Eyebrow>
        </View>
        <Muted size={13}>
          {rateLabel(input.sampleRate)} · {input.channels === 2 && mode !== 'Stereo' ? 'mono' : pairLabel(input)}
        </Muted>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={(multiple ? 'Change input, ' : 'Find inputs again, ') + input.label}
        accessibilityState={{ expanded: devices && multiple }}
        style={[s.row, s.between, { minHeight: 48 }]}
        onPress={() => (multiple ? showDevices(!devices) : void openInput(null, 'gear'))}
      >
        <Txt w="heavy" ls={-0.045} size={width < 600 ? 22 : 28} numberOfLines={2} style={{ flex: 1, minWidth: 0 }}>
          {input.label}
        </Txt>
        {multiple ? devices ? <ChevronUp color={C.accent} /> : <ChevronDown color={C.accent} /> : <RotateCw color={C.accent} size={20} />}
      </Pressable>
      {devices && multiple && (
        <View style={{ borderTopWidth: 1, borderColor: C.line }}>
          {input.inputs.map((device) => {
            const selected = input.deviceId === device.deviceId;
            return (
              <Pressable
                key={device.deviceId}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                style={[s.row, { minHeight: 48, borderBottomWidth: 1, borderColor: C.line }]}
                onPress={() => {
                  showDevices(false);
                  if (!selected) pick(device.deviceId);
                }}
              >
                <Txt size={15} color={selected ? C.accent : C.text} numberOfLines={2} style={{ flex: 1, minWidth: 0 }}>
                  {device.label}
                </Txt>
                {selected && <Check size={17} color={C.accent} />}
              </Pressable>
            );
          })}
        </View>
      )}
      <Signal key={[input.deviceId, input.pair, mode].join(':')} input={input} />
      {input.channels > 1 && (
        <View style={{ gap: 6 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Channels"
            accessibilityState={{ expanded: routing }}
            onPress={() => showRouting(!routing)}
            style={[s.row, { minHeight: 44, borderTopWidth: 1, borderColor: C.line, gap: 8 }]}
          >
            <SlidersHorizontal size={16} color={C.muted} />
            <Txt w="semi" size={14} style={{ flex: 1 }}>
              Channels
            </Txt>
            <Muted>{mode === 'Stereo' ? mode : 'Mono · ' + mode}</Muted>
            {routing ? <ChevronUp color={C.muted} size={18} /> : <ChevronDown color={C.muted} size={18} />}
          </Pressable>
          {routing && (
            <>
              {pairs > 1 && (
                <Picker
                  label="Input pair"
                  value={input.pairLocked ? String(input.pair) : 'auto'}
                  options={[
                    { value: 'auto', label: 'Auto · follow the signal' },
                    ...Array.from({ length: pairs }, (_, i) => ({
                      value: String(i),
                      label: 'Inputs ' + (i * 2 + 1) + '–' + Math.min(input.channels, i * 2 + 2),
                    })),
                  ]}
                  onChange={(v) => setPair(v === 'auto' ? -1 : Number(v))}
                />
              )}
              <Segmented options={channels} value={mode} onChange={setGearChannel} />
              <Muted size={13}>Use stereo for two cables. Choose one side for a centered mono recording.</Muted>
            </>
          )}
        </View>
      )}
    </View>
  );
}

type Props = {
  input: InputState;
  file: ReactNode;
  busy: boolean;
  error: string | null;
  connect: () => void;
  pick: (id: string) => void;
};

export function GearConnect({ input, file, busy, error, connect, pick }: Props) {
  const { width, height } = useWindowDimensions();
  const scale = useTextScale();
  const wide = width >= 940 || (width >= 760 && height < 680 && scale <= 1.1);
  const narrow = width / scale < 380;
  const live = input.status === 'ready';
  const opening = input.status === 'opening';
  const disabled = !live || !!input.muted || busy;
  const start = (path: '/record' | '/record?now=1' | '/listen') => {
    wake();
    router.push(path);
  };
  return (
    <Screen padX={18}>
      <View style={{ flexGrow: 1, width: '100%', maxWidth: 1260, alignSelf: 'center', gap: wide ? 24 : 12 }}>
        <TopBar back={{ to: '/' }} left="Connect gear" right={narrow ? undefined : file} />
        {error && <Txt color={C.recText}>{error}</Txt>}
        <View
          style={{
            flexGrow: 1,
            flexDirection: wide ? 'row' : 'column',
            gap: wide ? Math.min(72, width * 0.05) : width < 680 ? 14 : 32,
            justifyContent: 'center',
          }}
        >
          <GearArt connected={live} wide={wide} source={live && !input.muted ? [input.deviceId, input.pair, input.gearChannel].join(':') : null} />
          <View
            style={{ flex: wide ? 1 : undefined, minWidth: 0, width: '100%', maxWidth: wide ? 510 : 620, alignSelf: 'center', gap: wide ? 24 : 14 }}
          >
            {live ? (
              <>
                <InputControls input={input} pick={pick} />
                <View style={{ gap: 10 }}>
                  <Action icon={AudioLines} label="Start on sound" disabled={disabled} variant="primary" onPress={() => start('/record')} />
                  <Muted center size={13}>
                    Tap, then play. The first sound starts recording.
                  </Muted>
                  <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
                    <Action
                      icon={CircleDot}
                      label="Start now"
                      disabled={disabled}
                      variant="outline"
                      style={{ flexGrow: 1, flexBasis: 125 * scale }}
                      onPress={() => start('/record?now=1')}
                    />
                    <Action
                      icon={History}
                      label="Listen for a moment"
                      disabled={disabled}
                      variant="outline"
                      style={{ flexGrow: 1, flexBasis: 192 * scale }}
                      onPress={() => start('/listen')}
                    />
                  </View>
                  <Muted center size={13}>
                    Listening keeps up to a minute ready to save.
                  </Muted>
                </View>
              </>
            ) : (
              <>
                <Eyebrow accent>Audio input</Eyebrow>
                <Txt w="heavy" size={wide ? 48 : 31} ls={-0.055} lh={1.04}>
                  {opening ? 'Finding inputs…' : input.error ? 'Check your input' : 'Plug in your gear'}
                </Txt>
                <Muted size={wide ? 17 : 15}>
                  Connect your audio interface or USB instrument. Allow microphone access to see available inputs and check levels.
                </Muted>
                {input.error && (
                  <View accessibilityRole="alert">
                    <Txt color={C.recText}>{input.error}</Txt>
                  </View>
                )}
                <Action
                  icon={Cable}
                  label={opening ? 'Connecting…' : input.error ? 'Try again' : 'Connect'}
                  disabled={busy || opening}
                  variant="primary"
                  onPress={connect}
                />
                <Muted center size={13}>
                  You choose when recording starts.
                </Muted>
              </>
            )}
            <SetupTips />
            {narrow && file}
          </View>
        </View>
      </View>
    </Screen>
  );
}

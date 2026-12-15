import { useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { cancelCapture, closeInput, keepHistory, startHistory, useEngine } from '@/engine/engine';
import { addBeat, TooShort } from '@/data/studio';
import { nextBeatName } from '@/data/store';
import { useArmed, useOnScreen, useRecordingGuard, useTask } from '@/ui/hooks';
import { Btn, Eyebrow, Meter, Muted, Screen, SeekTrack, Segmented, Txt } from '@/ui/kit';
import { Logo } from '@/ui/Logo';
import { C, meterPct, timecode } from '@/ui/theme';
import { success } from '@/ui/haptics';
import type { Captured } from '@/engine/types';

const spans = ['15 s', '30 s', '60 s'] as const;

export default function Listen() {
  const [span, choose] = useState<(typeof spans)[number]>('15 s');
  const [last, saved] = useState('');
  const [pending, hold] = useState<Captured | null>(null);
  const task = useTask();
  const [armed, arm] = useArmed();
  const { width } = useWindowDimensions();
  const cap = useEngine((e) => e.capture);
  const input = useEngine((e) => e.input);
  const live = cap.status === 'recording';
  useRecordingGuard(live || task.busy || !!pending);
  useOnScreen(() => {
    startHistory();
    return cancelCapture;
  });
  const seconds = Math.min(parseInt(span, 10), cap.elapsed);
  const keep = () =>
    task.run(async () => {
      const buffer = pending ?? keepHistory(seconds);
      if (!buffer) return;
      hold(buffer);
      try {
        const p = await addBeat(buffer, { name: nextBeatName(), label: buffer.label, source: 'capture', clipped: buffer.clipped });
        saved(p.name);
        hold(null);
        success();
      } catch (error) {
        if (error instanceof TooShort) hold(null);
        throw error;
      }
    });
  const stop = () => {
    closeInput();
    if (!pending && !task.busy) router.replace('/');
  };
  return (
    <Screen gap={24} style={{ justifyContent: 'center', paddingTop: 24 }}>
      <View style={{ width: '100%', maxWidth: 850, gap: 20, alignSelf: 'center' }}>
        <Logo />
        <Eyebrow accent={live}>{live ? 'Listening · ' + input.label : 'Input stopped'}</Eyebrow>
        <Txt w="clock" size={width >= 600 ? 100 : 58}>
          {timecode(Math.min(60, cap.elapsed))}
        </Txt>
        <SeekTrack
          dense
          height={width >= 600 ? 200 : 96}
          peaks={[...Array(Math.max(0, 201 - cap.wave.length)).fill(0), ...cap.wave]}
          rest={C.accent}
          progress={0}
          disabled
          onSeek={() => {}}
        />
        <Meter pct={meterPct(Math.max(input.levelL, input.levelR))} height={10} />
        <Muted>
          {live
            ? 'Only the latest minute is held in memory. Stop clears whatever you haven’t kept.'
            : 'The rolling history has cleared. Saved moments stay in Library.'}
        </Muted>
        <Segmented options={spans} value={span} onChange={choose} />
        {!!last && (
          <View accessibilityLiveRegion="polite">
            <Txt w="semi" color={C.accent}>
              {last} saved to Library
            </Txt>
          </View>
        )}
        {task.error && <Txt color={C.recText}>{task.error}</Txt>}
        <Btn label={pending ? 'Retry save' : 'Keep last ' + span} disabled={!pending && (!live || seconds < 1)} busy={task.busy} onPress={keep} />
        <Btn label={live ? 'Stop listening' : 'Open Library'} disabled={!live && (!!pending || task.busy)} kind="outline" onPress={stop} />
        {pending && !task.busy && (
          <Btn
            label={armed ? 'Tap again to discard' : 'Discard unsaved moment'}
            kind="outline"
            onPress={() => {
              if (!armed) return arm();
              hold(null);
              task.setError(null);
            }}
          />
        )}
      </View>
    </Screen>
  );
}

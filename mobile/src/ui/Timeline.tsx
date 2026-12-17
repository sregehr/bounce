import { practiceRange } from '@/engine/engine';
import { useEffect, useMemo, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { router, useIsFocused } from 'expo-router';
import { Minus, Plus, Repeat2, Scissors, X } from 'lucide-react-native';
import type { Project } from '@/data/model';
import { activeTake } from '@/data/store';
import type { useSong } from '@/data/song';
import { loopSeconds } from '@/data/studio';
import { Action } from './Actions';
import { Muted, SeekTrack, Txt, s } from './kit';
import { barLabel, barLines, leastSection, nudgeSection, sectionAt, snapSection } from './section';
import { C, clock, timecode } from './theme';

export function Timeline({ project, song, folded, preview }: { preview: boolean; folded: boolean; project: Project; song: ReturnType<typeof useSong> }) {
  const { width, height } = useWindowDimensions();
  const { t, seek } = song;
  const take = activeTake(project);
  const beat = project.beat;
  const loop = take && loopSeconds(beat, take.loop);
  const duration = t.duration || beat.durationSec;
  const [range, select] = useState<[number, number] | null>(null);
  const [practicing, practice] = useState(false);
  const large = width >= 600;
  // How wide the lanes are drawn, so bar lines are left out before they crowd. The window's width stands in until it is measured.
  const [laneWidth, measure] = useState(0);
  const focused = useIsFocused();
  if (practicing && !focused) practice(false);
  const h = folded && !large && !range ? 38 : Math.round(Math.min(230, Math.max(72, height * (large ? (folded && width < 960 ? 0.126 : 0.192) : 0.111))));
  const [start, end] = range ?? [0, duration];
  const { start: from = 0, end: to = 0 } = loop || {};
  // Plot both lanes against the actual rendered duration. Silence after a short
  // vocal stays empty. Old loop-based takes show their repeated backing.
  const backing = useMemo(
    () =>
      !to
        ? beat.wave
        : Array.from({ length: 1200 }, (_, i) => {
            const second = from + (((i / 1200) * duration + (take?.phaseSec ?? 0)) % (to - from));
            return beat.wave[Math.floor((second / beat.durationSec) * beat.wave.length)] ?? 0;
          }),
    [beat, duration, from, to, take?.phaseSec],
  );
  const voice = useMemo(
    () =>
      !take ? [] : Array.from({ length: 1200 }, (_, i) => take.wave[Math.floor((((i / 1200) * duration) / take.durationSec) * take.wave.length)] ?? 0),
    [duration, take],
  );
  useEffect(() => {
    if (!practicing || !t.loaded) return;
    practiceRange(song.id, [start, end]);
    return () => practiceRange(song.id);
  }, [practicing, t.loaded, song.id, start, end]);
  const lane = (label: string, wave: number[], color: string) => (
    <View style={{ gap: 5 }}>
      <Txt w="semi" ls={0.1} size={11} color={C.muted} upper>
        {label}
      </Txt>
      <SeekTrack
        dense
        peaks={wave}
        height={h}
        disabled={!t.loaded}
        rest={wave.length ? color : C.borderStrong}
        duration={duration}
        progress={t.position / duration}
        label={'Position in ' + label.toLowerCase()}
        selection={
          range
            ? {
                from: start / duration,
                to: end / duration,
                // A section is at least about a second long, as it is when set from the buttons below.
                min: leastSection(duration, beat.bpm) / duration,
                // A dragged edge lands on the nearest beat when the beat has a tempo.
                onChange: (from, to) => {
                  practice(false);
                  select(snapSection([start, end], [from * duration, to * duration], duration, beat.bpm));
                },
              }
            : undefined
        }
        onSeek={(f) => {
          practice(false);
          seek(f * duration);
        }}
      />
    </View>
  );
  // One beat at a time when the beat has a tempo, half a second when it has none.
  const bars = useMemo(() => barLines(duration, beat.bpm, laneWidth || width), [duration, beat.bpm, laneWidth, width]);
  const adjust = (index: 0 | 1, dir: 1 | -1) => {
    practice(false);
    select(nudgeSection([start, end], index, dir, duration, beat.bpm));
  };
  return (
    <View style={{ gap: 8 }}>
      <View style={[s.row, s.between, { minHeight: 40 }]}>
        <Txt w="semi" size={14} color={C.accent}>
          {loop ? loop.bars + ' bars repeated' : 'Full track'}
          {width >= 365 ? ' · ' + clock(duration) : ''}
        </Txt>
        {!preview && !loop && duration >= 1 && (
          <Action
            compact={width < 365}
            icon={range ? X : Scissors}
            size={16}
            label={range ? 'Clear section' : 'Select section'}
            onPress={() => {
              practice(false);
              // Four bars from the start of the bar under the playhead, or ten seconds when there is no tempo.
              select(range ? null : sectionAt(t.position, duration, beat.bpm));
            }}
          />
        )}
      </View>
      {(!folded || large || range) && (
        <View aria-hidden style={[s.row, s.between]}>
          {Array.from({ length: large ? 9 : 5 }, (_, i) => (
            <Txt key={i} w="clock" size={12} color={C.muted}>
              {clock((duration * i) / (large ? 8 : 4))}
            </Txt>
          ))}
        </View>
      )}
      <View
        onLayout={(e) => measure(e.nativeEvent.layout.width)}
        style={{ gap: 14, paddingVertical: 8, borderBlockColor: C.line, borderTopWidth: 1, borderBottomWidth: 1 }}
      >
        <View
          pointerEvents="none"
          style={{ position: 'absolute', top: 0, bottom: 0, width: '100%', flexDirection: 'row', justifyContent: 'space-between' }}
        >
          {/* A line on each bar when the beat has a tempo; otherwise sixteen even divisions under the times above. */}
          {bars
            ? bars.map((line) => (
                <View
                  key={line.at}
                  style={{ position: 'absolute', top: 0, bottom: 0, width: 1, left: (line.at * 100 + '%') as `${number}%`, backgroundColor: line.strong ? C.line : '#191b1b' }}
                />
              ))
            : Array.from({ length: 17 }, (_, i) => <View key={i} style={{ width: 1, backgroundColor: i % 4 ? '#191b1b' : C.line }} />)}
        </View>
        {!beat.voiceOnly && (!folded || large || range || !take) && lane('Beat', backing, C.accent)}
        {(!folded || large || range || take) && lane(take ? 'Voice · Take ' + take.number : 'Voice', voice, C.text)}
        {!!range && (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              backgroundColor: '#dfff221a',
              borderColor: C.accent,
              borderLeftWidth: 2,
              borderRightWidth: 2,
              left: ((start / duration) * 100 + '%') as `${number}%`,
              width: (((end - start) / duration) * 100 + '%') as `${number}%`,
            }}
          />
        )}
      </View>
      {range && (
        <>
          <View style={[s.row, s.between, { gap: 0, flexWrap: 'wrap' }]}>
            {range.map((time, i) => (
              <View key={i} style={[s.row, { gap: 0 }]}>
                <Action compact icon={Minus} label={(i ? 'End' : 'Start') + ' earlier'} onPress={() => adjust(i ? 1 : 0, -1)} />
                <View style={{ alignItems: 'center' }}>
                  <Txt w="clock" size={16}>
                    {timecode(time)}
                  </Txt>
                  {!!beat.bpm && <Muted size={12}>{barLabel(time, beat.bpm) ?? 'End of track'}</Muted>}
                </View>
                <Action compact icon={Plus} label={(i ? 'End' : 'Start') + ' later'} onPress={() => adjust(i ? 1 : 0, 1)} />
              </View>
            ))}
          </View>
          <View style={s.row}>
            <Action
              icon={Repeat2}
              variant="outline"
              style={{ flex: 1 }}
              label={practicing ? 'End practice' : 'Practice'}
              disabled={!t.loaded}
              onPress={() => {
                if (practicing) song.pause();
                else {
                  seek(start);
                  if (!t.playing) song.toggle();
                }
                practice(!practicing);
              }}
            />
            {!!take && !Object.keys(project.comp ?? {}).length && (
              <Action
                variant="outline"
                style={{ flex: 1 }}
                label="Replace vocal"
                onPress={() => router.push({ pathname: '/vocals', params: { start, end, lead: take.id } })}
              />
            )}
          </View>
          <Muted size={13}>
            Practice repeats this section. {take && !Object.keys(project.comp ?? {}).length ? 'Replace vocal makes a new take and keeps both sides. ' : ''}
            Sharing still uses the whole song.
          </Muted>
        </>
      )}
      {song.error && <Txt color={C.recText}>{song.error}</Txt>}
    </View>
  );
}

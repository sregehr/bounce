import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import type { Project } from '@/data/model';
import { useSong } from '@/data/song';
import { keepMaster, useProject } from '@/data/store';
import { wavePeaks } from '@/dsp/core';
import type { MasterStyle } from '@/dsp/presets';
import { useStopOnLeave } from '@/ui/hooks';
import { Btn, Muted, PauseIcon, PlayIcon, Screen, SeekTrack, TickIcon, TopBar, Txt, s } from '@/ui/kit';
import { Reveal } from '@/ui/Logo';
import { asSheet, useSheet } from '@/ui/nav';
import { C, lufs } from '@/ui/theme';

const sounds: MasterStyle[] = ['Punchy', 'Warm', 'Lo-fi'];
type Choice = 'Current' | MasterStyle;

function Compare() {
  const project = useProject();
  const [choice, setChoice] = useState<Choice>('Current');
  const [requested, setRequested] = useState(false);
  useStopOnLeave();
  if (!project || project.saved) return <Screen><TopBar back left="Open a beat in Mix first" /></Screen>;
  // Remount the transport for each audition. A slow render can never become the next selection.
  return <Audition key={choice} project={project} choice={choice} requested={requested} select={next => { setRequested(true); setChoice(next); }} />;
}

function Audition({ project, choice, requested, select }: { requested: boolean; project: Project; choice: Choice; select: (choice: Choice) => void }) {
  const sheet = useSheet();
  const current = choice === 'Current';
  const preview = current ? project : {
    ...project,
    master: { ...project.master, style: choice },
    overrides: { ...project.overrides, master: undefined },
  };
  const song = useSong(preview, { autoplay: requested, repeat: true });
  const { t, mix, busy, error } = song;
  const wave = useMemo(() => mix ? wavePeaks(mix.channels, 300) : [], [mix]);
  const choices: Choice[] = ['Current', ...sounds.filter(style => style !== project.master.style).slice(0, 2)];
  return (
    <Screen gap={12}>
      <TopBar back left="Compare masters" />
      <Muted size={14}>{project.name} · Hear the same performance through three master settings. Your vocal and beat stay as mixed.</Muted>
      {choices.map(style => {
        const on = choice === style;
        const playing = on && !!mix && t.playing;
        const title = style === 'Current' ? 'Current mix' : style;
        return (
          <View key={style} style={{ borderRadius: 16, borderWidth: 1.5, borderColor: on ? C.accent : C.border, padding: 14, backgroundColor: on ? C.bg : C.surface, gap: 10 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${playing ? 'Pause' : 'Play'} ${title}`} accessibilityState={{ selected: on }} disabled={on && busy}
              onPress={() => {
                if (on) return song.toggle();
                song.stop();
                select(style);
              }} style={({ pressed }) => [s.row, { minHeight: 44, opacity: pressed ? 0.7 : 1 }]}>
              <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: C.text, alignItems: 'center', justifyContent: 'center' }}>
                {playing ? <PauseIcon size={18} color={C.bg} /> : <PlayIcon size={15} color={C.bg} />}
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <Txt w="display" size={18}>{title}</Txt>
                <Muted size={12}>{on && busy ? 'Rendering…' : on && mix ? lufs(mix.lufs) : style === 'Current' ? project.master.style : 'Tap to audition'}</Muted>
              </View>
              {on && <TickIcon size={22} />}
            </Pressable>
            {on && mix && <Reveal><SeekTrack peaks={wave} height={54} progress={t.duration ? t.position / t.duration : 0} rest={C.accent} played={C.text} duration={mix.durationSec} label="Preview position" onSeek={f => song.seek(f * mix.durationSec)} /></Reveal>}
            {on && error && <Txt color={C.recText} size={14}>{error}</Txt>}
          </View>
        );
      })}
      <Muted size={13}>Keeping a version replaces the master chain. You can undo it in Mix.</Muted>
      <Btn label={current ? 'Keep current mix' : 'Keep version'} disabled={!current && (busy || !mix || !!error)} onPress={() => {
        song.stop();
        if (!current) keepMaster(project.id, choice);
        sheet?.close();
      }} />
    </Screen>
  );
}

export default asSheet(Compare, { fallback: '/playback', compact: true });

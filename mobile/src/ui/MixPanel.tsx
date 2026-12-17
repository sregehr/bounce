import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { Project } from '@/data/model';
import { activeTake, deleteTake, patchProject, redoMix, undoMix, useMixHistory } from '@/data/store';
import { fileBase } from '@/data/exporting';
import { SAVED_TO, saveFiles } from '@/data/files';
import type { useSong } from '@/data/song';
import { getMix, loadPcm } from '@/data/studio';
import { encodeWav } from '@/dsp/wav';
import { Btn, Muted, Txt, s } from './kit';
import { useTask, useTwoFingerUndo } from './hooks';
import { DotMenu, type MenuItem } from './DotMenu';
import { ChainEditor } from './ChainEditor';
import { HearRaw } from './Transport';
import { C, clock } from './theme';
import { Narrow, useWide } from './wide';

/** Undo or redo as a small arrow, beside the menu: there when wanted, without competing with the mix's own controls. */
function Step({ label, back, on, onPress }: { label: string; back?: boolean; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !on }}
      onPress={() => on && onPress()}
      hitSlop={4}
      style={({ pressed }) => ({ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', opacity: !on ? 0.3 : pressed ? 0.55 : 1 })}
    >
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" style={back ? undefined : { transform: [{ scaleX: -1 }] }}>
        <Path d="M9 7 4.5 11.5 9 16" stroke={C.text} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M5 11.5h9a5 5 0 0 1 0 10h-2" stroke={C.text} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </Pressable>
  );
}

export function MixPanel({ project, song }: { project: Project; song: ReturnType<typeof useSong> }) {
  const take = activeTake(project);
  const stems = useTask();
  const wide = useWide();
  const [sent, setSent] = useState<string | null>(null);
  const history = useMixHistory(project?.id ?? null);
  const focused = useIsFocused();
  const projectId = project.id;
  // On a keyboard, the usual keys undo and redo a change to the mix.
  useEffect(() => {
    if (!focused || Platform.OS !== 'web' || !projectId) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || (e.target as HTMLElement | null)?.closest?.('input,textarea')) return;
      e.preventDefault();
      if (e.shiftKey) redoMix(projectId);
      else undoMix(projectId);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [projectId, focused]);
  // A tap with two fingers takes back the last change to the mix.
  useTwoFingerUndo(() => !!projectId && undoMix(projectId));

  const { mix } = song;
  const state = song.error ? 'Could not render' : song.busy ? (mix ? 'Updating…' : take ? 'Polishing…' : 'Mastering…') : take ? 'Polished' : 'Mastered';
  // The take set aside to mix the beat alone, if the song has any.
  const newest = project.takes[project.takes.length - 1];
  /** The untouched parts an engineer would want: the beat, the raw vocal, and the processed vocal. */
  const sendStems = () =>
    !!take &&
    stems.run(async () => {
      const base = fileBase(`${project.name} take ${take.number}`);
      const beat = await loadPcm(project.beat.key);
      const raw = await loadPcm(take.key);
      const vocals = await getMix(project, { include: 'vocals' });
      await saveFiles(
        [
          { name: `${base} - beat.wav`, data: encodeWav(beat.channels, beat.sampleRate, 24), type: 'audio/wav' },
          { name: `${base} - vocal raw.wav`, data: encodeWav(raw.channels, raw.sampleRate, 24), type: 'audio/wav' },
          { name: `${base} - vocal processed.wav`, data: encodeWav(vocals.channels, vocals.sampleRate, 24), type: 'audio/wav' },
        ],
        `${base} stems`,
      );
      setSent(`Saved ${base} stems.zip to ${SAVED_TO}: the beat, the raw vocal and the processed vocal.`);
    });

  // The lesser things a mix can do, behind three dots.
  const menu: MenuItem[] = take
    ? [
        { label: stems.busy ? 'Gathering the stems…' : 'Send stems to an engineer', onPress: () => !stems.busy && void sendStems() },
        ...(project.beat.voiceOnly ? [] : [{ label: 'Mix the beat alone', onPress: () => patchProject(project.id, { takeId: null }, false) }]),
        // Undo on the Takes tab brings a deleted take back, so it is not asked about first.
        { label: `Delete take ${take.number}`, danger: true, onPress: () => (song.stop(), deleteTake(project.id, take.id)) },
      ]
    : [];
  // Where the mix stands, with stepping back and forth through its changes and the menu beside it.
  const standing = (
    <View style={{ gap: 6 }}>
      <View style={[s.row, { gap: 4, minHeight: 40 }]}>
        <View style={{ flex: 1 }}>
          <Txt size={13} color={C.muted}>
            {take ? `Take ${take.number} · ${clock(take.durationSec)}` : 'Beat only'} · {state}
          </Txt>
        </View>
        <Step label="Undo" back on={history.canUndo} onPress={() => undoMix(project.id)} />
        <Step label="Redo" on={history.canRedo} onPress={() => redoMix(project.id)} />
        {menu.length > 0 && <DotMenu label="More for this mix" items={menu} />}
      </View>
      {(song.error || stems.busy || stems.error || sent) && (
        <Txt size={13} color={song.error || stems.error ? C.recText : C.muted}>
          {song.error ?? (stems.busy ? 'Gathering the stems…' : (stems.error ?? sent))}
        </Txt>
      )}
    </View>
  );
  const listen = (
    <View style={{ gap: 12 }}>
      <HearRaw raw={song.t.side === 'b'} set={(on) => song.setSide(on ? 'b' : 'a')} />
      <Btn kind="outline" label="Compare masters" to="/compare" style={{ minHeight: 46, borderColor: C.accent }} />
      {/* The beat by itself: what that means, and the way to put a vocal on it. */}
      {!take && (
        <View style={{ gap: 10 }}>
          <Muted size={14}>
            {newest
              ? `The beat by itself, with take ${newest.number} set aside. Its sound is shaped by the master below.`
              : 'The beat by itself. Shape its sound with the master below, or record a take and it joins the mix.'}
          </Muted>
          {newest ? (
            <Btn
              kind="outline"
              label={`Mix with take ${newest.number}`}
              onPress={() => patchProject(project.id, { takeId: newest.id }, false)}
              style={{ flex: 0 }}
            />
          ) : (
            <Btn kind="outline" label="Record a take" to="/vocals" style={{ flex: 0 }} />
          )}
        </View>
      )}
    </View>
  );

  // A new take starts the tabs afresh, on Vocal.
  const chains = <ChainEditor key={take?.id ?? 'beat'} project={project} song={song} />;

  // A song has one mix, and it is kept as it is changed: nothing to save, and Undo for a step taken too far.
  const saving = (
    <Muted size={13}>
      {take
        ? 'This mix is saved as you change it, and stays with the song. Undo steps back through your changes.'
        : 'This mix is saved as you change it, and stays with the beat. Undo steps back through your changes.'}
    </Muted>
  );

  return (
    <Narrow.Provider value={true}>
      {standing}
      {listen}
      {chains}
      {saving}
      {!wide && <Btn label="Save release" to="/cover?finish=1" />}
    </Narrow.Provider>
  );
}

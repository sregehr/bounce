import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams, useIsFocused, usePathname } from 'expo-router';
import { Platform, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';

import type { Layer, Take } from '@/data/model';
import { LAYER_START } from '@/data/model';
import { artistById } from '@/data/artists';
import {
  activeTake,
  deleteTake,
  patchProject,
  redoSong,
  setCompBar,
  setLayers,
  setLyrics,
  stacks,
  undoSong,
  useLibrary,
  useProject,
  useSongHistory,
} from '@/data/store';
import { barSeconds, compOf, layersOf } from '@/data/studio';
import { useSong } from '@/data/song';
import { NoSong } from '@/ui/AddBeat';
import { BeatCard } from '@/ui/BeatDetails';
import { DotMenu } from '@/ui/DotMenu';
import { Reveal } from '@/ui/Logo';
import { Btn, PlayIcon, PauseIcon, SeekTrack, Chip, Eyebrow, Muted, NavLink, RoundPlay, Segmented, SliderRow, TickIcon, Txt, s } from '@/ui/kit';
import { useStopOnLeave, useTwoFingerUndo } from '@/ui/hooks';
import { SongUndo, SwipeRow, UndoToast } from '@/ui/parts';
import { SongHeader } from '@/ui/SongHeader';
import { Mic, Repeat2, Share, SkipBack, Undo2 } from 'lucide-react-native';
import { Action, Tabs } from '@/ui/Actions';
import { Workspace } from '@/ui/TabBar';
import { MixPanel } from '@/ui/MixPanel';
import { RemixPrompt } from '@/ui/RemixPrompt';
import { Timeline } from '@/ui/Timeline';
import { sunoAvailable } from '@/data/suno';
import { C, clock, dayLabel, timecode } from '@/ui/theme';
import { useWide } from '@/ui/wide';
import { LyricSizeControls, lyricScroll, useLyricPanel, useLyricStyle } from '@/ui/LyricSize';
import { MAX_TEXT_SCALE } from '@/ui/type';

const ROLES = ['Double', 'Ad-lib', 'Hook'] as const;
const ROLE_OF = { Double: 'double', 'Ad-lib': 'adlib', Hook: 'hook' } as const;
const ROLE_LABEL = { double: 'Double', adlib: 'Ad-lib', hook: 'Hook' } as const;
// One colour per take, so a bar borrowed from another take reads at a glance.
const TINTS = ['#dfff22', '#7cc4ff', '#9be28a', '#ff8fb1', '#c9a6ff', '#ffd66b'];

const SONG_TABS = ['Takes', 'Lyrics', 'Mix', 'Rework'] as const;

/** The song being worked on: its beat, every take recorded over it, and its lyrics. Picking a take here is what Mix then shapes. */
export default function Song() {
  const project = useProject();
  const path = usePathname();
  if (!project || project.saved) return <NoSong heading={path === '/playback' ? 'Mix' : 'Session'} title="No song yet" about="Import a track or record your first idea." />;
  return (
    <Workspace session>
      <Session key={project.id} project={project} mix={path === '/playback'} />
    </Workspace>
  );
}

function Session({ project, mix }: { project: NonNullable<ReturnType<typeof useProject>>; mix: boolean }) {
  const take = activeTake(project);
  const focused = useIsFocused();
  const { width } = useWindowDimensions();
  const [repeat, setRepeat] = useState(false);
  const [previewId, preview] = useState<string | null>(null);
  const audition = focused && previewId !== take?.id && project.takes.find((k) => k.id === previewId);
  if (previewId && !audition) preview(null);
  const listening = audition ? { ...project, takeId: audition.id } : project;
  const song = useSong(listening, { autoplay: false, repeat, compare: true, mix: audition ? { include: 'mix' } : undefined });
  const library = useLibrary((l) => l);
  const [details, setDetails] = useState(false);
  // The lyrics start as a button. Once there are some, or the button has been tapped, the editor is there instead.
  const asked = useLocalSearchParams<{ lyrics?: string }>().lyrics;
  const [writing, setWriting] = useState(!!asked);
  // On a phone the takes and the lyrics are two tabs, so neither is a long scroll under the other.
  const [tab, setTab] = useState<(typeof SONG_TABS)[number]>(asked ? 'Lyrics' : mix ? 'Mix' : 'Takes');
  const wide = useWide();
  const history = useSongHistory(project?.id ?? null);
  const projectId = project?.id;
  // On a keyboard, the usual keys undo and redo an edit to the song. In the lyrics they undo typing, as in any text field.
  useEffect(() => {
    if (!focused || tab === 'Mix' || Platform.OS !== 'web' || !projectId) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || (e.target as HTMLElement | null)?.closest?.('input,textarea')) return;
      e.preventDefault();
      if (e.shiftKey) redoSong(projectId);
      else undoSong(projectId);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [projectId, tab, focused]);
  useStopOnLeave();
  // A tap with two fingers takes back the last edit to the song.
  useTwoFingerUndo(() => tab !== 'Mix' && !!projectId && undoSong(projectId));

  // Mastering the beat alone sets the take aside. Back here, the song has its newest take again.
  const newest = focused && tab !== 'Mix' && !take ? project.takes[project.takes.length - 1] : undefined;
  useEffect(() => {
    if (project && newest) patchProject(project.id, { takeId: newest.id }, false);
  }, [project, newest]);

  // A take by someone other than the song's artist says whose it is.
  const by = (k: Take) => (k.artistId && k.artistId !== project.artistId ? (artistById(library, k.artistId)?.name ?? null) : null);
  const about = (k: Take) =>
    [by(k), dayLabel(k.createdAt), clock(k.durationSec), k.origin === 'kept' ? 'kept' : k.origin === 'punched' ? 'punched in' : null]
      .filter(Boolean)
      .join(' · ');
  const auditionTake = (k: Take) => {
    if (listening.takeId === k.id) return song.toggle();
    song.stop();
    song.playWhenReady();
    preview(k.id === take?.id ? null : k.id);
  };
  const pick = (k: Take) => {
    preview(null);
    patchProject(project.id, { takeId: k.id }, false);
  };

  /** A deleted take stops if it is the one playing, so it is not heard after it is gone, and the take picked in its place waits to be played. */
  const remove = (k: Take) => {
    if (k.id === listening.takeId) song.stop();
    deleteTake(project.id, k.id);
  };

  const takes = take ? (
    <View>
      {[...project.takes].reverse().map((k) => {
        const on = k.id === take.id;
        const heard = k.id === listening.takeId;
        return (
          <SwipeRow key={k.id} once label={`Delete take ${k.number}`} onDelete={() => remove(k)}>
            <Reveal>
              <View style={{ borderBottomWidth: 1, borderColor: on ? C.accent : C.line, paddingHorizontal: 4 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${heard && song.t.playing ? 'Pause' : 'Play'} take ${k.number}`}
                  onPress={() => auditionTake(k)}
                  style={({ pressed }) => ({ paddingVertical: 12, gap: 10, opacity: pressed ? 0.66 : 1 })}
                >
                  <View style={[s.row, { gap: 10, paddingRight: 38 }]}>
                    <View
                      style={{
                        backgroundColor: on ? C.accent : C.text,
                        borderRadius: 18,
                        width: 34,
                        height: 34,
                        justifyContent: 'center',
                        alignItems: 'center',
                      }}
                    >
                      {heard && song.t.playing ? <PauseIcon color={C.bg} size={16} /> : <PlayIcon color={C.bg} size={14} />}
                    </View>
                    <View style={{ gap: 3, flex: 1 }}>
                      <Txt size={16} w="display">
                        Take {k.number}
                        {heard && song.t.playing ? ' · Playing' : ''}
                      </Txt>
                      <Txt size={12} color={C.muted}>
                        {on ? `${about(k)} · Lead` : about(k)}
                      </Txt>
                    </View>
                    {on && <TickIcon size={18} />}
                  </View>
                  <View aria-hidden pointerEvents="none">
                    <SeekTrack
                      dense
                      peaks={k.wave}
                      height={34}
                      disabled
                      progress={heard && song.t.duration ? song.t.position / song.t.duration : 0}
                      played={C.text}
                      rest={on ? C.accent : C.waveDim}
                      onSeek={() => {}}
                    />
                  </View>
                </Pressable>
                {heard && !on && (
                  <View style={[s.row, { paddingBottom: 12 }]}>
                    <Btn label="Use as lead" size={15} onPress={() => pick(k)} style={{ flex: 1, minHeight: 48 }} />
                    <NavLink
                      onPress={() => {
                        song.stop();
                        preview(null);
                      }}
                    >
                      Back to lead
                    </NavLink>
                  </View>
                )}
                <View style={{ position: 'absolute', right: 4, top: 8 }}>
                  <DotMenu
                    label={`More for take ${k.number}`}
                    items={[
                      ...(on ? [] : [{ label: 'Pick this take', onPress: () => pick(k) }]),
                      { label: `Delete take ${k.number}`, danger: true, onPress: () => remove(k) },
                    ]}
                  />
                </View>
              </View>
            </Reveal>
          </SwipeRow>
        );
      })}
    </View>
  ) : (
    <View style={{ gap: 10 }}>
      <Muted>Your first take will appear here. The backing track plays through once, including the outro.</Muted>
    </View>
  );

  // More takes stacked on the picked one, and bars of it swapped for bars of another take.
  const others = take ? project.takes.filter((k) => stacks(take, k)) : [];
  const layered = take ? layersOf(project, take) : [];
  const free = others.filter((k) => !layered.some((l) => l.takeId === k.id));
  const swaps = take ? compOf(project, take) : [];
  const bar = barSeconds(project.beat.bpm);
  const bars = take && bar ? Math.min(32, Math.max(1, Math.ceil(Math.max(take.durationSec, ...others.map((k) => k.durationSec)) / bar))) : 0;
  const tint = (k: Take) => TINTS[project.takes.indexOf(k) % TINTS.length];
  const numberOf = (id: string) => project.takes.find((k) => k.id === id)?.number ?? '';
  /** Changes one layer. Dragging its level or pan is one step to undo; `what` names the control. */
  const editLayer = (id: string, patch: Partial<Layer>, what?: 'level' | 'pan') =>
    setLayers(
      project.id,
      (all) => all.map((l) => (l.takeId === id ? { ...l, ...patch } : l)),
      `Changed take ${numberOf(id)}'s ${what ?? 'part'}`,
      what && `${id}:${what}`,
    );
  const stack = take && others.length > 0 && (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 4 }}>
        <Eyebrow>Layers</Eyebrow>
        <Muted size={13}>Stack other takes on take {take.number}: a double under the lead, ad-libs off to one side, a hook on top.</Muted>
      </View>
      {layered.map((l) => (
        <View key={l.takeId} style={{ gap: 2, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: C.border }}>
          <View style={[s.row, s.between, { gap: 8, minHeight: 40 }]}>
            <Txt size={15} w="semi">
              Take {l.take.number}
            </Txt>
            <Chip
              label="Remove"
              onPress={() => setLayers(project.id, (all) => all.filter((x) => x.takeId !== l.takeId), `Removed the layer of take ${l.take.number}`)}
              style={{ paddingHorizontal: 12 }}
            />
          </View>
          <Segmented
            options={ROLES}
            value={ROLE_LABEL[l.role]}
            onChange={(v) => editLayer(l.takeId, { role: ROLE_OF[v], ...LAYER_START[ROLE_OF[v]] })}
            variant="compact"
          />
          <SliderRow
            label={`Take ${l.take.number} level`}
            value={l.level}
            display={`${l.level}`}
            onChange={(level) => editLayer(l.takeId, { level }, 'level')}
            labelWidth={110}
            valueWidth={40}
          />
          <SliderRow
            label={`Take ${l.take.number} pan`}
            value={l.pan}
            min={-100}
            max={100}
            step={5}
            reset={0}
            display={l.pan === 0 ? 'Centre' : l.pan < 0 ? `L ${-l.pan}` : `R ${l.pan}`}
            onChange={(pan) => editLayer(l.takeId, { pan }, 'pan')}
            labelWidth={110}
            valueWidth={56}
          />
        </View>
      ))}
      {free.length > 0 && (
        <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
          {free.map((k) => (
            <Chip
              key={k.id}
              label={`Layer take ${k.number}`}
              onPress={() => setLayers(project.id, (all) => [...all, { takeId: k.id, role: 'double', ...LAYER_START.double }], `Layered take ${k.number}`)}
              style={{ paddingHorizontal: 14 }}
            />
          ))}
        </View>
      )}
      {bars > 1 && (
        <View style={{ gap: 8 }}>
          <View style={{ gap: 4 }}>
            <Eyebrow>Best bars</Eyebrow>
            <Muted size={13}>Tap a bar to have it play from another take.</Muted>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {Array.from({ length: bars }, (_, i) => {
              const from = swaps.find((c) => c.bar === i)?.take ?? take;
              // Each tap moves the bar on to the next take that has it, and round to the picked take again.
              const order = [take, ...others.filter((k) => k.durationSec > i * (bar ?? 1))];
              const next = order[(order.indexOf(from) + 1) % order.length];
              return (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={`Bar ${i + 1}, from take ${from.number}`}
                  onPress={() => setCompBar(project.id, i, next.id === take.id ? null : next.id)}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 10,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: from.id === take.id ? C.dim : tint(from),
                  }}
                >
                  <Txt size={11} color={from.id === take.id ? C.muted : C.bg}>
                    {i + 1}
                  </Txt>
                  <Txt size={13} w="semi" color={from.id === take.id ? C.text : C.bg}>
                    T{from.number}
                  </Txt>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );

  const editor = useRef<ComponentRef<typeof TextInput>>(null);
  const lyricPanel = useLyricPanel(wide);
  const lyricStyle = useLyricStyle(width >= 600);
  const hasLyrics = project.lyrics.trim().length > 0;
  const editing = hasLyrics || writing;
  const lyrics = editing ? (
    <View style={{ gap: 8, flexGrow: 1 }}>
      <View style={[s.row, s.between, { gap: 6 }]}>
        <Txt w="heavy" size={wide ? 31 : 23} ls={-0.045} style={{ flexShrink: 1 }}>
          Lyrics
        </Txt>
        <View style={[s.row, { gap: 0 }]}>
          {history.undo?.kind === 'lyrics' && (
            <Action compact icon={Undo2} size={18} label="Undo typing" onPress={() => undoSong(project.id)} />
          )}
          <LyricSizeControls onResize={() => editor.current?.focus()} />
        </View>
      </View>
      <TextInput
        ref={editor}
        accessibilityLabel="Lyrics"
        multiline
        autoFocus={writing}
        value={project.lyrics}
        onChangeText={(text) => setLyrics(project.id, text)}
        // While it is being typed in the editor stays, even emptied to start again.
        onFocus={() => setWriting(true)}
        placeholder="Write the bars here. They stay with the song when you finish it, and the first line can caption a snippet."
        placeholderTextColor={C.muted}
        selectionColor={C.accent}
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
        style={{
          ...lyricStyle,
          ...lyricScroll,
          flexGrow: 1,
          minHeight: wide ? 132 : 240,
          paddingVertical: 10,
          textAlignVertical: 'top',
        }}
      />
    </View>
  ) : (
    <View style={{ gap: 8 }}>
      <Btn kind="outline" label="Add lyrics" onPress={() => (setWriting(true), setTab('Lyrics'))} style={{ flex: 0, minHeight: 52 }} />
      <Muted size={13}>
        They stay with the song when you finish it, show big on the mic screen while you rap, and the first line can caption a snippet.
      </Muted>
    </View>
  );
  const compact = width < 600;
  const tabs = (
    <Tabs
      items={SONG_TABS}
      value={tab}
      spread={compact}
      onChange={(next) => {
        if (audition) {
          song.stop();
          preview(null);
        }
        if (tab === 'Mix' && song.t.side === 'b') song.setSide('a');
        if (next === 'Lyrics') setWriting(true);
        setTab(next);
      }}
    />
  );
  const timeline = (
    <>
      <View style={[s.row, s.between]}>
        <View style={{ flex: 1 }}>
          <SongHeader project={project} />
        </View>
        <Action icon={Share} compact={compact} label="Share" onPress={() => router.push('/export')} />
      </View>
      {!!audition && (
        <Txt color={C.accent} w="semi">
          Previewing take {audition.number} · Take {take?.number} is still the lead
        </Txt>
      )}
      <Timeline preview={!!audition} folded={tab !== 'Takes'} key={listening.takeId ?? 'beat'} project={listening} song={song} />
      {tabs}
      {wide && (
        <View style={[s.row, s.between]}>
          <Muted size={14}>
            {song.busy
              ? 'Rendering audio…'
              : audition
                ? 'Preview · Take ' + audition.number
                : take
                  ? 'Take ' + take.number + (song.t.side === 'b' ? ' · Raw' : ' · Polished')
                  : 'Backing track'}
          </Muted>
          <NavLink to="/cover?finish=1">Save release</NavLink>
        </View>
      )}
    </>
  );
  const inspector = (
    <>
      {wide && !(tab === 'Lyrics' && editing) && (
        <Txt w="heavy" size={31} ls={-0.045}>
          {tab}
        </Txt>
      )}
      {tab === 'Takes' && <SongUndo projectId={project.id} />}
      {tab === 'Takes' && (
        <>
          {takes}
          {!audition && stack}
          {!project.beat.voiceOnly && <BeatCard project={project} open={details} onToggle={() => setDetails(!details)} />}
        </>
      )}
      {tab === 'Lyrics' && lyrics}
      {tab === 'Mix' && <MixPanel project={project} song={song} />}
      {/* On a phone Mix ends with its own Save release (MixPanel), so this one is for Takes alone. */}
      {!wide && tab === 'Takes' && <Btn kind="outline" label="Save release" to="/cover?finish=1" />}
      {tab === 'Rework' && (
        <>
          <RemixPrompt project={project} />
          <Action
            icon={Share}
            variant="primary"
            label={sunoAvailable ? 'Preview for Suno' : 'Export audio'}
            onPress={() => router.push(sunoAvailable ? '/export?suno=preview' : '/export')}
          />
          <Muted size={13}>The full mix and title go to Suno only after you confirm. Paste your prompt separately.</Muted>
          {!project.beat.voiceOnly && (
            <Action icon={Repeat2} variant="outline" label="Repeating arrangement" onPress={() => router.push('/vocals?arrange=1')} />
          )}
        </>
      )}
    </>
  );
  const pad = wide ? 30 : lyricPanel.padding;
  const { t } = song;
  return (
    <>
      <View style={{ flex: 1, minHeight: 0, flexDirection: 'row' }}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: pad, gap: compact ? 10 : 18, ...(!wide && tab === 'Lyrics' ? { flexGrow: 1 } : { paddingBottom: 45 }) }}
        >
          {timeline}
          {!wide && inspector}
        </ScrollView>
        {wide && (
          <ScrollView
            key={tab}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            showsVerticalScrollIndicator={false}
            style={{
              width: tab === 'Lyrics' ? lyricPanel.width : Math.min(430, Math.max(366, width * 0.295)),
              flexGrow: 0, flexShrink: 0, borderLeftWidth: 1, borderColor: C.line,
            }}
            contentContainerStyle={{ padding: lyricPanel.padding, gap: 16, ...(tab === 'Lyrics' ? { flexGrow: 1 } : { paddingBottom: 45 }) }}
          >
            {inspector}
          </ScrollView>
        )}
      </View>
      <View
        style={[
          s.row,
          {
            minHeight: compact ? 78 : 90,
            paddingHorizontal: compact ? 14 : 30,
            gap: compact ? 8 : 18,
            borderTopWidth: 1,
            borderColor: C.line,
            backgroundColor: '#101111',
          },
        ]}
      >
        {!compact && <Action icon={SkipBack} label="Back to start" compact disabled={!t.loaded} onPress={() => song.seek(0)} />}
        <RoundPlay size={compact ? 46 : 54} playing={t.playing} disabled={!song.mix} onPress={song.toggle} />
        {width >= 365 && <Action compact icon={Repeat2} label="Repeat playback" selected={repeat} onPress={() => setRepeat(!repeat)} />}
        <Txt w="clock" size={compact ? 21 : 32} style={{ flex: 1, fontVariant: ['tabular-nums'] }}>
          {timecode(t.position)}
        </Txt>
        <Action
          icon={Mic}
          label={compact && width < 420 ? 'Record' : 'Record vocals'}
          variant="primary"
          style={{ paddingHorizontal: compact ? 14 : 30 }}
          onPress={() => {
            if (project.loop.bars) patchProject(project.id, { loop: { bars: 0, startBar: 0 } }, false);
            router.push('/vocals');
          }}
        />
      </View>
      <UndoToast lift={84} projectId={project.id} />
    </>
  );
}

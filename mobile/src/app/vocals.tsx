import { whyNotSaved } from '@/data/saveError';
import { type ComponentRef, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { AlignLeft, SlidersHorizontal, SkipBack } from 'lucide-react-native';
import { Action } from '@/ui/Actions';
import { Reveal } from '@/ui/Logo';
import { VocalInput } from '@/ui/VocalInput';
import { useLyricPanel } from '@/ui/LyricSize';
import { VocalLyrics } from '@/ui/VocalLyrics';
import { TOP_NAV_HEIGHT } from '@/ui/tabs';
import type { Section } from '@/dsp/replace';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { sessionArtist } from '@/data/artists';
import { artistOf } from '@/data/songs';
import type { LoopChoice } from '@/data/model';
import { activeTake, deleteTake, patchProject, setProfile, useLibrary, useProject } from '@/data/store';
import { fileBase } from '@/data/exporting';
import { SAVED_TO, saveFiles } from '@/data/files';
import { barSeconds, barsIn, getMix, loadPcm, loopSeconds, saveTake } from '@/data/studio';
import { encodeWav } from '@/dsp/wav';
import { engineState, inputAllowed, openInput, play, seek, toggle, startTake, stopTake, stopTransport, useEngine, wake } from '@/engine/engine';
import type { RecordedTake } from '@/engine/types';
import { NoSong } from '@/ui/AddBeat';
import { setArtistViewOpen } from '@/ui/artistViewOpen';
import {
  Btn,
  Card,
  Chip,
  Eyebrow,
  Field,
  Muted,
  NavLink,
  Pulse,
  RoundPlay,
  Screen,
  SeekTrack,
  Segmented,
  StopButton,
  TopBar,
  Txt,
  s,
} from '@/ui/kit';
import { NATIVE, reduceMotion } from '@/ui/motion';
import { OnTheMic } from '@/ui/OnTheMic';
import { MicSetup } from '@/ui/MicSetup';
import { useTiming } from '@/ui/timing';
import { WindowTrack } from '@/ui/WindowTrack';
import { success, thump } from '@/ui/haptics';
import { useArmed, useOnScreen, useRecordingGuard, useStopOnLeave, useTask, useTransport } from '@/ui/hooks';
import { recordState, setRecordControl } from '@/ui/recordControl';
import { SongHeader } from '@/ui/SongHeader';
import { C, clock, plural, timecode } from '@/ui/theme';
import { useBar, useRoomy, useWide } from '@/ui/wide';

const LENGTHS = ['Full track', '8 bars', '16 bars'] as const;
type Length = (typeof LENGTHS)[number];
const toBars = (l: Length): LoopChoice['bars'] => (l === '8 bars' ? 8 : l === '16 bars' ? 16 : 0);
const toLength = (b: LoopChoice['bars']): Length => (b === 8 ? '8 bars' : b === 16 ? '16 bars' : 'Full track');
// What the next take is: one more in the list, a new second half for the picked take, or a layer stacked on it.
type TakeMode = 'New take' | 'Punch in' | 'Layer';

/** A row that leads one step further in: its name, what is set there now, and a chevron. */
function Drill({ title, summary, onPress }: { title: string; summary: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${summary}`}
      onPress={onPress}
      style={({ pressed }) => [
        s.row,
        s.between,
        {
          minHeight: 48,
          gap: 12,
          borderTopWidth: 1,
          borderTopColor: C.line,
          borderBottomWidth: 1,
          borderBottomColor: C.line,
          opacity: pressed ? 0.6 : 1,
        },
      ]}
    >
      <Txt size={15} w="semi">
        {title}
      </Txt>
      <View style={[s.row, { gap: 8, flexShrink: 1 }]}>
        <Txt size={13} color={C.muted} numberOfLines={1} style={{ flexShrink: 1 }}>
          {summary}
        </Txt>
        <Txt size={20} color={C.muted} lh={1}>
          ›
        </Txt>
      </View>
    </Pressable>
  );
}

/** A page stepping in from the right as it is opened. With motion reduced it only fades. */
function SlideIn({ children }: { children: ReactNode }) {
  const [at] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(at, { toValue: 1, duration: reduceMotion() ? 100 : 200, useNativeDriver: NATIVE }).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The page is clipped while it moves, so it never makes the screen wider than it is.
  return (
    <View style={{ overflow: 'hidden' }}>
      <Animated.View
        style={{
          gap: 14,
          opacity: at,
          transform: [{ translateX: reduceMotion() ? 0 : at.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }],
        }}
      >
        {children}
      </Animated.View>
    </View>
  );
}

/** A recording on its way into the song, with what is needed to store it. */
type Pending = {
  section?: Section;
  recorded: RecordedTake;
  origin: 'kept' | 'recorded';
  punchAtSec?: number;
  layer?: boolean;
  note?: string;
  /** The take this one is a redo of, which it takes the place of once it is saved. */ replaces?: { id: string; number: number };
};
/** What to say when the microphone goes away in the middle of a take. */
const LOST = {
  disconnected: 'The microphone was disconnected, so recording stopped.',
  muted: 'The microphone was muted, so recording stopped.',
};

export default function Vocals() {
  const project = useProject();
  const settings = useLibrary((l) => l.settings);
  const input = useEngine((e) => e.input);
  const take = useEngine((e) => e.take);
  const task = useTask();
  const [punch, setPunch] = useState(false);
  // Recording on top of the picked take: it plays along with the beat, and the new take joins it as a layer.
  const [layering, setLayering] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  // The number of the take just saved, while what `saved` says is about it: it is then shown as a card that plays it, not a line of text.
  const [madeNumber, setMadeNumber] = useState<number | null>(null);
  // A take that could not be written to storage. It stays here until it is saved, exported or dropped.
  const [unsaved, setUnsaved] = useState<Pending | null>(null);
  // Which page of this screen is showing: recording, or the session's setup one step in.
  const [page, setPage] = useState<'record' | 'setup' | 'mic'>('record');
  const [hidden, hideLyrics] = useState(false);
  const [focus, focusLyrics] = useState(false);
  const expanded = focus && !!project?.lyrics.trim() && !unsaved && !task.error;
  const studio = useRef<ComponentRef<typeof ScrollView>>(null);
  useStopOnLeave();
  const finishing = useRef(false);
  // Set while a take is being redone: the take the new one will replace.
  const redoing = useRef<{ id: string; number: number } | null>(null);
  const [dropArmed, armDrop, disarmDrop] = useArmed();
  const [onScreen, setOnScreen] = useState(false);
  // The artist view: this screen as the person at the mic needs it, with the navigation put away.
  const [booth, setBooth] = useState(false);
  const inBooth = useRef(false);
  useLayoutEffect(() => {
    inBooth.current = booth;
  });
  const who = useLibrary((l) => sessionArtist(l)?.name ?? null);
  const ownName = useLibrary((l) => l.profile.artist);
  // The name is asked for once, here, after the first take: it is not needed before there is something to put it on.
  const nameAsked = useLibrary((l) => !!l.profile.nameAsked);
  const [nameDraft, setNameDraft] = useState('');
  const heard = useTransport(`booth:${project?.id}`);
  const hearing = heard.playing;
  useEffect(() => {
    setArtistViewOpen((booth || expanded) && onScreen);
    return () => setArtistViewOpen(false);
  }, [booth, expanded, onScreen]);
  const live = input.status === 'ready';
  const mode = take.mode;
  const wide = useWide();
  const lyricPanel = useLyricPanel(wide);
  const roomy = useRoomy();
  const insets = useSafeAreaInsets();
  const tabBar = useBar();
  const { height, width } = useWindowDimensions();

  useOnScreen(() => {
    let focused = true;
    void inputAllowed().then((ok) => void (ok && focused && engineState().input.status !== 'ready' && openInput(settings.inputId, 'mic')));
    if (project) void loadPcm(project.beat.key).catch(() => {});
    setOnScreen(true);
    // Coming back from elsewhere, such as the guided setup, lands on recording again.
    setPage('record');
    return () => {
      focused = false;
      setOnScreen(false);
      setRecordControl(null);
      // Leaving mid-take drops it, the same as the capture screen.
      stopTake(false);
    };
  });

  const params = useLocalSearchParams<{ start?: string; end?: string; lead?: string; arrange?: string }>();
  const [arranging, arrange] = useState(!!params.arrange);
  const [setup, showSetup] = useState(!!params.arrange);
  const previewId = `rehearse:${project?.id}:${project?.loop.bars}:${project?.loop.startBar}:${params.start}:${params.end}`;
  const rehearsal = useTransport(previewId);
  useEffect(() => {
    const id = project?.id;
    return () => {
      const playing = engineState().transport.id;
      if (playing === previewId || playing === 'booth:' + id) stopTransport();
    };
  }, [previewId, project?.id]);
  // Advanced arrangements belong to the explicit Rework entry, never a new
  // full-track recording. A stored take always retains its own arrangement.
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!onScreen || !project || opened.current === project.id) return;
    if (!params.arrange && project.loop.bars) patchProject(project.id, { loop: { bars: 0, startBar: 0 } }, false);
    opened.current = project.id;
  }, [onScreen, params.arrange, project]);
  const start = Number(params.start),
    end = Number(params.end);
  const section =
    project && params.lead && params.lead === project.takeId && start >= 0 && end > start && end <= project.beat.durationSec + 0.001
      ? { start, end, lead: params.lead }
      : undefined;
  const offset = section ? Math.max(0, section.start - 2) : 0;
  const loop = project && !section ? loopSeconds(project.beat, project.loop) : null;
  const bar = barSeconds(project?.beat.bpm ?? null);
  const total = project ? barsIn(project.beat) : 0;
  const previous = activeTake(project);
  const span = loop ? loop.end - loop.start : (project?.beat.durationSec ?? 1);
  const cells = loop ? loop.bars : 16;
  const canPunch =
    !!loop &&
    !!bar &&
    !!previous &&
    previous.phaseSec < 0.001 &&
    previous.loop.bars === project?.loop.bars &&
    previous.loop.startBar === project?.loop.startBar;
  const punchBar = loop ? Math.floor(loop.bars / 2) : 0;
  // A layer has to line up with the picked take bar for bar, so it is recorded over the same stretch.
  const canLayer =
    !section &&
    !!previous &&
    previous.phaseSec < 0.001 &&
    previous.loop.bars === project?.loop.bars &&
    previous.loop.startBar === project?.loop.startBar;
  const timing = useTiming();
  const latencyMs = timing.ms;
  // One bar of clicks before recording, at the beat's tempo when it is known.
  // Every take starts with a count-in; an older setting that turned it off is no longer read.
  const countIn = true;
  const beatSec = bar ? bar / 4 : 0.5;
  const counting = mode === 'recording' && take.lead > 0;
  const count = counting ? Math.max(1, Math.ceil(take.lead / beatSec - 0.05)) : 0;

  useRecordingGuard(mode === 'recording' || !!unsaved || task.busy);
  useEffect(() => {
    if (mode === 'recording' || saved || unsaved || task.error) studio.current?.scrollTo({ y: 0, animated: false });
  }, [mode, saved, unsaved, task.error]);
  // A take that could not be saved needs the owner: what to do with it is on the full screen.
  if (unsaved && booth) setBooth(false);

  /** Writes a recording into the song. If storage refuses it, the recording is kept in hand. */
  const store = async (pending: Pending, then?: () => void) => {
    if (!project) return;
    let made;
    try {
      made = await saveTake(project.id, pending.recorded, {
        latencyMs,
        section: pending.section,
        origin: pending.origin,
        punchAtSec: pending.punchAtSec,
        layer: pending.layer ? 'adlib' : undefined,
      });
    } catch (e) {
      setUnsaved(pending);
      throw new Error(`That take could not be saved. ${whyNotSaved(e)} It is still here.`);
    }
    focusLyrics(false);
    setUnsaved(null);
    if (!made) throw new Error('That take was too short to keep.');
    // A redo takes the place of the take it redid, once it is safely in. Undo on the Takes tab brings the old one back.
    if (pending.replaces) deleteTake(project.id, pending.replaces.id);
    success();
    setMadeNumber(made.number);
    setSaved(
      `${pending.note ? `${pending.note} ` : ''}Take ${made.number} saved${pending.layer ? ' as a layer' : pending.replaces ? ` in place of take ${pending.replaces.number}` : ''} · ${clock(made.durationSec)}${made.clipped ? ' · the mic clipped, back off a little' : ''}`,
    );
    setPunch(false);
    // In the artist view a saved take stays on this screen: the mix is the owner's to open.
    if (!inBooth.current) then?.();
  };

  // `lost` is why the microphone went away, when that is what ended the take.
  const finish = async (then?: () => void, lost?: string) => {
    if (!project || finishing.current) return;
    // Stopped during the count-in: nothing has been recorded yet, so it is simply called off.
    if (counting) {
      redoing.current = null;
      stopTake(false);
      if (lost) task.setError(`${lost} Nothing had been recorded yet.`);
      return;
    }
    // Only a take being recorded is saved.
    if (mode !== 'recording') return void stopTake(false);
    finishing.current = true;
    thump();
    const recorded = stopTake(true);
    const replaces = redoing.current ?? undefined;
    redoing.current = null;
    await task.run(async () => {
      if (!recorded)
        throw new Error(lost ? `${lost} Nothing had been recorded yet.` : 'Nothing was recorded. Check the microphone level and try again.');
      if (recorded.peak < 0.003)
        throw new Error(
          lost
            ? `${lost} What was recorded up to then was silent, so it was not kept.`
            : 'That take was silent. Check that the right microphone is picked under Mic and timing, then try again.',
        );
      const layer = !replaces && layering && canLayer;
      if (section) recorded.phaseSec += offset;
      await store(
        {
          recorded,
          section,
          note: lost,
          origin: 'recorded',
          punchAtSec: !layer && !replaces && punch && canPunch && bar ? punchBar * bar : undefined,
          layer,
          replaces,
        },
        layer ? () => router.push('/song') : then,
      );
      setLayering(false);
    });
    finishing.current = false;
  };

  const retry = () => unsaved && task.run(() => store(unsaved));
  const saveAsFile = () =>
    unsaved &&
    project &&
    task.run(async () => {
      const name = await saveFiles([
        {
          name: `${fileBase(project.name)} take.wav`,
          data: encodeWav([unsaved.recorded.mono], unsaved.recorded.sampleRate, 24),
          type: 'audio/wav',
        },
      ]);
      if (!name) throw new Error('This device could not save the file either. Free some space, then try again.');
      setUnsaved(null);
      setMadeNumber(null);
      setSaved(`Saved to ${SAVED_TO} as ${name}. It is not in this song.`);
    });

  // Editing lyrics can leave another Vocals route mounted underneath this one.
  // Only the visible route owns the engine's single take, including recovery on input loss.
  useEffect(() => {
    if (!onScreen || !take.ended || mode === 'idle') return;
    // Like a take stopped by hand, it stays on this screen, where it can be played, mixed or redone.
    if (mode === 'recording') void finish();
    else stopTake(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onScreen, take.ended]);

  // The microphone went away mid-take: unplugged, switched off, muted, or taken by a call. The
  // engine has already stopped the beat. A recording is saved up to that point, so nothing sung
  // is lost, and the artist is told why it stopped.
  useEffect(() => {
    if (!onScreen || !take.lost || mode === 'idle') return;
    if (mode === 'recording') void finish(undefined, LOST[take.lost]);
    else {
      stopTake(false);
      task.setError(LOST[take.lost].replace(', so recording stopped', ''));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onScreen, take.lost]);

  // While a take runs, or one is waiting to be saved, the navigation steps aside: it is told so here.
  const control = recordState(live, mode);
  useEffect(() => {
    if (onScreen && project) setRecordControl({ state: control, busy: task.busy || !!unsaved, holding: !!unsaved });
  }, [onScreen, project, control, task.busy, unsaved]);

  if (!project || project.saved) return <NoSong heading="Record" title="Nothing to record over yet" about="Add a beat, then come back here and rap over it." />;

  // Rehearsal uses the playback transport so it can pause, seek and play
  // before microphone permission. Starting a take always cues the count-in.
  const preview = (from = 0, autoplay = true) => {
    if (task.busy || mode !== 'idle' || unsaved) return;
    void task.run(async () => {
      wake();
      const beat = await loadPcm(project.beat.key);
      const startSec = loop?.start ?? offset;
      const endSec = loop?.end ?? section?.end;
      const channels =
        loop || section
          ? beat.channels.map((channel) =>
              channel.subarray(Math.round(startSec * beat.sampleRate), endSec === undefined ? undefined : Math.round(endSec * beat.sampleRate)),
            )
          : beat.channels;
      await play(previewId, { a: { channels, sampleRate: beat.sampleRate }, from, autoplay, loop: !!loop });
    });
  };

  const begin = (plain = false) =>
    task.run(async () => {
      wake();
      thump();
      setSaved(null);
      setMadeNumber(null);
      showSetup(false);
      stopTransport();
      const stacking = !plain && layering && canLayer;
      const beat = stacking ? await getMix(project) : await loadPcm(project.beat.key);
      // Hold the mic through round-trip latency after the selected section.
      const audio = section
        ? {
            sampleRate: beat.sampleRate,
            channels: beat.channels.map((channel) => {
              const first = Math.round(offset * beat.sampleRate);
              const length = Math.round((section.end - offset + latencyMs / 1000) * beat.sampleRate);
              const out = new Float32Array(length);
              out.set(channel.subarray(first, first + length));
              return out;
            }),
          }
        : beat;
      await startTake(
        'recording',
        audio,
        loop && !stacking ? { start: loop.start, end: loop.end } : null,
        countIn ? { beats: 4, beatSec } : undefined,
      );
    });

  /** The record button on this screen: starts a take, or stops the one running. */
  const record = () => {
    // A take that is still waiting to be saved comes first: recording again would replace it.
    if (task.busy || unsaved) return;
    if (mode === 'recording') return void finish();
    redoing.current = null;
    if (live) void begin();
  };

  /** Records the picked take again. The new one takes its place; it is a plain take, not a layer or a punch-in. */
  const redo = () => {
    if (task.busy || unsaved || !live || !previous || mode === 'recording') return;
    redoing.current = { id: previous.id, number: previous.number };
    setLayering(false);
    setPunch(false);
    void begin(true);
  };

  /** Plays the take just made, mixed as the song is now, or stops it. For the artist view, which stays on this screen. */
  const hearLast = () =>
    hearing
      ? stopTransport()
      : task.run(async () => {
          wake();
          const mix = await getMix(project);
          await play(`booth:${project.id}`, { a: { channels: mix.channels, sampleRate: mix.sampleRate }, autoplay: true });
        });

  const active = mode !== 'idle';
  const recording = mode === 'recording';
  const within = active ? (loop ? take.elapsed % span : Math.min(span, take.elapsed)) : rehearsal.loaded ? rehearsal.position : 0;
  const position = within + offset;
  const hasWords = !!project.lyrics.trim();
  const result = !!saved && madeNumber !== null && previous?.number === madeNumber && !booth && !active && !unsaved && !task.error;
  const showWords = hasWords && !unsaved && (expanded || (!hidden && (wide || (!result && !setup && !task.error && !(booth && saved)))));
  const condensed = !wide && showWords;
  const controls = !booth && !active && !unsaved;
  const cell = active && !counting ? Math.min(cells - 1, Math.floor(((within + offset) / span) * cells)) : -1;
  const pass = Math.floor(take.elapsed / span) + 1;
  // The beat under the loop, for drawing: the slice of its waveform that the bars cover.
  const beatWave = project.beat.wave;
  const wave =
    loop && project.beat.durationSec > 0
      ? beatWave.slice(
          Math.floor((loop.start / project.beat.durationSec) * beatWave.length),
          Math.max(1, Math.ceil((loop.end / project.beat.durationSec) * beatWave.length)),
        )
      : beatWave;
  const first = (loop?.startBar ?? 0) + 1;
  // Which bars the next take is recorded over. Takes already made keep the bars they were recorded over.
  const setLoop = (patch: Partial<LoopChoice>) => !active && patchProject(project.id, { loop: { ...project.loop, ...patch } }, false);
  const length = toLength(project.loop.bars);
  // The loop can sit elsewhere in the beat when the beat is longer than it. Where it sits is the session owner's choice.
  const movable = !booth && !rehearsal.playing && !!loop && !!bar && total > loop.bars;
  const lead = loop ? loop.start - loop.startBar * (bar ?? 0) : 0;
  /** The bar a loop would start on, for a place in the beat (0–1): the nearest fourth bar that leaves room for the loop. */
  const barAt = (f: number) =>
    loop && bar ? Math.max(0, Math.min(total - loop.bars, Math.round((f * project.beat.durationSec - lead) / bar / 4) * 4)) : 0;
  const big = wide || roomy;
  const compact = height < 760 || condensed;
  const button = booth && height >= 540 ? 140 : big ? 66 : 54;

  // The artist view is this same screen, handed to whoever is at the mic: their name in place of the song's details.
  const header = booth ? (
    <View style={[s.row, s.between, { gap: 16, minHeight: 56 }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt size={big ? 40 : 28} w="display" ls={-0.02} lh={1.1} numberOfLines={1}>
          {who ?? artistOf(project, { artist: ownName })}
        </Txt>
        <Txt size={big ? 17 : 15} color={C.muted} numberOfLines={1}>
          {project.name}
        </Txt>
      </View>
      {/* Leaving mid-take would drop the take, so the way out waits for it to end. */}
      {!recording && (
        <Chip
          label="Exit artist view"
          onPress={() => (stopTransport(), stopTake(false), setBooth(false))}
          style={{ paddingHorizontal: 16, minHeight: 48, borderRadius: 24 }}
        />
      )}
    </View>
  ) : (
    <SongHeader compact={!big && !showWords} project={project} locked={active || !!unsaved} />
  );

  const waveHeight = condensed ? (big ? 92 : 52) : Math.min(big ? 186 : 110, Math.max(54, height * (recording ? 0.13 : 0.16)));
  const scale = movable && !active ? project.beat.durationSec : span;
  const micHeight = condensed ? (recording ? 46 : 0) : recording ? Math.min(190, height * 0.2) : Math.min(88, height * 0.09);
  const showOptions = !section && controls && !project.beat.voiceOnly;
  const player = (
    <View style={{ gap: compact ? 5 : 10 }}>
      <View style={[s.row, { gap: 10, flexWrap: 'wrap' }]}>
        <View style={{ flex: 1 }}>
          <Eyebrow>
            {loop
              ? `Loop · bars ${first}–${first + loop.bars - 1}${movable ? ` of ${total}` : ''}`
              : section
                ? 'Replace vocal · ' + timecode(start) + ' – ' + timecode(end)
                : 'Full track'}
          </Eyebrow>
        </View>
        {movable && !active && <Muted size={13}>Drag to move</Muted>}
        {active && loop && !counting && (
          <Txt size={13} w="semi" color={C.recText}>
            Bar {first + cell} · pass {pass}
          </Txt>
        )}
      </View>
      <View style={[s.row, { gap: 8 }]}>
        {movable && !active && loop && bar ? (
          // At rest the whole beat is drawn, with the loop as a window on it that drags to another stretch, four bars at a time.
          <View style={{ flex: 1 }}>
            <WindowTrack
              peaks={beatWave}
              height={waveHeight}
              from={loop.start / project.beat.durationSec}
              span={(loop.end - loop.start) / project.beat.durationSec}
              snap={(f) => (lead + barAt(f) * bar) / project.beat.durationSec}
              onMove={(f) => setLoop({ startBar: barAt(f) })}
              label="Where the loop sits in the beat"
              say={(f) => `Bars ${barAt(f) + 1} to ${barAt(f) + loop.bars} of ${total}`}
            />
          </View>
        ) : (
          <SeekTrack
            dense
            peaks={wave}
            height={waveHeight}
            progress={position / span}
            rest={C.accent}
            played={recording ? C.rec : C.text}
            disabled={active || !!unsaved || task.busy}
            onSeek={(f) => {
              const target = Math.max(0, Math.min(f * span, section?.end ?? span) - offset);
              if (rehearsal.loaded) seek(target);
              else preview(target, false);
            }}
            label={loop ? 'Place in the loop' : 'Place in the beat'}
            duration={span}
            style={{ flex: 1 }}
          />
        )}
      </View>
      {!condensed && (
        <View aria-hidden style={{ gap: 3 }}>
          <View style={[s.row, s.between, { gap: 0 }]}>
            {Array.from({ length: 33 }, (_, i) => (
              <View key={i} style={{ width: 1, height: i % 8 === 0 ? 9 : 4, backgroundColor: i % 8 === 0 ? C.muted : C.borderStrong }} />
            ))}
          </View>
          <View style={[s.row, s.between]}>
            {[0, 1, 2, 3, 4].map((i) => (
              <Txt key={i} color={C.muted} size={11}>
                {clock((scale * i) / 4)}
              </Txt>
            ))}
          </View>
        </View>
      )}
      {section && !recording && <Muted size={13}>Sing after the lead-in. A new take keeps the rest of your vocal unchanged.</Muted>}
    </View>
  );
  const arrangement = showOptions && (
    <View style={{ gap: 8 }}>
      <NavLink tone="quiet" size={14} onPress={() => arrange(!arranging)}>
        {arranging ? 'Close recording options' : 'Recording options'}
      </NavLink>
      {arranging && (
        <>
          <Muted size={13}>
            Full track plays once. With 8 or 16 bars, the selected beat repeats until the last vocal ends. Sharing uses that arrangement.
          </Muted>
          {bar ? (
            <Segmented options={LENGTHS} value={length} onChange={(l) => setLoop({ bars: toBars(l) })} variant="compact" />
          ) : (
            <Muted size={13}>Set the tempo in beat details to loop 8 or 16 bars.</Muted>
          )}
          {movable && loop && (
            <View pointerEvents={active ? 'none' : 'auto'} style={[s.row, s.between, { opacity: active ? 0.35 : 1 }]}>
              <NavLink size={13} style={{ minHeight: 28 }} onPress={() => setLoop({ startBar: Math.max(0, loop.startBar - 4) })}>
                Start 4 bars earlier
              </NavLink>
              <NavLink size={13} style={{ minHeight: 28 }} onPress={() => setLoop({ startBar: Math.min(total - loop.bars, loop.startBar + 4) })}>
                Start 4 bars later
              </NavLink>
            </View>
          )}
          {project.loop.bars > total && bar ? <Muted size={13}>This beat is {plural(total, 'bar')} long, so that is what loops.</Muted> : null}
        </>
      )}
    </View>
  );

  const toMix = () => (stopTransport(), stopTake(false), router.push('/playback'));

  // A take just saved takes the loop's place: it plays here, and from here it goes to the mix or is done again.
  // In the artist view the take is heard from the buttons under the record button instead.
  const resultCard = result && previous && (
    <Card style={[{ borderColor: C.accent }, wide ? { padding: 20, gap: 14, borderRadius: 24 } : { padding: 16, gap: 12 }]}>
      <View accessibilityRole="alert" style={[s.row, { gap: 10, alignItems: 'flex-start' }]}>
        <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 7, backgroundColor: C.accent }} />
        <Txt size={15} w="semi" lh={1.4} style={{ flex: 1 }}>
          {saved}
        </Txt>
      </View>
      <View style={[s.row, { gap: 8 }]}>
        <RoundPlay
          playing={hearing}
          disabled={task.busy}
          label={hearing ? `Stop take ${previous.number}` : `Play take ${previous.number}`}
          onPress={hearLast}
        />
        <SeekTrack
          peaks={previous.wave}
          height={wide ? 64 : 44}
          progress={heard.duration > 0 ? heard.position / heard.duration : 0}
          // Once the take is playing it can be moved through like any other track.
          disabled={!heard.loaded || heard.duration <= 0}
          onSeek={(f) => seek(f * heard.duration)}
          label={`Place in take ${previous.number}`}
          duration={previous.durationSec}
          style={{ flex: 1 }}
        />
      </View>
      <View style={[s.row, { gap: 10 }]}>
        <Btn label="Mix it" disabled={task.busy} onPress={toMix} style={{ flex: 1, minHeight: 52 }} />
        <Btn kind="outline" label="Redo" disabled={task.busy || !live} onPress={redo} style={{ flex: 1, minHeight: 52 }} />
      </View>
      <View style={[s.row, s.between, { gap: 12 }]}>
        <Muted size={13} style={{ flex: 1 }}>
          Plays here, polished over the beat. Redo replaces take {previous.number}.
        </Muted>
        <NavLink
          tone="quiet"
          size={13}
          w="semi"
          style={{ minHeight: 44, marginVertical: -8 }}
          onPress={() => (stopTransport(), setSaved(null), setMadeNumber(null))}
        >
          {loop ? 'Back to the loop' : 'Back to recording'}
        </NavLink>
      </View>
    </Card>
  );

  // One line that says where things stand, readable from a step back.
  const option =
    layering && canLayer
      ? `As a layer on take ${previous?.number}, which plays along`
      : punch && canPunch
        ? `Punching in at bar ${first + punchBar} of take ${previous?.number}`
        : null;
  // What the next take is, chosen right above the button that records it. Only the kinds that can be made over this loop are offered.
  const kinds: TakeMode[] = ['New take', ...(canPunch ? (['Punch in'] as const) : []), ...(canLayer ? (['Layer'] as const) : [])];
  const kind: TakeMode = layering && canLayer ? 'Layer' : punch && canPunch ? 'Punch in' : 'New take';
  const takeMode = live && controls && kinds.length > 1 && (
    <View style={{ gap: 8 }}>
      <Eyebrow>{madeNumber ? 'Next take' : 'This take'}</Eyebrow>
      <Segmented options={kinds} value={kind} onChange={(k) => (setPunch(k === 'Punch in'), setLayering(k === 'Layer'))} variant="compact" />
    </View>
  );

  const reviewing = heard.loaded && !!previous;
  const status = counting ? 'Cancel count-in' : recording ? 'Stop recording' : 'Start recording';
  const recordLabel = counting
    ? 'Cancel count-in'
    : recording
      ? booth
        ? 'Tap to stop'
        : 'Stop & save'
      : booth
        ? 'Tap to record'
        : result
          ? 'Record another'
          : section
            ? 'Replace vocal'
            : 'Record vocals';
  const connect = () => void openInput(settings.inputId, 'mic');
  const transport = (
    <View
      style={[
        s.row,
        {
          backgroundColor: '#101111',
          paddingHorizontal: big ? 30 : 14,
          minHeight: button + 26,
          gap: big ? 18 : 10,
          borderTopWidth: 1,
          borderColor: C.line,
        },
      ]}
    >
      {!recording && !unsaved && (
        <>
          {big && <Action compact label="Back to start" icon={SkipBack} disabled={!rehearsal.loaded && !heard.loaded} onPress={() => seek(0)} />}
          <RoundPlay
            size={big ? 54 : 44}
            disabled={task.busy}
            playing={hearing || rehearsal.playing}
            label={
              reviewing
                ? hearing
                  ? 'Pause playback'
                  : 'Resume playback'
                : (rehearsal.playing ? 'Pause' : 'Play') + (loop ? ' the loop' : ' the beat')
            }
            onPress={() => (reviewing || rehearsal.loaded ? toggle() : preview())}
          />
        </>
      )}
      {recording && <Pulse size={13} color={counting ? C.accent : C.rec} on={!counting} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt
          size={recording ? (big ? 48 : width < 380 ? 20 : 26) : big ? 32 : 21}
          w="clock"
          lh={1.08}
          numberOfLines={1}
          style={{ fontVariant: ['tabular-nums'] }}
        >
          {counting
            ? condensed || expanded || height < 800
              ? 'Count-in · ' + count
              : 'Get ready'
            : timecode(reviewing ? heard.position : active ? offset + take.elapsed : position)}
        </Txt>
        {recording && !counting && (
          <Txt size={12} color={C.recText} w="semi">
            Recording
          </Txt>
        )}
      </View>
      {unsaved ? (
        <Txt color={C.recText}>Take not saved</Txt>
      ) : recording || live ? (
        <>
          {(big || ((width >= 380 || recording) && !booth)) && (
            <View style={{ flexShrink: 1, minWidth: 0, alignItems: 'flex-end', maxWidth: big ? '45%' : 116 }}>
              <Txt w="semi" size={big ? 17 : 14} right>
                {recordLabel}
              </Txt>
              {big && !recording && <Muted size={13}>{option ?? '4-beat count-in'}</Muted>}
            </View>
          )}
          <View style={{ width: button + 20, alignItems: 'center' }}>
            <StopButton
              size={button}
              live={recording && !counting}
              halo={recording}
              recording={recording}
              disabled={task.busy || (!recording && !!input.muted)}
              label={status}
              onPress={record}
            />
          </View>
        </>
      ) : (
        <Btn
          label="Connect a microphone"
          size={big ? 17 : 14}
          busy={input.status === 'opening'}
          onPress={connect}
          style={{ flexShrink: 1, maxWidth: big ? undefined : '52%', minHeight: 52, paddingHorizontal: big ? 24 : 10 }}
        />
      )}
    </View>
  );

  // What sits under the record button: in the artist view, hearing the take just made, there and then; otherwise the way to the mix, and redoing the take.
  const after = !live ? null : booth ? (
    <View style={[s.row, { minHeight: 60, gap: 10 }]}>
      {!recording && (
        <>
          <Btn
            kind="outline"
            size={17}
            label={hearing ? 'Stop playing' : 'Hear the last take'}
            disabled={task.busy || project.takes.length === 0 || mode === 'listening'}
            onPress={hearLast}
            style={{ flex: 1, minHeight: 60, borderRadius: 18 }}
          />
          {previous && (
            <Btn
              kind="outline"
              size={17}
              label={`Redo take ${previous.number}`}
              disabled={task.busy}
              onPress={redo}
              style={{ flex: 1, minHeight: 60, borderRadius: 18 }}
            />
          )}
        </>
      )}
    </View>
  ) : previous && !active && !unsaved && !result ? (
    // Coming back to a song that has takes: the way to its mix, and another go at the picked take.
    <View style={[s.row, { gap: 10 }]}>
      <Btn kind="outline" label={`Mix take ${previous.number}`} disabled={task.busy} onPress={toMix} style={{ flex: 1, minHeight: 56 }} />
      {/* Another go at the same take: the new one takes its place, instead of adding to the list. */}
      <Btn kind="outline" label={`Redo take ${previous.number}`} disabled={task.busy} onPress={redo} style={{ flex: 1, minHeight: 56 }} />
    </View>
  ) : null;

  // Shown above the player, where it cannot end up below the fold.
  const message = (task.error || (saved && !result) || unsaved) && (
    <View
      accessibilityRole="alert"
      style={{
        gap: 12,
        padding: 14,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: task.error || unsaved ? C.rec : C.accent,
        backgroundColor: C.surface,
      }}
    >
      <Txt size={14} w="medium" color={task.error || unsaved ? C.recText : C.accent}>
        {task.error ?? saved ?? 'A take is waiting to be saved.'}
      </Txt>
      {unsaved && (
        <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
          <Chip label="Try again" on onPress={() => !task.busy && retry()} style={{ paddingHorizontal: 16 }} />
          <Chip label="Save as a file" onPress={() => !task.busy && saveAsFile()} style={{ paddingHorizontal: 16, borderColor: C.text }} />
          <Chip
            label={dropArmed ? 'Tap again to discard' : 'Discard'}
            onPress={() => (dropArmed ? (setUnsaved(null), task.setError(null), disarmDrop()) : armDrop())}
            style={{ paddingHorizontal: 16 }}
          />
        </View>
      )}
    </View>
  );

  // Everything that is set once for a session and then left alone is one step in from this screen.
  const summary = who ?? 'No one picked';
  const sessionSetup = !booth && !active && !unsaved && (
    <Drill
      title="On the mic"
      summary={summary}
      onPress={() => {
        stopTransport();
        setPage('setup');
      }}
    />
  );

  // Which microphone records and how far takes are moved to land on the beat stay one tap from here, measured or not.
  // Timing starts from an estimate for whatever is connected, and the row says so until it has been checked.
  const timingRow = controls && (
    <Drill
      title="Mic and timing"
      summary={timing.measured ? `${latencyMs} ms, measured` : `${latencyMs} ms, estimated · Check it`}
      onPress={() => {
        stopTransport();
        setPage('mic');
      }}
    />
  );

  const saveName = (name: string) => setProfile(name.trim() ? { artist: name.trim(), nameAsked: true } : { nameAsked: true });
  const askName = !ownName.trim() && !nameAsked && project.takes.length > 0 && !booth && !active && !unsaved && (
    <Card style={{ padding: 16, gap: 10 }}>
      <View style={{ gap: 4 }}>
        <Txt size={17} w="display" ls={0}>
          What do you go by?
        </Txt>
        <Muted size={13}>Your name goes on the player and on snippets you share. You can change it in your profile.</Muted>
      </View>
      <Field
        label="Artist name"
        value={nameDraft}
        onChangeText={setNameDraft}
        placeholder="Your name or alias"
        maxLength={40}
        autoCapitalize="words"
        returnKeyType="done"
        onSubmitEditing={() => saveName(nameDraft)}
      />
      <View style={[s.row, { gap: 10 }]}>
        <Btn kind="outline" label="Save name" disabled={!nameDraft.trim()} onPress={() => saveName(nameDraft)} style={{ flex: 1 }} />
        <NavLink tone="quiet" size={14} onPress={() => saveName('')} style={{ minHeight: 44, paddingHorizontal: 8 }}>
          Not now
        </NavLink>
      </View>
    </Card>
  );

  if (page !== 'record' && !booth && !active && !unsaved)
    return (
      <Screen gap={14}>
        <SlideIn key={page}>
          {page === 'setup' ? (
            <>
              <TopBar back={{ onBack: () => setPage('record'), label: 'Back to recording' }} left="On the mic" />
              <OnTheMic project={project} />
              {/* Handing the phone over: the recording screen with the navigation and this setup put away. */}
              <View style={[s.row, s.between, s.divided, { minHeight: 56, gap: 12, paddingVertical: 8 }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt size={15} w="semi">
                    Artist view
                  </Txt>
                  <Txt size={13} color={C.muted}>
                    For handing the phone over: hides the tabs and this setup, so nothing can be changed by mistake.
                  </Txt>
                </View>
                <Chip
                  label="Open artist view"
                  style={{ paddingHorizontal: 16, borderColor: C.text }}
                  onPress={() => (setSaved(null), task.setError(null), setPage('record'), setBooth(true))}
                />
              </View>
            </>
          ) : (
            <>
              {/* The same controls as in Settings, here where a take that sits early or late is noticed. */}
              <TopBar back={{ onBack: () => setPage('record'), label: 'Back to recording' }} left="Mic and timing" />
              <MicSetup />
            </>
          )}
        </SlideIn>
      </Screen>
    );

  const pad = wide ? 30 : big ? 24 : 18;
  const collapseLyrics = () => {
    hideLyrics(true);
    showSetup(false);
  };
  const lyricsAction = hasWords
    ? !showWords && (
        <Action
          icon={AlignLeft}
          label="Show lyrics"
          onPress={() => {
            hideLyrics(false);
            showSetup(false);
            setSaved(null);
            setMadeNumber(null);
          }}
        />
      )
    : controls && (
        <NavLink size={15} to="/song?lyrics=1">
          Write lyrics
        </NavLink>
      );
  const inputSummary = live ? (
    <VocalInput key={controls ? 'setup' : 'live'} canSwitch={controls && !task.busy} input={input} height={micHeight} recording={recording && !counting} clipped={active && take.clipped} />
  ) : (
    <View style={{ gap: 8 }}>
      <Eyebrow>Microphone</Eyebrow>
      <Txt size={big ? 17 : 14} color={input.error ? C.recText : C.muted}>
        {input.error ?? 'Connect a microphone to record. Use headphones to keep the beat out of your take.'}
      </Txt>
    </View>
  );
  const options = !active && !unsaved && (
    <View style={{ gap: 14 }}>
      {takeMode}
      {after}
      {arrangement}
      {controls && (
        <View style={{ gap: 0 }}>
          {sessionSetup}
          {timingRow}
        </View>
      )}
      {askName}
    </View>
  );
  const following = active || rehearsal.loaded || heard.loaded;
  const lyricProgress = heard.loaded && heard.duration ? heard.position / heard.duration : position / span;
  const showHeader = !condensed || (!active && (height > 700 || booth));
  const short = height < 540;
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: C.bg,
        paddingTop: insets.top + (booth || active || unsaved || expanded ? 0 : TOP_NAV_HEIGHT),
        // In the iPhone app the phone's tab bar floats over the bottom of the screen while nothing is recording.
        paddingBottom: insets.bottom + tabBar.room,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
    >
      <View style={{ flex: 1, minHeight: 0, flexDirection: wide ? 'row' : 'column' }}>
        {!expanded && (
          <ScrollView
            ref={studio}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            showsVerticalScrollIndicator={false}
            style={condensed ? { flexGrow: 0, maxHeight: short ? '32%' : '47%' } : { flex: 1, minWidth: 0 }}
            contentContainerStyle={{
              paddingHorizontal: pad,
              paddingVertical: condensed ? 10 : pad,
              gap: condensed ? 10 : 18,
              maxWidth: showWords ? undefined : 1080,
              width: '100%',
              alignSelf: 'center',
            }}
          >
            {showHeader && (
              <View style={[s.row, s.between, { gap: 10 }]}>
                <View style={{ flex: 1, minWidth: 0 }}>{header}</View>
                {!unsaved && lyricsAction}
                {condensed && controls && <Action compact label="Recording setup" icon={SlidersHorizontal} onPress={() => showSetup(true)} />}
              </View>
            )}
            {!showHeader && !active && controls && <Action label="Recording setup" icon={SlidersHorizontal} onPress={() => showSetup(true)} />}
            {message}
            {resultCard || (!unsaved && player)}
            {live && input.muted && (
              <Txt size={14} color={C.recText}>
                Unmute the microphone or end the call using it.
              </Txt>
            )}
            {!unsaved && inputSummary}
            {recording && !condensed && (
              <Reveal>
                <View style={{ gap: 10 }}>
                  <Eyebrow accent={counting}>{counting ? 'Count-in' : loop ? 'Elapsed' : 'Time left'}</Eyebrow>
                  <Txt w="clock" size={big ? 74 : 44} lh={1.05} style={{ fontVariant: ['tabular-nums'] }}>
                    {counting
                      ? [4, 3, 2, 1].map((n) => (
                          <Txt key={n} size={big ? 74 : 44} w="clock" color={count === n ? C.accent : C.borderStrong}>
                            {n + ' '}
                          </Txt>
                        ))
                      : timecode(loop ? take.elapsed : Math.max(0, (section?.end ?? span) - offset - take.elapsed))}
                  </Txt>
                  <Muted size={14}>
                    {option ?? (counting ? 'Come in after the fourth click.' : 'Stop to save this take.')} Timing correction · {latencyMs} ms
                  </Muted>
                </View>
              </Reveal>
            )}
            {!condensed && options}
          </ScrollView>
        )}
        {hasWords && (
          <View
            style={{
              display: showWords ? 'flex' : 'none',
              ...(wide && !expanded
                ? { width: lyricPanel.width, borderLeftWidth: 1 }
                : { flex: 1, borderTopWidth: expanded ? 0 : 1 }),
              borderColor: C.line,
              minHeight: 0,
              paddingHorizontal: lyricPanel.padding,
              paddingTop: wide || expanded ? 18 : 4,
            }}
          >
            <VocalLyrics
              key={project.id}
              text={project.lyrics}
              artist={booth}
              large={big}
              editable={controls && !task.busy}
              expanded={expanded}
              toggleFocus={() => focusLyrics(!expanded)}
              hide={collapseLyrics}
              progress={following && showWords ? lyricProgress : null}
            />
          </View>
        )}
      </View>
      {transport}
    </View>
  );
}

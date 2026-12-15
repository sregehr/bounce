// Larger building blocks shared by several screens.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { REMOVED_SHOWN_MS, redoSong, restoreProject, undoSong, useRemoved, useSongHistory } from '@/data/store';
import { TAPS, analyseTaps } from '@/dsp/latency';
import { startClapCheck } from '@/engine/engine';
import type { ClapRun, EngineState } from '@/engine/types';

import { pastThreshold } from './feel';
import { tick } from './haptics';
import { Collapse, NATIVE, reduceMotion } from './motion';
import { useArmed } from './hooks';
import { Check, Chip, Meter, Muted, NavLink, RoundPlay as RoundPlayLazy, Slider as SliderLazy, TickIcon, Txt, s } from './kit';
import { positionText } from './spoken';
import { C, meterPct, rateLabel } from './theme';
import { useTextScale } from './type';
import { useBar, useGutter } from './wide';

export function Stat({ label, value, alert }: { label: string; value: string; alert?: boolean }) {
  return (
    <View style={{ flex: 1, borderWidth: 1, borderColor: C.border, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, gap: 4 }}>
      <Txt size={12} color={alert ? C.recText : C.muted}>
        {label}
      </Txt>
      <Txt size={20} w="displayMedium">
        {value}
      </Txt>
    </View>
  );
}

/** A closed row showing the current choice that opens into a list. */
export function Picker<T extends string>({ label, value, options, onChange, fallback = 'Choose' }: { label: string; value: T | null; options: { value: T; label: string }[]; onChange: (v: T) => void; fallback?: string }) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <View style={{ gap: 6 }}>
      <Txt size={12} color={C.muted}>
        {label}
      </Txt>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? 'none'}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={[s.row, s.between, { minHeight: 48, backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, borderRadius: 14, paddingHorizontal: 16 }]}
      >
        <Txt size={16} numberOfLines={1} style={{ flexShrink: 1 }}>
          {current?.label ?? fallback}
        </Txt>
        <Txt size={13} color={C.muted}>
          {open ? 'Close' : 'Change'}
        </Txt>
      </Pressable>
      <Collapse open={open}>
        {options.map((o) => (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: o.value === value }}
            onPress={() => {
              setOpen(false);
              if (o.value !== value) onChange(o.value);
            }}
            style={[s.row, { minHeight: 44, paddingHorizontal: 4 }]}
          >
            <Check checked={o.value === value} round size={20} />
            <Txt size={15} style={{ flex: 1 }} numberOfLines={1}>
              {o.label}
            </Txt>
          </Pressable>
        ))}
      </Collapse>
    </View>
  );
}

export function pairLabel(input: EngineState['input']) {
  if (input.channels <= 1) return 'mono';
  if (input.channels === 2) return 'stereo';
  const first = input.pair * 2 + 1;
  return first === input.channels ? `input ${first} of ${input.channels}` : `inputs ${first}–${first + 1} of ${input.channels}`;
}

/** Name, format, live meters and input choice for the connected input. */
export function InputPanel({ input, onPick, onPair }: { input: EngineState['input']; onPick: (deviceId: string) => void; onPair: (pair: number) => void }) {
  const pairs = Math.ceil(input.channels / 2);
  return (
    <>
      <Txt size={30} w="display" numberOfLines={2}>
        {input.label}
      </Txt>
      <Txt size={14} color={C.muted}>
        {rateLabel(input.sampleRate)} · {pairLabel(input)}
      </Txt>
      <View style={{ gap: 6 }}>
        <Meter label="L" pct={meterPct(input.levelL)} />
        <Meter label="R" pct={meterPct(input.levelR)} />
      </View>
      {pairs > 1 && (
        <View style={[s.row, s.between]}>
          <NavLink size={14} onPress={() => onPair((input.pair - 1 + pairs) % pairs)}>
            Previous pair
          </NavLink>
          <NavLink size={14} onPress={() => onPair((input.pair + 1) % pairs)}>
            Next pair
          </NavLink>
        </View>
      )}
      {input.inputs.length > 1 && <Picker label="Input" value={input.deviceId} options={input.inputs.map((d) => ({ value: d.deviceId, label: d.label }))} onChange={onPick} fallback={input.label} />}
    </>
  );
}

/** Play button, a seek bar and the time, for screens where the song plays while you adjust it. */
export function MiniTransport({ playing, position, duration, onToggle, onSeek, busy }: { playing: boolean; position: number; duration: number; onToggle: () => void; onSeek: (seconds: number) => void; busy?: boolean }) {
  const [drag, setDrag] = useState<number | null>(null);
  const scale = useTextScale();
  const shown = drag ?? position;
  const mm = (v: number) => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`;
  return (
    <View style={[s.row, { gap: 12 }]}>
      <RoundPlayLazy playing={playing} onPress={onToggle} disabled={duration <= 0} />
      <View style={{ flex: 1 }}>
        <SliderLazy
          label="Position in track"
          display={mm(shown)}
          text={positionText(shown, duration)}
          flick={5}
          value={Math.min(shown, duration)}
          min={0}
          max={Math.max(1, duration)}
          step={0.1}
          height={32}
          disabled={duration <= 0}
          onChange={setDrag}
          onCommit={(v) => {
            setDrag(null);
            onSeek(v);
          }}
        />
      </View>
      <Txt size={13} color={C.muted} right style={{ width: Math.round(82 * scale), fontVariant: ['tabular-nums'] }}>
        {busy ? 'Updating…' : `${mm(shown)} / ${mm(duration)}`}
      </Txt>
    </View>
  );
}

/** What a timing check by hand found. `by` is how it was done: clapped for the mic to hear, or tapped on the screen. */
export type ClapOutcome = { ms: number | null; matched: number; clicks: number; by: 'claps' | 'taps' };

/**
 * The timing check for earbuds, where the mic cannot hear the clicks: a pulse plays and the artist claps
 * along, or taps the disc on each click. The mic hears claps, so they cover both the delay to the ears and
 * the mic's own delay; taps time the delay to the ears. Three taps or more and the taps are what is used.
 */
export function ClapCheck({ input, onDone, onCancel }: { input: EngineState['input']; onDone: (outcome: ClapOutcome) => void; onCancel: () => void }) {
  const [click, setClick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const done = useRef(onDone);
  useLayoutEffect(() => { done.current = onDone; });
  // When each tap on the disc landed, on the same clock as the clicks.
  const taps = useRef<number[]>([]);
  const [tapped, setTapped] = useState(0);
  // A tap fills the circle at once and lets it drain, the way a clap swells it.
  const [fill] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let over = false;
    let run: ClapRun | null = null;
    let tick: ReturnType<typeof setInterval> | null = null;
    startClapCheck()
      .then((r) => {
        if (over) return r.stop();
        run = r;
        tick = setInterval(() => setClick(r.clicksAt.filter((t) => t <= performance.now()).length), 100);
        void r.result.then((heard) => {
          if (over) return;
          // Tapping is a choice: a few taps mean the taps are the answer, whatever the mic made of the noise.
          const byTaps = taps.current.length >= 3;
          const result = byTaps ? analyseTaps(r.clicksAt, taps.current) : heard;
          done.current({ ms: result.medianMs === null ? null : Math.round(result.medianMs), matched: result.matched, clicks: result.clicks, by: byTaps ? 'taps' : 'claps' });
        });
      })
      .catch((e) => !over && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      over = true;
      if (tick) clearInterval(tick);
      run?.stop();
    };
  }, []);

  const level = Math.min(1, meterPct(Math.max(input.levelL, input.levelR)) / 100);
  return (
    <View style={{ gap: 14, alignItems: 'center' }}>
      <Muted center>{error ?? 'Keep your earbuds in. Clap on every click, or tap the circle on every click, right on the beat like you would rap it.'}</Muted>
      {/* The tap is timed the instant the finger lands: a plain view takes the touch at once, where a button would wait to see if it is a press. */}
      <View
        accessibilityRole="button"
        accessibilityLabel="Tap on every click"
        onStartShouldSetResponder={() => true}
        onResponderGrant={() => {
          taps.current.push(performance.now());
          setTapped(taps.current.length);
          tick();
          fill.stopAnimation();
          fill.setValue(1);
          Animated.timing(fill, { toValue: 0, duration: reduceMotion() ? 200 : 320, useNativeDriver: NATIVE }).start();
        }}
        style={[{ width: 148, height: 148, borderRadius: 74, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.accent }, { cursor: 'pointer', userSelect: 'none', touchAction: 'manipulation' } as object]}
      >
        {/* The disc swells with the mic, so a clap that registers can be seen. */}
        <View style={{ position: 'absolute', width: 140, height: 140, borderRadius: 70, backgroundColor: C.accent, opacity: 0.85 * level, transform: [{ scale: 0.55 + 0.45 * level }] }} />
        {/* And fills with a tap, so one that registers can be seen too. With motion reduced it only fades. */}
        <Animated.View style={{ position: 'absolute', width: 140, height: 140, borderRadius: 70, backgroundColor: C.accent, opacity: fill.interpolate({ inputRange: [0, 1], outputRange: [0, 0.85] }), transform: [{ scale: reduceMotion() ? 1 : fill.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) }] }} />
        <Txt size={22} w="display" color={C.text} center>
          {'Clap\nor tap'}
        </Txt>
      </View>
      <Txt size={13} color={C.muted}>
        {click === 0 ? 'Get ready…' : `Click ${Math.min(click, TAPS.count)} of ${TAPS.count}`}
        {tapped > 0 ? ` · ${tapped} ${tapped === 1 ? 'tap' : 'taps'}` : ''}
      </Txt>
      <NavLink center size={14} onPress={onCancel}>
        Cancel
      </NavLink>
    </View>
  );
}

const TONES = { plain: C.muted, good: C.text, todo: C.accent, bad: C.recText } as const;

/** A small pill that states one fact about the song. With `onPress` it also opens more detail. */
export function Status({ label, tone = 'plain', onPress, expanded, hint }: { label: string; tone?: keyof typeof TONES; onPress?: () => void; expanded?: boolean; hint?: string }) {
  const color = TONES[tone];
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={hint ? `${label}. ${hint}` : label}
      accessibilityState={onPress ? { expanded: !!expanded } : undefined}
      disabled={!onPress}
      onPress={onPress}
      hitSlop={6}
      style={{ minHeight: 28, paddingHorizontal: 10, borderRadius: 14, borderWidth: 1, borderColor: tone === 'todo' || tone === 'bad' ? color : C.borderStrong, flexDirection: 'row', alignItems: 'center', gap: 6 }}
    >
      {tone === 'good' && <TickIcon />}
      <Txt size={12} w="semi" color={color}>
        {label}
        {onPress ? (expanded ? '  ▴' : '  ▾') : ''}
      </Txt>
    </Pressable>
  );
}

/** Where a song stands, as one line of plain text behind a dot. It states; it is not something to tap. */
export function StatusLine({ parts, done }: { parts: string[]; done?: boolean }) {
  const label = parts.join(' · ');
  return (
    <View accessible accessibilityRole="text" accessibilityLabel={label} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: done ? C.text : C.accent }} />
      <Txt size={13} lh={1.5} color={C.muted} style={{ flex: 1 }}>
        {label}
      </Txt>
    </View>
  );
}

const DELETE_WIDTH = 92;
// In a browser, dragging with a mouse would otherwise start selecting the row's text, which ends the swipe.
const NO_SELECT = { userSelect: 'none' } as object;

/**
 * A list row that slides left to show a Delete button, as iOS lists do. The swipe only shows
 * the button, and deleting takes two taps on it: the first asks, the second deletes. Swiping
 * back, tapping the row, or waiting a few seconds puts it away again.
 *
 * `once` is for a delete that can be undone where it happened: one tap deletes, without asking.
 */
export function SwipeRow({ children, label, onDelete, once }: { children: ReactNode; label: string; onDelete: () => void; once?: boolean }) {
  const [x] = useState(() => new Animated.Value(0));
  const [open, setOpen] = useState(false);
  const from = useRef(0);
  // A mouse drag ends with a click on whatever was pressed, which is the row itself. While dragging,
  // the row's content takes no pointer events, so that click lands on the wrapper and opens nothing.
  const [dragging, setDragging] = useState(false);
  const [sure, askSure, notSure] = useArmed(4000);
  // Whether the drag in progress is past the point where letting go shows Delete. Crossing it is
  // felt, once each way, so the finger knows before it lifts.
  const past = useRef(false);
  const settle = (show: boolean) => {
    if (!show) notSure();
    setOpen(show);
    from.current = show ? -DELETE_WIDTH : 0;
    // The row is only ever moved sideways, so it can run on the native driver.
    if (reduceMotion()) x.setValue(from.current);
    else Animated.spring(x, { toValue: from.current, useNativeDriver: NATIVE, bounciness: 0, speed: 20 }).start();
  };
  // PanResponder stores these callbacks. The refs are read only during gestures.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() =>
    PanResponder.create({
      // Only a sideways drag is taken, so the page still scrolls and a tap still reaches the row.
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderGrant: () => {
        past.current = from.current < 0;
        setDragging(true);
      },
      onPanResponderMove: (_, g) => {
        const now = pastThreshold(past.current, from.current + g.dx, -DELETE_WIDTH / 2);
        if (now !== past.current) tick();
        past.current = now;
        x.setValue(Math.max(-DELETE_WIDTH - 24, Math.min(0, from.current + g.dx)));
      },
      onPanResponderRelease: (_, g) => {
        settle(pastThreshold(past.current, from.current + g.dx, -DELETE_WIDTH / 2));
        setTimeout(() => setDragging(false), 80);
      },
      onPanResponderTerminate: () => {
        settle(false);
        setDragging(false);
      },
    }),
  );
  return (
    <View style={{ overflow: 'hidden' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={sure ? `Tap again to ${label.charAt(0).toLowerCase()}${label.slice(1)}` : label}
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? 'yes' : 'no-hide-descendants'}
        aria-hidden={!open}
        tabIndex={open ? 0 : -1}
        disabled={!open}
        onPress={() => {
          if (!once && !sure) return askSure();
          settle(false);
          onDelete();
        }}
        style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: DELETE_WIDTH, backgroundColor: C.rec, alignItems: 'center', justifyContent: 'center', opacity: open ? 1 : 0 }}
      >
        <Txt size={sure ? 13 : 14} w="semi" color={C.text} center>
          {sure ? 'Tap again' : 'Delete'}
        </Txt>
      </Pressable>
      <Animated.View {...pan.panHandlers} style={[{ backgroundColor: C.bg, transform: [{ translateX: x }] }, NO_SELECT]}>
        {/* While the button is showing, a tap on the row closes it instead of opening the row. */}
        <View pointerEvents={open || dragging ? 'none' : 'auto'}>{children}</View>
        {open && <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => settle(false)} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }} />}
      </Animated.View>
    </View>
  );
}

/** How long an edit is offered back at the foot of the screen after it is made. */
const UNDO_SHOWN_MS = 7000;

/**
 * Says what was just done to the song and offers to undo it, at the foot of the screen for a few
 * seconds: a deleted take, a layer added or removed, a bar swapped. `lift` is how far above the
 * bottom bar it sits, for screens with a button pinned there.
 */
export function UndoToast({ projectId, lift = 0 }: { projectId: string | null; lift?: number }) {
  const { undo } = useSongHistory(projectId);
  const insets = useSafeAreaInsets();
  const bar = useBar();
  const gutter = useGutter();
  const until = undo && !undo.quiet ? undo.at + UNDO_SHOWN_MS : 0;
  const [expired, expire] = useState(Date.now);
  useEffect(() => {
    if (!until) return;
    const timer = setTimeout(() => expire(Date.now()), Math.max(0, until - Date.now()) + 30);
    return () => clearTimeout(timer);
  }, [until]);
  const left = until - expired;
  if (!projectId || !undo || left <= 0) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: gutter, right: gutter, bottom: bar.room + insets.bottom + 8 + lift, alignItems: 'center' }}>
      <View accessibilityRole="alert" style={[s.row, { gap: 6, maxWidth: 460, alignSelf: 'stretch', marginHorizontal: 'auto', minHeight: 52, paddingLeft: 16, paddingRight: 6, borderRadius: 16, backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderStrong, boxShadow: '0 10px 28px rgba(0,0,0,0.5)' }]}>
        <Txt size={15} w="medium" numberOfLines={1} style={{ flex: 1 }}>
          {undo.label}
        </Txt>
        <Pressable accessibilityRole="button" accessibilityLabel={`Undo: ${undo.label}`} onPress={() => (tick(), undoSong(projectId))} hitSlop={4} style={({ pressed }) => ({ minHeight: 44, minWidth: 64, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Txt size={15} w="semi" color={C.accent}>
            Undo
          </Txt>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * Says a beat or a finished song was just deleted and offers to undo it, at the foot of the screen for a few seconds.
 * It goes on the screens a delete lands on: Home and the Vault.
 */
export function DeletedToast() {
  const gone = useRemoved();
  const insets = useSafeAreaInsets();
  const bar = useBar();
  const gutter = useGutter();
  const until = gone ? gone.at + REMOVED_SHOWN_MS : 0;
  const [expired, expire] = useState(Date.now);
  useEffect(() => {
    if (!until) return;
    const timer = setTimeout(() => expire(Date.now()), Math.max(0, until - Date.now()) + 30);
    return () => clearTimeout(timer);
  }, [until]);
  const left = until - expired;
  if (!gone || left <= 0) return null;
  const label = `${gone.name} deleted`;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: gutter, right: gutter, bottom: bar.room + insets.bottom + 8, alignItems: 'center' }}>
      <View accessibilityRole="alert" style={[s.row, { gap: 6, maxWidth: 460, alignSelf: 'stretch', marginHorizontal: 'auto', minHeight: 52, paddingLeft: 16, paddingRight: 6, borderRadius: 16, backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderStrong, boxShadow: '0 10px 28px rgba(0,0,0,0.5)' }]}>
        <Txt size={15} w="medium" numberOfLines={1} style={{ flex: 1 }}>
          {label}
        </Txt>
        <Pressable accessibilityRole="button" accessibilityLabel={`Undo: ${label}`} onPress={() => (tick(), restoreProject())} hitSlop={4} style={({ pressed }) => ({ minHeight: 44, minWidth: 64, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Txt size={15} w="semi" color={C.accent}>
            Undo
          </Txt>
        </Pressable>
      </View>
    </View>
  );
}

/** Undo and Redo for edits to the song, with what the next undo would take back. Nothing shows until there is something to step through. */
export function SongUndo({ projectId }: { projectId: string }) {
  const history = useSongHistory(projectId);
  if (!history.canUndo && !history.canRedo) return null;
  return (
    <View style={[s.row, { gap: 8, minHeight: 44 }]}>
      <Chip label="Undo" onPress={() => history.canUndo && undoSong(projectId)} style={{ paddingHorizontal: 14, opacity: history.canUndo ? 1 : 0.35 }} />
      <Chip label="Redo" onPress={() => history.canRedo && redoSong(projectId)} style={{ paddingHorizontal: 14, opacity: history.canRedo ? 1 : 0.35 }} />
      <Muted size={13} style={{ flex: 1 }}>
        {history.undo ? `Last: ${history.undo.label.charAt(0).toLowerCase()}${history.undo.label.slice(1)}` : `Undone: ${(history.redo ?? '').charAt(0).toLowerCase()}${(history.redo ?? '').slice(1)}`}
      </Muted>
    </View>
  );
}

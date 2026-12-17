import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { router, useIsFocused } from 'expo-router';
import Svg, { Circle, Path } from 'react-native-svg';
import { Disc3 } from 'lucide-react-native';

import { DEMO_TITLE, importAudio, importBeat, openDemo } from '@/data/beats';

import { Action } from './Actions';
import { useTask } from './hooks';
import { EmptyCollection } from './EmptyCollection';
import { Btn, Eyebrow, Muted, NavLink, Txt, go, s, type Nav } from './kit';
import { LibraryWaves } from './LibraryWaves';
import { Workspace } from './TabBar';
import { C } from './theme';
import { useWide } from './wide';

/** The bundled MP3 and audio decoder are available in the web app. */
export function DemoAction({ disabled, onPress }: { disabled: boolean; onPress: () => void }) {
  if (Platform.OS !== 'web') return null;
  return <Action icon={Disc3} label={`Open demo · ${DEMO_TITLE}`} disabled={disabled} onPress={onPress} />;
}

const stroke = { stroke: C.accent, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' } as const;

const ICONS = {
  // A record dot in its ring.
  capture: (
    <>
      <Circle cx={12} cy={12} r={9} {...stroke} />
      <Circle cx={12} cy={12} r={4} fill={C.accent} />
    </>
  ),
  // An arrow dropping into a tray.
  file: <Path d="M12 3v11m0 0l-4-4m4 4l4-4M4 16v3a2 2 0 002 2h12a2 2 0 002-2v-3" {...stroke} />,
} satisfies Record<string, ReactNode>;

/** One of the ways to start a song, as a tile in the row at the top of Home. `name` is what it is called in full. */
function Create({ icon, label, name, busy, disabled, ...nav }: Nav & { icon: keyof typeof ICONS; label: string; name: string; busy?: boolean; disabled?: boolean }) {
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={() => go(nav)}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({ flex: 1, minHeight: 94, borderRadius: 14, borderWidth: 1, transform: [{ scale: pressed ? 0.96 : 1 }], borderColor: pressed || hovered ? C.accent : C.border, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 6, opacity: off ? 0.4 : pressed ? 0.8 : 1 })}
    >
      {busy ? (
        <ActivityIndicator color={C.text} style={{ height: 24 }} />
      ) : (
        <Svg width={24} height={24} viewBox="0 0 24 24">
          {ICONS[icon]}
        </Svg>
      )}
      <Txt size={14} w="semi" center numberOfLines={1}>
        {label}
      </Txt>
    </Pressable>
  );
}

/**
 * In a browser, an audio file dropped anywhere on the page is handed over, as if it had been
 * picked. This is how a beat comes across from Files in Split View on a tablet. The native app
 * has no drop target yet.
 */
export function useFileDrop(onFile: (file: File) => void) {
  const latest = useRef(onFile);
  useLayoutEffect(() => { latest.current = onFile; });
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      e.preventDefault();
      latest.current(file);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);
}

/**
 * The two ways to bring a beat in, as a row of tiles. Home leads with it while there is no beat, and so does any
 * screen with no song to show. With `fold`, for a Home that already has beats, it is one "New beat" button that opens the tiles.
 */
export function AddBeat({ fold, open: shown, onOpen }: { fold?: boolean; /** Given, the tiles are opened from somewhere else, and folded it shows nothing. */ open?: boolean; onOpen?: (open: boolean) => void }) {
  const [own, setOwn] = useState(false);
  const led = shown !== undefined;
  const open = shown ?? own;
  const setOpen = (next: boolean) => (onOpen ? onOpen(next) : setOwn(next));
  const task = useTask();
  const add = (load: typeof importBeat) => task.run(async () => {
    if (await load()) router.push('/song');
  });
  const wide = useWide();
  useFileDrop((file) => !task.busy && add(() => importAudio(file.name, file)));
  // An import that is running or has failed keeps the tiles in view, so its progress and its error are seen.
  if (fold && !open && !task.busy && !task.error) return led ? null : <Btn kind="outline" label="New beat" onPress={() => setOpen(true)} style={{ flex: 0 }} />;
  return (
    <View style={{ gap: 10 }}>
      {/* Opened from a heading elsewhere, that heading is its title and holds the way to close it. */}
      {!led && (
      <View style={[s.row, s.between, { minHeight: 20 }]}>
        <Eyebrow>{fold ? 'New beat' : 'Add a beat'}</Eyebrow>
        {fold && (
          <NavLink tone="quiet" size={13} w="semi" style={{ minHeight: 44, marginVertical: -12 }} onPress={() => setOpen(false)}>
            Close
          </NavLink>
        )}
      </View>
      )}
      <View style={[s.row, { gap: 10 }]}>
        <Create icon="capture" label="Capture" name="Capture from your gear" to="/capture" disabled={task.busy} />
        <Create icon="file" label="Import" name="Import a file" busy={task.busy} onPress={() => add(importBeat)} />
      </View>
      <DemoAction disabled={task.busy} onPress={() => add(openDemo)} />
      {task.error && (
        <Txt size={13} color={C.recText}>
          {task.error}
        </Txt>
      )}
      {wide && Platform.OS === 'web' && !task.error && <Muted size={13}>Or drop an audio file anywhere on this page.</Muted>}
    </View>
  );
}

/**
 * What Session, Record and Mix show when there is no beat to work on yet: the same full screen as
 * an empty Library or Releases (the waves, the logo, a line on why) with the ways to add a beat.
 */
export function NoSong({ heading, title, about }: { heading: string; title: string; about: string }) {
  const focused = useIsFocused();
  const { width, height } = useWindowDimensions();
  const compact = height < 550;
  const roomy = width >= 640;
  return (
    <Workspace session background={(rail) => <LibraryWaves focused={focused} rail={rail} />}>
      <View style={{ flex: 1, paddingHorizontal: roomy ? 32 : 18, paddingTop: compact ? 6 : roomy ? 26 : 14, gap: compact ? 6 : 12 }}>
        <Txt w="heavy" size={roomy && !compact ? 56 : 38} ls={-0.06}>
          {heading}
        </Txt>
        <EmptyCollection title={title} description={about}>
          <View style={{ width: '100%', maxWidth: 370 }}>
            <AddBeat />
          </View>
        </EmptyCollection>
      </View>
    </Workspace>
  );
}

import { useEffect, useLayoutEffect, useRef } from 'react';
import { Platform, View, useWindowDimensions } from 'react-native';
import { router, useIsFocused } from 'expo-router';
import { Cable, Disc3, Import, Mic } from 'lucide-react-native';

import { DEMO_TITLE, importAudio, importBeat, openDemo } from '@/data/beats';

import { Action } from './Actions';
import { useTask } from './hooks';
import { EmptyCollection } from './EmptyCollection';
import { Txt } from './kit';
import { LibraryWaves } from './LibraryWaves';
import { Workspace } from './TabBar';
import { C } from './theme';
import { useTextScale } from './type';

/** The bundled MP3 and audio decoder are available in the web app. */
export function DemoAction({ disabled, onPress }: { disabled: boolean; onPress: () => void }) {
  if (Platform.OS !== 'web') return null;
  return <Action icon={Disc3} label={`Open demo · ${DEMO_TITLE}`} disabled={disabled} onPress={onPress} />;
}

/**
 * The ways to start a session, as the buttons an empty Library shows: Connect gear leading, then
 * Record vocals and Import file, and the demo below. Every empty page uses these, so they match.
 */
export function StartActions({ busy, sideBySide, onImport, onDemo }: { busy: boolean; /** On a short, wide screen the three sit in one row. */ sideBySide?: boolean; onImport: () => void; onDemo: () => void }) {
  const scale = useTextScale();
  const secondary = { flexGrow: 1, flexBasis: 146 * scale, backgroundColor: '#090a0ae6' };
  return (
    <>
      <View style={{ width: '100%', maxWidth: sideBySide ? 590 * scale : 370 * scale, flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <Action icon={Cable} variant="primary" label="Connect gear" onPress={() => router.push('/capture')} style={sideBySide ? { flexGrow: 1, flexBasis: 165 * scale } : { width: '100%' }} />
        <Action icon={Mic} label="Record vocals" variant="outline" onPress={() => router.push('/capture?voice=1')} style={secondary} />
        <Action icon={Import} label="Import file" variant="outline" onPress={onImport} disabled={busy} style={secondary} />
      </View>
      <DemoAction disabled={busy} onPress={onDemo} />
    </>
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
 * What Session, Record and Mix show when there is no beat to work on yet: the same full screen as
 * an empty Library or Releases (the waves, the logo, a line on why) with the same buttons.
 */
export function NoSong({ heading, title, about }: { heading: string; title: string; about: string }) {
  const focused = useIsFocused();
  const { width, height } = useWindowDimensions();
  const compact = height < 550;
  const roomy = width >= 640;
  const scale = useTextScale();
  const task = useTask();
  const add = (load: typeof importBeat) => {
    if (!focused || task.busy) return;
    return task.run(async () => {
      if (await load()) router.push('/song');
    });
  };
  useFileDrop((file) => add(() => importAudio(file.name, file)));
  return (
    <Workspace session background={(rail) => <LibraryWaves focused={focused} rail={rail} />}>
      <View style={{ flex: 1, paddingHorizontal: roomy ? 32 : 18, paddingTop: compact ? 6 : roomy ? 26 : 14, gap: compact ? 6 : 12 }}>
        <Txt w="heavy" size={roomy && !compact ? 56 : 38} ls={-0.06}>
          {heading}
        </Txt>
        <EmptyCollection title={title} description={about}>
          <StartActions busy={task.busy} sideBySide={compact && width >= 540 * scale} onImport={() => add(importBeat)} onDemo={() => add(openDemo)} />
          {(task.error || task.busy) && <Txt color={task.busy ? C.accent : C.recText}>{task.error ?? 'Importing audio…'}</Txt>}
        </EmptyCollection>
      </View>
    </Workspace>
  );
}

import { useRef, useState } from 'react';
import { Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { router, useIsFocused, useNavigation } from 'expo-router';
import { ArrowRight, Cable, Disc3, Import, Mic, Pause, Play, Plus, Search, SkipBack, SkipForward, X } from 'lucide-react-native';

import { CoverImage } from '@/cover/CoverImage';
import { importAudio, importBeat } from '@/data/beats';
import { tempoLine } from '@/data/labels';
import type { Project } from '@/data/model';
import { useSong } from '@/data/song';
import { activeTake, openSong, removeProject, setCurrent, useLibrary, useSaveError } from '@/data/store';
import { stopTransport, useEngine, seek, toggle } from '@/engine/engine';
import { Action, Tabs } from '@/ui/Actions';
import { useFileDrop } from '@/ui/AddBeat';
import { DotMenu } from '@/ui/DotMenu';
import { useStopOnLeave, useTask } from '@/ui/hooks';
import { Muted, RoundPlay, SeekTrack, Txt, s } from '@/ui/kit';
import { LibraryWaves } from '@/ui/LibraryWaves';
import { Logo } from '@/ui/Logo';
import { DeletedToast, SwipeRow } from '@/ui/parts';
import { Workspace } from '@/ui/TabBar';
import { C, F, clock, dayLabel, plural, timecode } from '@/ui/theme';
import { useTextScale } from '@/ui/type';
import { useWide } from '@/ui/wide';

const filters = ['All', 'Sessions', 'Releases'] as const;
const peaks = (p: Project) => (p.beat.voiceOnly ? (activeTake(p)?.wave ?? []) : p.beat.wave);
const duration = (p: Project) => clock(p.stats?.durationSec ?? p.beat.durationSec);
function open(p: Project) {
  if (p.saved) {
    openSong(p.id);
    router.push('/player');
  } else {
    setCurrent(p.id);
    router.push('/song');
  }
}

function Player({ project, jump }: { project: Project; jump: (delta: number) => void }) {
  const song = useSong(project);
  const { t } = song;
  const { width } = useWindowDimensions();
  const wide = width >= 650;
  return (
    <View style={{ borderTopWidth: 1, borderColor: C.line, backgroundColor: '#101111', paddingHorizontal: wide ? 24 : 14, paddingVertical: 10 }}>
      <View style={[s.row, { gap: wide ? 12 : 3 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={'Open playing ' + project.name}
          onPress={() => open(project)}
          style={[s.row, { flex: 1, minWidth: 0, gap: 10 }]}
        >
          <CoverImage project={project} size={46} radius={4} />
          <View style={{ flex: 1 }}>
            <Txt w="display" numberOfLines={1}>
              {project.name}
            </Txt>
            <Txt color={song.error ? C.recText : C.muted} size={12}>
              {song.error ?? (song.busy ? 'Loading…' : timecode(t.position) + ' / ' + duration(project))}
            </Txt>
          </View>
        </Pressable>
        <Action icon={SkipBack} compact label="Previous" onPress={() => (t.position > 3 ? song.seek(0) : jump(-1))} />
        <RoundPlay playing={t.playing} onPress={song.toggle} disabled={!t.loaded} />
        <Action icon={SkipForward} compact label="Next" onPress={() => jump(1)} />
        {wide && (
          <SeekTrack
            peaks={peaks(project)}
            height={42}
            progress={t.position / (t.duration || 1)}
            disabled={!t.loaded}
            onSeek={(f) => song.seek(f * t.duration)}
            duration={t.duration}
            style={{ flex: 1 }}
          />
        )}
      </View>
    </View>
  );
}

export default function Library() {
  const projects = useLibrary((l) => l.projects);
  const error = useSaveError();
  const [filter, choose] = useState<(typeof filters)[number]>('All');
  const [query, search] = useState('');
  const [preview, select] = useState('');
  const [order, sort] = useState<'recent' | 'name'>('recent');
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const position = useRef(0),
    beforeSearch = useRef(0);
  const active = projects.find((p) => p.id === preview);
  const transport = useEngine((e) => e.transport);
  const wide = useWide();
  const { width, height } = useWindowDimensions();
  const compact = !projects.length && height < 550;
  const scale = useTextScale();
  const sideBySide = compact && width >= 540 * scale;
  const roomy = width >= 640;
  const task = useTask();
  const focused = useIsFocused();
  const navigation = useNavigation();
  useStopOnLeave();
  const addTrack = (file?: File) => {
    if (!focused || task.busy) return;
    return task.run(async () => {
      const project = await (file ? importAudio(file.name, file) : importBeat());
      if (project && navigation.isFocused()) router.push('/song');
    });
  };
  useFileDrop(addTrack);
  const pickTrack = () => addTrack();
  const connectGear = () => router.push('/capture');
  const secondary = { flexGrow: 1, flexBasis: 146 * scale, backgroundColor: '#090a0ae6' };
  const q = query.toLowerCase().trim();
  const matches = projects
    .filter(
      (p) =>
        (filter === 'All' || !!p.saved === (filter === 'Releases')) &&
        [p.name, p.artist, p.lyrics, p.master.style, p.polish.style, tempoLine(p)].some((v) => v?.toLowerCase().includes(q)),
    )
    .sort((a, b) => (order === 'name' ? a.name.localeCompare(b.name) : (b.saved?.at ?? b.updatedAt) - (a.saved?.at ?? a.updatedAt)));
  const featured = active ?? matches[0];
  const start = () => router.push('/onboarding');
  const play = (p: Project) => {
    if (active === p && transport.id === 'song:' + p.id) return toggle();
    stopTransport();
    select(p.id);
  };
  const jump = (delta: number) => {
    const list = matches.length ? matches : projects;
    const i = list.findIndex((p) => p === active);
    const next = list[(Math.max(0, i) + delta + list.length) % list.length];
    if (next === active) seek(0);
    else if (next) play(next);
  };
  const update = (value: string) => {
    if (!query) beforeSearch.current = position.current;
    search(value);
    requestAnimationFrame(() => scroll.current?.scrollTo({ y: value ? 0 : beforeSearch.current, animated: false }));
  };
  const isPlaying = (p: Project) => transport.id === 'song:' + p.id && transport.playing;
  return (
    <Workspace
      onNew={width < 640 ? start : undefined}
      background={projects.length ? undefined : (rail) => <LibraryWaves focused={focused} rail={rail} />}
    >
      <View style={{ flex: 1, flexDirection: 'row', minHeight: 0 }}>
        <View style={{ flex: 1, paddingHorizontal: roomy ? 32 : 18, paddingTop: compact ? 6 : roomy ? 26 : 14, gap: compact ? 6 : 12, minWidth: 0 }}>
          <View style={[s.row, s.between, { flexWrap: 'wrap' }]}>
            <Txt w="heavy" size={roomy && !compact ? 56 : 38} ls={-0.06}>
              Library
            </Txt>
            <View style={[s.row, { flexWrap: 'wrap', maxWidth: '100%' }, !roomy && !!projects.length && { width: '100%' }]}>
              {!!projects.length && (
                <>
                  <Action variant="primary" icon={Cable} label="Connect gear" onPress={connectGear} style={!roomy && { flexGrow: 1 }} />
                  <Action variant="outline" icon={Import} label="Import file" disabled={task.busy} onPress={pickTrack} style={!roomy && { flexGrow: 1 }} />
                </>
              )}
              {roomy && width < 1312 && <Action variant="outline" icon={Plus} label="New session" onPress={start} style={{ paddingHorizontal: 16 }} />}
            </View>
          </View>
          {(error || task.error || task.busy) && (
            <Txt color={task.busy ? C.accent : C.recText}>{error ? 'Changes aren’t saving. ' + error : (task.error ?? 'Importing audio…')}</Txt>
          )}
          {!projects.length ? (
            <ScrollView contentContainerStyle={{ alignItems: 'center', flexGrow: 1, justifyContent: 'center', paddingBottom: compact ? 8 : 40, gap: compact ? 8 : 16 }}>
              <View aria-hidden style={{ marginBottom: compact ? 0 : roomy ? 18 : 10 }}>
                <Logo width={Math.min(width * 0.74, compact ? 228 : roomy ? 418 : 300)} />
              </View>
              <Txt center w="heavy" size={roomy && !compact ? 38 : 28} ls={-0.05}>
                Start your first session
              </Txt>
              <Muted center>Record a beat through your audio interface, then add vocals.</Muted>
              <View style={{ width: '100%', maxWidth: sideBySide ? 590 * scale : 370 * scale, flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                <Action
                  icon={Cable}
                  variant="primary"
                  label="Connect gear"
                  onPress={connectGear}
                  style={sideBySide ? { flexGrow: 1, flexBasis: 165 * scale } : { width: '100%' }}
                />
                <Action
                  icon={Mic}
                  label="Record vocals"
                  variant="outline"
                  onPress={() => router.push('/capture?voice=1')}
                  style={secondary}
                />
                <Action icon={Import} label="Import file" variant="outline" onPress={pickTrack} disabled={task.busy} style={secondary} />
              </View>
            </ScrollView>
          ) : (
            <>
              <View style={[s.row, { backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, borderRadius: 7, paddingHorizontal: 12, gap: 8 }]}>
                <Search size={19} color={C.muted} />
                <TextInput
                  accessibilityLabel="Search Library"
                  placeholder="Search title, style or lyric"
                  placeholderTextColor={C.muted}
                  value={query}
                  onChangeText={update}
                  style={{ flex: 1, color: C.text, fontFamily: F.regular, fontSize: 15, minHeight: 48 }}
                />
                {!!query && <Action icon={X} label="Clear search" compact onPress={() => update('')} />}
              </View>
              <View style={[s.row, s.between, { gap: 0 }]}>
                <Tabs
                  items={filters}
                  value={filter}
                  onChange={(v) => {
                    choose(v);
                    scroll.current?.scrollTo({ y: 0 });
                  }}
                />
                {roomy && (
                  <Action label={order === 'recent' ? 'Recently edited ↓' : 'Title A–Z'} onPress={() => sort(order === 'recent' ? 'name' : 'recent')} />
                )}
              </View>
              <ScrollView
                ref={scroll}
                onScroll={(e) => {
                  position.current = e.nativeEvent.contentOffset.y;
                }}
                scrollEventThrottle={64}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: 35 }}
              >
                {matches.map((p) => {
                  const line = q && p.lyrics.split('\n').find((line) => line.toLowerCase().includes(q));
                  const meta = [
                    p.saved && 'Release · ' + dayLabel(p.saved.at),
                    p.beat.voiceOnly ? 'Voice only' : tempoLine(p),
                    !p.saved && !tempoLine(p) && !p.beat.voiceOnly && plural(p.takes.length, 'take'),
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  const playing = isPlaying(p);
                  const remove = () => {
                    if (active === p) {
                      stopTransport();
                      select('');
                    }
                    removeProject(p.id);
                  };
                  const Toggle = playing ? Pause : Play;
                  return (
                    <SwipeRow key={p.id} once label={'Delete ' + p.name} onDelete={remove}>
                      <View style={[s.row, s.divided, { gap: roomy ? 14 : 9, paddingVertical: roomy ? 12 : 10 }]}>
                        <Pressable accessibilityRole="button" accessibilityLabel={(playing ? 'Pause ' : 'Play ') + p.name} onPress={() => play(p)}>
                          <CoverImage project={p} size={roomy ? 56 : 48} radius={5} />
                          <View style={{ position: 'absolute', bottom: 2, right: 2, backgroundColor: '#000c', padding: 5, borderRadius: 16 }}>
                            <Toggle size={13} fill={playing ? C.accent : C.text} color={playing ? C.accent : C.text} />
                          </View>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={'Open ' + p.name}
                          style={{ flex: 1, minHeight: 48, justifyContent: 'center', gap: 3 }}
                          onPress={() => open(p)}
                        >
                          <Txt w="display" size={roomy ? 18 : 16} color={active === p ? C.accent : C.text} numberOfLines={1}>
                            {p.name}
                          </Txt>
                          <Txt size={13} color={line ? C.accent : C.muted} numberOfLines={1}>
                            {line || meta}
                          </Txt>
                        </Pressable>
                        {roomy && (
                          <Pressable accessibilityRole="button" accessibilityLabel={'Audition ' + p.name} onPress={() => play(p)} style={{ width: '24%' }}>
                            <View pointerEvents="none">
                              <SeekTrack
                                dense
                                peaks={peaks(p)}
                                progress={playing ? transport.position / transport.duration : 0}
                                disabled
                                height={40}
                                rest={C.text}
                                onSeek={() => {}}
                              />
                            </View>
                          </Pressable>
                        )}
                        <Txt size={13} color={C.muted}>
                          {duration(p)}
                        </Txt>
                        <DotMenu
                          label={'More for ' + p.name}
                          items={[
                            { label: p.saved ? 'Open release' : 'Open session', onPress: () => open(p) },
                            ...(!p.saved
                              ? [
                                  {
                                    label: 'Record vocals',
                                    onPress: () => {
                                      setCurrent(p.id);
                                      router.push('/vocals');
                                    },
                                  },
                                ]
                              : []),
                            {
                              label: 'Share',
                              onPress: () => {
                                setCurrent(p.id);
                                router.push('/export');
                              },
                            },
                            { label: p.saved ? 'Remove release' : 'Delete session', danger: true, onPress: remove },
                          ]}
                        />
                      </View>
                    </SwipeRow>
                  );
                })}
                {!matches.length && (
                  <View style={{ paddingVertical: 40, gap: 12 }}>
                    <Txt w="display" size={24}>
                      {q ? 'No matches' : 'No ' + filter.toLowerCase() + ' yet'}
                    </Txt>
                    <Action label={q ? 'Clear search' : 'Show all'} variant="outline" onPress={() => (q ? update('') : choose('All'))} />
                  </View>
                )}
              </ScrollView>
            </>
          )}
        </View>
        {wide && featured && (
          <ScrollView
            style={{ borderLeftWidth: 1, borderColor: C.line, flexGrow: 0, width: Math.min(410, width * 0.31) }}
            contentContainerStyle={{ gap: 16, padding: 24 }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Play preview"
              onPress={() => play(featured)}
              style={{ aspectRatio: 1, overflow: 'hidden', borderRadius: 6 }}
            >
              <CoverImage project={featured} fill />
            </Pressable>
            <Txt w="heavy" size={32} ls={-0.05}>
              {featured.name}
            </Txt>
            <Muted>
              {featured.saved
                ? 'Released ' + dayLabel(featured.saved.at)
                : plural(featured.takes.length, 'take') + ' · ' + plural(projects.filter((p) => p.saved?.from === featured.id).length, 'release')}
            </Muted>
            <View style={s.row}>
              <RoundPlay playing={isPlaying(featured)} onPress={() => play(featured)} />
              <SeekTrack
                style={{ flex: 1 }}
                peaks={peaks(featured)}
                height={62}
                disabled={!active}
                progress={active ? transport.position / (transport.duration || 1) : 0}
                onSeek={(f) => seek(f * transport.duration)}
              />
            </View>
            <Action variant="outline" icon={ArrowRight} label={featured.saved ? 'Open release' : 'Continue session'} onPress={() => open(featured)} />
            {featured.saved && <Action icon={Disc3} label="All releases" onPress={() => router.push('/vault')} />}
          </ScrollView>
        )}
      </View>
      {active && <Player key={active.id} project={active} jump={jump} />}
      <DeletedToast />
    </Workspace>
  );
}

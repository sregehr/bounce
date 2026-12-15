import type { ReactNode } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Cable, Disc3, Library, Plus, Settings2, UserRound } from 'lucide-react-native';

import { setCurrent, useLibrary } from '@/data/store';
import { useEngine } from '@/engine/engine';
import { CoverImage } from '@/cover/CoverImage';
import { Txt, s } from './kit';
import { Action } from './Actions';
import { Logo } from './Logo';
import { useGuarded } from './guard';
import { PersonalMenu } from './PersonalMenu';
import { SongSwitcher } from './SongSwitcher';
import { useArtistViewOpen } from './artistViewOpen';
import { useRecordControl } from './recordControl';
import { TOP_NAV_HEIGHT, tabFor } from './tabs';
import { useGutter, useWide } from './wide';
import { C } from './theme';

function home() {
  if (router.canDismiss()) router.dismissAll();
  router.navigate('/');
}

function Header({ session = false, onNew }: { session?: boolean; onNew?: () => void }) {
  const library = useLibrary((l) => l);
  const wide = useWide();
  const path = usePathname();
  const gutter = useGutter(18);
  const p = library.projects.find((p) => !p.saved && p.id === library.currentId);
  return (
    <View style={[s.row, s.divided, { height: TOP_NAV_HEIGHT, zIndex: 4, gap: 2, paddingLeft: gutter, paddingRight: gutter - 10 }]}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="WAVFWD: home"
        onPress={home}
        style={{ minHeight: 44, justifyContent: 'center', marginRight: 'auto' }}
      >
        <Logo width={wide ? 146 : 108} />
      </Pressable>
      {path === '/vocals' && p && wide && <SongSwitcher library={library} beat={p} left={gutter} onPick={setCurrent} onHome={home} />}
      {session || path !== '/' ? <Action icon={Library} compact={!wide} label="Library" onPress={home} /> : null}
      {path === '/vocals' && p ? (
        <Action label="Session" onPress={() => router.navigate('/song')} />
      ) : (
        <Action label="Releases" icon={Disc3} compact={!wide} selected={path === '/vault'} onPress={() => router.navigate('/vault')} />
      )}
      {onNew && <Action icon={Plus} compact label="New session" onPress={onNew} />}
      <PersonalMenu onNavigate={(to) => router.navigate(to)} />
    </View>
  );
}

export function TopNav() {
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const recording = useEngine((e) => e.take.mode !== 'idle' || e.capture.status !== 'idle');
  const emptyReleases = useLibrary((l) => path === '/vault' && !l.projects.some((p) => p.saved));
  const guarded = useGuarded();
  const holding = useRecordControl()?.holding;
  const booth = useArtistViewOpen();
  if (
    !tabFor(path) ||
    emptyReleases ||
    ['/', '/song', '/playback', '/profile', '/settings'].includes(path) ||
    guarded ||
    recording ||
    holding ||
    (booth && path === '/vocals')
  )
    return null;
  return (
    <View
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        backgroundColor: C.bg,
        paddingTop: insets.top,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
    >
      <Header />
    </View>
  );
}

// Keep the workspace mounted as the window crosses a breakpoint.
export function Workspace({ children, session, onNew, background }: {
  children: ReactNode;
  session?: boolean;
  onNew?: () => void;
  background?: (railWidth: number) => ReactNode;
}) {
  const library = useLibrary((l) => l);
  const path = usePathname();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const rail = width - insets.left - insets.right >= 1312;
  const railWidth = rail ? 224 : 0;
  const recent = library.projects
    .filter((p) => !p.saved)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 6);
  return (
    <View
      style={{ flex: 1, paddingLeft: insets.left, paddingRight: insets.right, paddingTop: insets.top, paddingBottom: insets.bottom, flexDirection: 'row' }}
    >
      {background?.(railWidth)}
      {rail && (
        <View style={{ width: railWidth, borderRightWidth: 1, borderColor: C.line, paddingHorizontal: 14, paddingVertical: 18 }}>
          <ScrollView showsVerticalScrollIndicator={false}>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="WAVFWD: home"
              onPress={home}
              style={{ paddingHorizontal: 10, paddingVertical: 12, marginBottom: 22 }}
            >
              <Logo width={155} />
            </Pressable>
            <Action variant="rail" icon={Library} label="Library" onPress={home} selected={path === '/'} />
            <Action variant="rail" icon={Disc3} label="Releases" selected={path === '/vault'} onPress={() => router.navigate('/vault')} />
            <Action variant="rail" icon={Plus} label="New session" onPress={onNew ?? (() => router.push('/onboarding'))} />
            {recent.length > 0 && (
              <>
                <Txt size={11} ls={0.12} w="semi" color={C.muted} style={{ marginTop: 32, marginBottom: 12, paddingLeft: 12 }}>
                  RECENT
                </Txt>
                {recent.map((p) => (
                  <Pressable
                    key={p.id}
                    accessibilityRole="button"
                    accessibilityLabel={'Resume ' + p.name}
                    onPress={() => {
                      setCurrent(p.id);
                      if (!session) router.push('/song');
                    }}
                    style={({ pressed }) => [s.row, { paddingHorizontal: 12, minHeight: 54, opacity: pressed ? 0.6 : 1 }]}
                  >
                    <CoverImage project={p} size={36} radius={4} />
                    <Txt style={{ flex: 1 }} numberOfLines={1} w="semi" color={session && p.id === library.currentId ? C.accent : C.text} size={14}>
                      {p.name}
                    </Txt>
                  </Pressable>
                ))}
              </>
            )}
            {!session && path !== '/' && <Action style={{ marginTop: 24 }} variant="rail" label="Connect gear" icon={Cable} onPress={() => router.push('/capture')} />}
          </ScrollView>
          <View style={[s.row, { gap: 0, borderTopWidth: 1, borderColor: C.line, paddingTop: 12 }]}>
            <Action
              variant="rail"
              icon={UserRound}
              style={{ flex: 1 }}
              label={library.profile.artist || 'Profile'}
              onPress={() => router.push('/profile')}
            />
            <Action
              icon={Settings2}
              label="Settings"
              selected={path === '/settings' || path === '/profile'}
              compact
              onPress={() => router.push('/settings')}
            />
          </View>
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        {!rail && <Header session={session} onNew={onNew} />}
        {children}
      </View>
    </View>
  );
}

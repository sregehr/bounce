import { useEffect, type ReactNode } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Cable, Disc3, Library, Plus, Settings2, UserRound } from 'lucide-react-native';

import { micLead, mixLead, songLead } from '@/data/songs';
import { setCurrent, useLibrary } from '@/data/store';
import { shell, type ShellTab } from '@/shell';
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
import { TOP_NAV_HEIGHT, hidesTabBar, tabFor, type Tab } from './tabs';
import { setPhoneBarRoom, useBar, useGutter, useWide } from './wide';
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
  // With no beat to record over, the mic screen is the full-screen empty state, which has the header in it.
  const nothingToRecord = useLibrary((l) => path === '/vocals' && !l.projects.some((p) => p.id === l.currentId && !p.saved));
  const guarded = useGuarded();
  const holding = useRecordControl()?.holding;
  const booth = useArtistViewOpen();
  if (
    !tabFor(path) ||
    emptyReleases ||
    nothingToRecord ||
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

// The iPhone app's tabs, in the phone's own tab bar. Each names the system icon it is drawn with.
const PHONE_TABS: (ShellTab & { id: Tab })[] = [
  { id: 'home', title: 'Library', symbol: 'square.stack' },
  { id: 'song', title: 'Session', symbol: 'music.note.list' },
  { id: 'mic', title: 'Record', symbol: 'mic' },
  { id: 'mix', title: 'Mix', symbol: 'slider.horizontal.3' },
  { id: 'vault', title: 'Releases', symbol: 'opticaldisc' },
];

/**
 * Bottom navigation in the iPhone app: Library, Session, Record, Mix and Releases in the phone's
 * own floating tab bar, which the app draws over the page (see `tabBar` in shell.ts). Every tab
 * always works; one with nothing to show yet opens the screen that offers the way there.
 * This draws nothing itself: it tells the bar what to show, and follows a tap. In a browser and
 * on a computer there is no such bar, and the navigation stays at the top.
 */
export function PhoneTabs() {
  const bar = shell?.tabBar;
  const path = usePathname();
  const library = useLibrary((l) => l);
  const recording = useEngine((e) => e.take.mode !== 'idle' || e.capture.status !== 'idle');
  const guarded = useGuarded();
  const holding = !!useRecordControl()?.holding;
  const booth = useArtistViewOpen() && path === '/vocals';
  const tab = tabFor(path, !!library.projects.find((p) => p.id === library.currentId)?.saved);
  // While a take runs or waits to be saved, or the phone is handed over in the artist view, the
  // bar steps aside: a stray tap cannot end a take. Sheets and mastering have their own way back.
  const hidden = !tab || hidesTabBar(path) || recording || guarded || holding || booth;

  useEffect(() => {
    if (!bar) return;
    let current = true;
    void bar.show({ tabs: PHONE_TABS, selected: tab, hidden }).then((room) => current && setPhoneBarRoom(hidden ? 0 : room));
    return () => {
      current = false;
    };
  }, [bar, tab, hidden]);

  useEffect(() => {
    if (!bar) return;
    return bar.onSelect((id) => {
      const lead = id === 'home' ? { to: '/' as const, id: null } : id === 'song' ? songLead(library) : id === 'mic' ? micLead(library) : id === 'mix' ? mixLead(library) : { to: '/vault' as const, id: null };
      if (lead.id) setCurrent(lead.id);
      // Tabs sit one level above the library, so the stack never grows as you move between them.
      if (lead.to !== path) {
        if (router.canDismiss()) router.dismissAll();
        if (lead.to === '/') router.navigate('/');
        else router.push(lead.to);
      }
      // The bar lights the tab it was tapped on; put it back to the screen that is really in view.
      else void bar.show({ tabs: PHONE_TABS, selected: tab, hidden });
    });
  }, [bar, library, path, tab, hidden]);
  return null;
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
  // In the iPhone app the page ends above the phone's tab bar.
  const bar = useBar();
  const rail = width - insets.left - insets.right >= 1312;
  const railWidth = rail ? 224 : 0;
  const recent = library.projects
    .filter((p) => !p.saved)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 6);
  return (
    <View
      style={{ flex: 1, paddingLeft: insets.left, paddingRight: insets.right, paddingTop: insets.top, paddingBottom: insets.bottom + bar.room, flexDirection: 'row' }}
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

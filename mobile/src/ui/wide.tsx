import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';

/**
 * True inside a sheet the system draws (a page sheet on an iPad is a column about as wide as the
 * phone layouts are designed for, whatever the size of the screen behind it). Screens in one
 * keep the single column and its ordinary margins.
 */
export const Narrow = createContext(false);

/** The widest the wide layout grows on a big display; beyond it the app sits centred. */
export const WIDE_MAX = 1440;

/**
 * Whether there is room for the wide, two-pane layout: a tablet on its side, or a desktop browser window.
 * A phone, a tablet held upright, and a narrow Split View keep the single column; see `useRoomy`.
 */
export function useWide() {
  const { width } = useWindowDimensions();
  const narrow = useContext(Narrow);
  return !narrow && width >= 960;
}

/**
 * Two panes side by side in the wide layout, filling the height left under the header.
 * `side` is the fixed width of the right pane; without it the two share the room.
 */
export function Columns({ left, right, side, gap = 40, inner = 16, style }: { left: ReactNode; right: ReactNode; side?: number; gap?: number; inner?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flex: 1, flexDirection: 'row', gap, minHeight: 0 }, style]}>
      <View style={{ flex: 1, minWidth: 0, gap: inner }}>{left}</View>
      <View style={[side ? { width: side } : { flex: 1, minWidth: 0 }, { gap: inner }]}>{right}</View>
    </View>
  );
}

/** From this width up, the single column stops being a phone's: a tablet held upright, or sharing the screen. */
const ROOMY_FROM = 600;
/** The widest the single column of content grows; a line of text much longer than this is hard to read. */
export const READ_WIDTH = 840;

// How much of the bottom of the screen the phone's own tab bar takes while it is showing
// (see `PhoneTabs` in TabBar.tsx), above the home-indicator inset. Nothing when there is no bar.
let phoneBarRoom = 0;
const watching = new Set<() => void>();
export function setPhoneBarRoom(room: number) {
  if (room === phoneBarRoom) return;
  phoneBarRoom = room;
  watching.forEach((tell) => tell());
}
const watch = (tell: () => void) => {
  watching.add(tell);
  return () => void watching.delete(tell);
};

/**
 * The measurements of the bottom bar. `room` is what the bar takes up, not counting the
 * home-indicator inset below it: screens end their content that far above the bottom edge.
 * Only the iPhone app has a bottom bar; everywhere else the navigation is at the top and `room` is nothing.
 */
export function useBar() {
  const { width } = useWindowDimensions();
  const room = useSyncExternalStore(watch, () => phoneBarRoom, () => 0);
  return width >= ROOMY_FROM
    ? { height: 68, glyph: 24, label: 14, max: 500, lift: 14, room }
    : { height: 64, glyph: 22, label: 13, max: 500, lift: 10, room };
}

/**
 * A single column with room around it: a tablet held upright, a wide Split View, or a tall
 * browser window. The screen is used edge to edge, with the content in a readable column down the
 * middle, rather than a phone-sized strip.
 */
export function useRoomy() {
  const { width } = useWindowDimensions();
  const narrow = useContext(Narrow);
  return !useWide() && !narrow && width >= ROOMY_FROM;
}

/** The margin either side of single-column content: `base` on a phone, and whatever centres the column when there is room. */
export function useGutter(base = 24) {
  const { width } = useWindowDimensions();
  return useRoomy() ? Math.max(base, Math.round((width - READ_WIDTH) / 2)) : base;
}

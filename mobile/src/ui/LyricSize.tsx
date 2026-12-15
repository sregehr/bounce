import { Platform, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Minus, Plus } from 'lucide-react-native';
import { setSettings, useLibrary } from '@/data/store';
import { Action } from './Actions';
import { Txt, s } from './kit';
import { C, F } from './theme';
import { useDrawScale } from './type';

const MIN = -2;
const MAX = 4;

function useStep() {
  return useLibrary((library) => library.settings.lyricSizeStep ?? 0);
}

// Use the safe window width. Session can have a Library rail that the recorder
// doesn't have, so percentages of their parent views would give different wraps.
export function useLyricPanel(wide: boolean) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const fraction = width < 1100 || (width <= 1200 && height < 910) ? 0.45 : 0.4;
  return {
    width: Math.round((width - insets.left - insets.right) * fraction),
    padding: wide ? 22 : width >= 600 ? 30 : 18,
  };
}

// Reserve the same gutter even if the words only overflow in one view.
export const lyricScroll = Platform.OS === 'web' ? {
  colorScheme: 'dark',
  scrollbarWidth: 'thin',
  scrollbarColor: C.waveDim + ' ' + C.bg,
  scrollbarGutter: 'stable',
} as const : {};

export function useLyricStyle(large: boolean, expanded = false, artist = false) {
  const base = expanded ? (large ? 44 : 28) : large ? 26 : 21;
  const fontSize = (base + useStep() * 3 + (artist ? 3 : 0)) * useDrawScale();
  return {
    fontSize,
    color: C.text,
    fontFamily: F.display,
    lineHeight: Math.round(fontSize * 1.45),
    letterSpacing: -0.024 * fontSize,
    paddingRight: 12,
    ...(Platform.OS === 'web' && { whiteSpace: 'pre-wrap', overflowWrap: 'break-word' }),
  } as const;
}

export function LyricSizeControls({ onResize }: { onResize?: () => void }) {
  const step = useStep();
  const resize = (change: -1 | 1) => {
    setSettings({ lyricSizeStep: Math.max(MIN, Math.min(MAX, step + change)) });
    onResize?.();
  };
  return (
    <View style={[s.row, { gap: 0 }]}>
      <Action compact label="Smaller lyrics" icon={Minus} size={17} disabled={step <= MIN} onPress={() => resize(-1)} />
      <Txt size={16} w="semi" color={C.muted}>Aa</Txt>
      <Action compact label="Larger lyrics" icon={Plus} size={17} disabled={step >= MAX} onPress={() => resize(1)} />
    </View>
  );
}

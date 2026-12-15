import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronsDown, Maximize2, Minimize2, Pencil, X } from 'lucide-react-native';

import { Action } from './Actions';
import { Txt, s } from './kit';
import { MAX_TEXT_SCALE } from './type';
import { LyricSizeControls, lyricScroll, useLyricStyle } from './LyricSize';

type Props = {
  text: string;
  large: boolean;
  editable: boolean;
  expanded: boolean;
  toggleFocus: () => void;
  hide: () => void;
  progress: number | null;
  artist: boolean;
};

export function VocalLyrics({ text, large, editable, expanded, toggleFocus, hide, progress, artist }: Props) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [viewport, setViewport] = useState(0);
  const [content, setContent] = useState(0);
  const [auto, follow] = useState(false);
  const lyricStyle = useLyricStyle(large, expanded, artist);

  // Untimed lyrics follow the transport proportionally. Keep the last position
  // on pause, and give control back to the performer on manual scrolling.
  useEffect(() => {
    if (!auto || progress === null || !viewport || content <= viewport) return;
    scroll.current?.scrollTo({ y: (content - viewport) * Math.min(1, Math.max(0, progress)), animated: false });
  }, [auto, progress, viewport, content]);

  const manual = () => {
    if (auto) follow(false);
  };
  return (
    <View style={{ flex: 1, minHeight: 0, maxWidth: expanded ? 1080 : undefined, alignSelf: 'center', width: '100%' }}>
      <View style={[s.row, s.between, { gap: 4 }]}>
        <Txt w="heavy" size={large ? 31 : 23} ls={-0.045} style={{ flexShrink: 1 }}>
          Lyrics
        </Txt>
        <View style={[s.row, { gap: 0 }]}>
          {editable && <Action icon={Pencil} label="Edit lyrics" compact={!large} size={16} onPress={() => router.push('/song?lyrics=1')} />}
          <Action
            icon={expanded ? Minimize2 : Maximize2}
            compact
            size={19}
            label={expanded ? 'Exit lyrics focus' : 'Expand lyrics'}
            onPress={toggleFocus}
          />
          {!expanded && <Action compact icon={X} label="Hide lyrics" onPress={hide} />}
        </View>
      </View>
      <View style={[s.row, s.between, s.divided, { gap: 0, marginBottom: 12 }]}>
        <Action
          icon={ChevronsDown}
          label="Auto-scroll"
          selected={auto}
          size={18}
          onPress={() => follow(!auto)}
          style={{ paddingHorizontal: 0, flexShrink: 1 }}
        />
        <LyricSizeControls />
      </View>
      <ScrollView
        accessibilityLabel="Lyric sheet"
        ref={scroll}
        style={{ ...lyricScroll, flex: 1, minHeight: 0 }}
        contentContainerStyle={{ paddingBottom: 18 }}
        onLayout={(e) => setViewport(e.nativeEvent.layout.height)}
        onContentSizeChange={(_, h) => setContent(h)}
        onScrollBeginDrag={manual}
        onTouchStart={manual}
        {...(Platform.OS === 'web' && { onWheel: manual, onKeyDown: manual, onMouseDown: manual })}
      >
        <Text maxFontSizeMultiplier={MAX_TEXT_SCALE} style={lyricStyle}>
          {text}
        </Text>
      </ScrollView>
    </View>
  );
}

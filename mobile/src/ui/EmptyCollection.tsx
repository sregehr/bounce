import type { ReactNode } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';

import { Muted, Txt } from './kit';
import { Logo } from './Logo';

export function EmptyCollection({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  const compact = height < 550;
  const roomy = width >= 640;
  return (
    <ScrollView contentContainerStyle={{ alignItems: 'center', flexGrow: 1, justifyContent: 'center', paddingBottom: compact ? 8 : 40, gap: compact ? 8 : 16 }}>
      <View aria-hidden style={{ marginBottom: compact ? 0 : roomy ? 18 : 10 }}>
        <Logo width={Math.min(width * 0.74, compact ? 228 : roomy ? 418 : 300)} />
      </View>
      <Txt center w="heavy" size={roomy && !compact ? 38 : 28} ls={-0.05}>
        {title}
      </Txt>
      <View style={{ maxWidth: 480 }}>
        <Muted center>{description}</Muted>
      </View>
      {children}
    </ScrollView>
  );
}

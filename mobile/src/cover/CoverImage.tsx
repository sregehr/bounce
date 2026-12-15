import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';

import { blobUrl, blobs } from '@/data/db';
import type { Project } from '@/data/model';
import { WAVES } from '@/ui/Logo';
import { C } from '@/ui/theme';
import { Txt } from '@/ui/kit';

const urls = new Map<string, string>();

/** A URL for a stored image, made once and reused. */
export function useStoredImage(key: string | null | undefined): string | null {
  const [loaded, setLoaded] = useState<{key: string; url: string} | null>(null);
  useEffect(() => {
    let live = true;
    if (!key || urls.has(key)) return;
    blobs.get(key).then((blob) => {
      if (!live || !blob) return;
      const made = blobUrl(blob);
      urls.set(key, made);
      setLoaded({key, url: made});
    }, () => {});
    return () => {
      live = false;
    };
  }, [key]);
  return key ? (loaded?.key === key ? loaded.url : urls.get(key) ?? null) : null;
}

/** A hue picked from the name, so songs without a photo still look different from each other. */
export function tint(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
  return h;
}

/** A song's cover: its photo if it has one, otherwise a coloured tile with its initial. */
export function CoverImage({ project, size, radius = 12, fill }: { project: Project; size?: number; radius?: number; fill?: boolean }) {
  const url = useStoredImage(project.cover.imageKey ?? project.cover.photoKey);
  const box = fill ? ({ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const) : { width: size, height: size, borderRadius: radius };
  if (url) return <Image source={{ uri: url }} accessibilityIgnoresInvertColors style={[box, { backgroundColor: C.surface }]} resizeMode="cover" />;
  const hue = tint(project.name);
  return (
    <View style={[box, { backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }]}>
      <Image source={WAVES} resizeMode="stretch" style={{ position: 'absolute', width: '145%', height: '145%', transform: [{ rotate: `${hue}deg` }] }} />
      <Txt size={fill ? 120 : Math.round((size ?? 40) * 0.48)} w="heavy" color={C.text} lh={1.1} style={{ transform: [{ skewX: '-12deg' }] }}>
        {(Array.from(project.name.trim())[0] ?? 'W').toUpperCase()}
      </Txt>
    </View>
  );
}

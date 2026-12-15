import { useEffect } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { activeTake, pruneRecovery, recoverSnapshot, saveVersion, useLibrary } from '@/data/store';
import { KEEP_DAYS, VERSIONS } from '@/data/recovery';
import { Btn, Eyebrow, Muted, Screen, SeekTrack, TopBar, Txt } from '@/ui/kit';
import { useTask } from '@/ui/hooks';
import { C, clock, plural } from '@/ui/theme';

const labels = { auto: 'Autosaved', saved: 'Saved version', remote: 'Before sync', deleted: 'Deleted' };

export default function History() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  useEffect(pruneRecovery, []);
  const current = useLibrary((l) => l.projects.find((p) => p.id === id));
  const recovery = useLibrary((l) => l.recovery);
  const entries = recovery?.filter((s) => (id ? s.project.id === id && s.kind !== 'deleted' : s.kind === 'deleted')) ?? [];
  const roomy = useWindowDimensions().width >= 760;
  const task = useTask();
  const restore = (key: string) =>
    task.run(async () => {
      const p = await recoverSnapshot(key);
      router.replace(p.saved ? '/vault' : '/song');
    });

  return (
    <Screen gap={20} style={{ maxWidth: 1060, width: '100%', alignSelf: 'center' }}>
      <TopBar left={id ? 'Version history' : 'Recently deleted'} back={{ to: id ? '/' : '/settings' }} />
      <View style={roomy && { flexDirection: 'row', alignItems: 'center', gap: 36 }}>
        <View style={[{ gap: 10 }, roomy && { flex: 1 }]}>
          {current && (
            <Txt size={30} w="heavy" ls={-0.04}>
              {current.name}
            </Txt>
          )}
          <Muted size={15}>
            {id
              ? `This device keeps up to ${VERSIONS} versions for ${KEEP_DAYS} days. Restore a copy to hear an earlier version alongside your current work.`
              : `Deleted sessions and releases stay on this device for ${KEEP_DAYS} days. Restoring brings them back to your library.`}
          </Muted>
        </View>
        {current && (
          <Btn
            label="Save version"
            disabled={task.busy}
            style={[{ flexGrow: 0 }, roomy ? { width: 182 } : { marginTop: 14 }]}
            onPress={() => saveVersion(current.id)}
          />
        )}
      </View>
      {task.error && <Txt color={C.recText}>{task.error}</Txt>}
      {!entries.length && <Muted>{id ? 'Your first edit will save the previous version here.' : 'No recently deleted songs.'}</Muted>}
      {entries.map(({ id: key, kind, project, at }) => (
        <View
          key={key}
          style={{
            gap: roomy ? 36 : 14,
            paddingTop: 20,
            borderTopWidth: 1,
            borderColor: C.line,
            flexDirection: roomy ? 'row' : 'column',
            alignItems: roomy ? 'center' : 'stretch',
          }}
        >
          <View style={[{ gap: 6 }, roomy && { flex: 1 }]}>
            <Eyebrow accent>{id ? labels[kind] : project.saved ? 'Release' : 'Session'}</Eyebrow>
            <Txt w="heavy" size={22}>
              {project.name}
            </Txt>
            <Muted size={14}>
              {new Date(at).toLocaleString()} · {clock(project.stats?.durationSec ?? project.beat.durationSec)} · {plural(project.takes.length, 'take')}
            </Muted>
            {!!project.lyrics.trim() && (
              <Txt size={15} color={C.muted}>
                {project.lyrics.trim().split('\n')[0].slice(0, 100)}
              </Txt>
            )}
          </View>
          {roomy && (
            <View style={{ width: '22%' }} pointerEvents="none" aria-hidden>
              <SeekTrack disabled dense peaks={activeTake(project)?.wave ?? project.beat.wave} height={44} progress={0} rest={C.muted} onSeek={() => {}} />
            </View>
          )}
          <Btn
            label={id ? 'Restore a copy' : 'Restore'}
            kind="outline"
            disabled={task.busy}
            onPress={() => void restore(key)}
            style={[{ flexGrow: 0, minHeight: 44 }, roomy && { width: 182 }]}
          />
        </View>
      ))}
    </Screen>
  );
}

import { View } from 'react-native';
import { useMutation } from 'convex/react';
import { api } from '../../convex/_generated/api';
import { useAccount } from '@/auth/account';
import { setSync, syncNow, useCloudStatus } from '@/auth/cloud';
import { getLibrary, useLibrary } from '@/data/store';
import { Eyebrow, Muted, NavLink, Option } from './kit';
import { C } from './theme';
import { useTask } from './hooks';
import { useWide } from './wide';

const messages = {
  paused: 'Sync paused.',
  storage: 'Sync paused because changes couldn’t be saved on this device.',
  synced: 'Up to date.',
  working: 'Syncing songs…',
  busy: 'Sync will resume when you finish editing or recording.',
  changed: 'Checking for changes…',
  waiting: 'Waiting for audio or artwork. Check your backup below.',
  error: 'Some changes couldn’t sync. Your local work is here. Retrying automatically.',
  offline: 'Offline. Changes will sync when you reconnect.',
  full: 'Cloud library full. New songs stay on this device.',
  unlinked: 'This device belongs to another account. Sign in with the original account.',
};

export function CloudSettings() {
  const { me, loading } = useAccount();
  const claim = useMutation(api.backup.claim);
  const setup = useTask();
  const toggle = (on: boolean) => {
    if (!me || setup.busy) return;
    if (!on) return setSync(me.id, false);
    void setup.run(async () => {
      const { deviceId, deviceSecret: secret } = getLibrary().settings;
      const linked = await claim({ deviceId, secret }).catch(() => {
        throw new Error('Couldn’t connect. Try again when you’re online.');
      });
      if (!linked) throw new Error(messages.unlinked);
      if (getLibrary().settings.deviceId === deviceId) setSync(me.id, true);
    });
  };
  const cloud = useLibrary((l) => l.cloud);
  const backup = useLibrary((l) => l.settings.backup);
  const status = useCloudStatus();
  const wide = useWide();
  const enabled = cloud?.enabled && cloud.account === me?.id;
  return (
    <View style={{ paddingVertical: 14, borderTopWidth: 1, borderColor: C.line, gap: 8 }}>
      <Eyebrow accent>WAVFWD Cloud</Eyebrow>
      {loading ? (
        <Muted>Checking account…</Muted>
      ) : !me ? (
        <>
          <Muted size={14}>{cloud?.enabled ? 'Sync paused. Sign back in to continue.' : 'Sign in to sync sessions and releases across your devices.'}</Muted>
          {!wide && <NavLink to="/profile">Go to Profile</NavLink>}
        </>
      ) : cloud && cloud.account !== me.id ? (
        <Muted size={14}>{messages.unlinked}</Muted>
      ) : (
        <>
          {backup || enabled ? (
            <Option
              label="Sync this library"
              checked={!!enabled}
              onChange={toggle}
              sub={setup.busy ? 'Connecting…' : !backup ? 'Paused while backup is off.' : enabled ? messages[status] : 'Off on this device.'}
            />
          ) : (
            <Muted size={14}>Turn on backup below to enable sync.</Muted>
          )}
          {setup.error && (
            <Muted size={14} style={{ color: C.recText }}>
              {setup.error}
            </Muted>
          )}
          <Muted size={13}>
            Merges sessions and releases with your account. Edits and deletions sync both ways. Offline conflicts keep a separate copy. Songs stay here after
            you sign out.
          </Muted>
          {enabled && backup && status !== 'working' && <NavLink onPress={syncNow}>Sync now</NavLink>}
        </>
      )}
    </View>
  );
}

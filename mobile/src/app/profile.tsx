import { Image, ScrollView, View } from 'react-native';

import { AccountPanel } from '@/auth/account';
import { backendAvailable } from '@/auth/backend';
import { setProfile, useLibrary } from '@/data/store';
import { WAVES } from '@/ui/Logo';
import { C } from '@/ui/theme';
import { Eyebrow, Field, Muted, TopBar, Txt } from '@/ui/kit';
import { Workspace } from '@/ui/TabBar';
import { Columns, useWide } from '@/ui/wide';

import { SettingsBody } from './settings';

/** The sections of the Profile screen, for it and for the wide page it shares with Settings. */
export function ProfileBody() {
  const artist = useLibrary((l) => l.profile.artist);
  const producer = useLibrary((l) => l.profile.producer);
  return (
    <>
      <View style={{ backgroundColor: '#000', borderRadius: 16, overflow: 'hidden', gap: 6, padding: 18, minHeight: 120, justifyContent: 'center' }}>
        <Image source={WAVES} aria-hidden resizeMode="stretch" style={{ position: 'absolute', width: '100%', height: '100%', left: 0, top: 0, opacity: 0.42 }} />
        <Eyebrow color={C.accent}>Artist credit</Eyebrow>
        <Txt w="heavy" size={30} ls={-0.045} numberOfLines={2}>{artist.trim() || 'Your name'}</Txt>
        {!!producer.trim() && <Txt w="medium" size={14}>Produced by {producer.trim()}</Txt>}
      </View>
      <View style={{ gap: 8 }}>
        <Eyebrow>Artist</Eyebrow>
        <Field label="Artist name" value={artist} onChangeText={(name) => setProfile({ artist: name })} placeholder="Artist name" maxLength={40} autoCapitalize="words" />
        <Muted size={13}>Used on a song when no other artist is named on it.</Muted>
      </View>

      <View style={{ gap: 8 }}>
        <Eyebrow>Producer</Eyebrow>
        <Field label="Producer name" value={producer} onChangeText={(name) => setProfile({ producer: name })} placeholder="Optional. Leave empty if it's you" maxLength={40} autoCapitalize="words" />
        <Muted size={13}>Credited as the producer on songs you finish. You can change it on each song.</Muted>
      </View>

      {backendAvailable && (
        <View style={{ gap: 8 }}>
          <Eyebrow>Account</Eyebrow>
          <AccountPanel returnTo="/profile" />
        </View>
      )}
    </>
  );
}

/** Who you are: the name that goes on your songs, and the account you are signed in with. */
export default function Profile() {
  // Wide: there is room for Settings beside it, so the two are one page.
  if (useWide())
    return (
      <Workspace><ScrollView contentContainerStyle={{padding:36,flexGrow:1}}>

        <Columns
          gap={56}
          inner={18}
          left={
            <>
              <TopBar left="Profile" />
              <ProfileBody />
            </>
          }
          right={
            <>
              <TopBar left="Settings" />
              <SettingsBody />
            </>
          }
        />
      </ScrollView></Workspace>
    );

  return (
    <Workspace><ScrollView contentContainerStyle={{padding:24,gap:18}}>
      <TopBar left="Profile" />

      <ProfileBody />
    </ScrollView></Workspace>
  );
}

import { View } from 'react-native';

import { Eyebrow, Muted, Screen, TopBar } from '@/ui/kit';

// What WAVFWD does with what you give it, in plain words. Keep this true: change it in the
// same commit as anything that changes where recordings, photos or account details go.
const SECTIONS: { title: string; body: string[] }[] = [
  {
    title: 'What stays on your device',
    body: [
      'Your beats, vocal takes, mixes, covers and settings are saved on the device you make them on. WAVFWD works without an account, and you can delete everything from Settings at any time.',
      'The microphone is only listened to while you are capturing a beat, recording, or checking your timing.',
    ],
  },
  {
    title: 'Backup',
    body: [
      'Backup is on until you turn it off in Settings. While it is on, a copy of your library is kept on the WAVFWD server: beats, takes, the details of each song, and its cover, including the photo of the artist.',
      'Turning off backup pauses cloud sync and stops new backups.',
    ],
  },
  {
    title: 'Sync and recovery',
    body: [
      'On the web, you can turn on WAVFWD Cloud for each signed-in device. Sessions, audio, lyrics, mixes, artwork and releases are copied to your account. Edits and deletions carry across synced devices. Signing out pauses sync and leaves local copies in place.',
      'Each device keeps up to 12 previous versions per song for up to 30 days and holds deleted songs for 30 days. These recovery copies stay on that device. Clearing local data removes them. Deleting a synced song leaves a record of its ID and revision so an offline device can catch up.',
    ],
  },
  {
    title: 'Signing in',
    body: [
      'Signing in is optional. If you sign in with Google or Apple, WAVFWD receives your name, email address and profile picture from them and keeps them with your account. It never sees your password.',
      'Your account also records how many AI covers you have made.',
    ],
  },
  {
    title: 'AI covers',
    body: [
      'When you make a scene with AI, the description you type is sent through OpenRouter to the company that runs the image model, currently Google. The photo of the artist is only sent with it if you choose to have the artist redrawn into the scene.',
      'WAVFWD keeps a record of each request: its description, when it was made and what it cost. The finished picture is saved with your song like any other cover.',
    ],
  },
  {
    title: 'Sending to Suno',
    body: [
      'When you choose to send a song, WAVFWD uploads the finished mix and its title to your Suno library. Remix prompts stay in the panel until you copy them or close it. Suno checks the audio, including for copyright, and writes out the lyrics from the vocals. From then on Suno keeps it under its own privacy policy, and you remove it in Suno.',
      'You sign in at Suno, so WAVFWD never sees your Suno password. Suno gives WAVFWD a sign-in that lets it read your Suno profile and credits and add songs to your library. WAVFWD keeps that sign-in only in your browser, not on its server, and forgets it when you sign out of Suno or of WAVFWD.',
      'On the website, the song and the sign-in pass through the WAVFWD server on their way to Suno, because Suno only accepts them from there. The server hands them on and keeps nothing.',
    ],
  },
  {
    title: 'What WAVFWD does not do',
    body: ['No advertising, no tracking across other apps or sites, and nothing you make or tell WAVFWD is sold or shared, beyond the services named above that are needed to do what you asked.'],
  },
  {
    title: 'Removing your data',
    body: [
      'Deleting everything in Settings removes your library from the device. Songs already synced to your account remain in WAVFWD Cloud.',
      'Removing an account and its backup from the server is not built into the app yet. Ask the developer and it will be removed.',
    ],
  },
];

export default function Privacy() {
  return (
    <Screen gap={22} padBottom={40}>
      <TopBar back={{ to: '/settings' }} left="Privacy" />
      <Muted size={13}>Last updated 15 December 2026.</Muted>
      {SECTIONS.map((section) => (
        <View key={section.title} style={{ gap: 8 }}>
          <Eyebrow>{section.title}</Eyebrow>
          {section.body.map((text) => (
            <Muted key={text} size={15}>
              {text}
            </Muted>
          ))}
        </View>
      ))}
    </Screen>
  );
}

import { Import, Mic } from 'lucide-react-native';
import { Action } from '@/ui/Actions';
import { View } from 'react-native';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';

import { importBeat } from '@/data/beats';
import { useOnScreen, useTask } from '@/ui/hooks';
import { GearConnect } from '@/ui/GearConnect';
import { setSettings, useLibrary } from '@/data/store';
import { closeInput, inputAllowed, openInput, setPair, useEngine, wake } from '@/engine/engine';
import { Btn, Card, Eyebrow, Muted, Screen, TopBar, Txt, s } from '@/ui/kit';
import { InputPanel } from '@/ui/parts';
import { C } from '@/ui/theme';
import { useWide } from '@/ui/wide';

export default function Capture() {
  const input = useEngine((e) => e.input);
  const voice = !!useLocalSearchParams<{ voice?: string }>().voice;
  const inputId = useLibrary((l) => (voice ? l.settings.inputId : l.settings.beatInputId));
  const prefer = voice ? 'mic' : 'gear';
  const live = input.status === 'ready';
  const wide = useWide();
  const navigation = useNavigation();
  const task = useTask();

  useOnScreen(() => {
    // Only connect on arrival when it will not throw a permission prompt at the user.
    if (!live && !input.error) void inputAllowed().then((ok) => void (ok && navigation.isFocused() && openInput(inputId, prefer)));
  });

  const pick = (deviceId: string) => {
    setSettings(voice ? { inputId: deviceId } : { beatInputId: deviceId });
    void openInput(deviceId, prefer);
  };

  // Imports work even if the mic is unavailable or permission was declined.
  const file = (
    <Action
      variant="outline"
      icon={Import}
      label={task.busy ? 'Opening…' : voice ? 'Import backing track' : 'Import file'}
      disabled={task.busy}
      onPress={() =>
        task.run(async () => {
          const project = await importBeat();
          if (project && navigation.isFocused()) router.replace(voice ? '/vocals' : '/song');
        })
      }
    />
  );
  if (!voice)
    return <GearConnect input={input} file={file} busy={task.busy} error={task.error} connect={() => void openInput(inputId, 'gear')} pick={pick} />;

  const title = (
    <View style={{ gap: 12 }}>
      <TopBar back={{ to: '/', onPress: closeInput }} left="Record vocals" right={wide ? file : undefined} />
      {!wide && file}
      {task.error && <Txt color={C.recText}>{task.error}</Txt>}
    </View>
  );

  const state = (
    <>
      <View style={[s.row, { gap: 8 }]}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: live ? C.accent : C.dim }} />
        <Eyebrow accent={live}>{live ? 'Connected' : input.status === 'opening' ? 'Connecting' : 'Not connected'}</Eyebrow>
      </View>
      {live ? (
        <InputPanel input={input} onPick={pick} onPair={setPair} />
      ) : (
        <>
          <Txt size={30} w="display">
            Sing it live
          </Txt>
          <Muted>{input.error ?? 'Choose your microphone. Recording starts only when you press Record vocals.'}</Muted>
          <Btn
            label={input.status === 'opening' ? 'Connecting…' : input.error ? 'Try again' : 'Connect'}
            busy={input.status === 'opening'}
            onPress={() => void openInput(inputId, prefer)}
          />
        </>
      )}
    </>
  );

  const arm = (
    <View style={{ width: '100%', maxWidth: 440, gap: 14 }}>
      <Txt size={wide ? 38 : 30} w="heavy" ls={-0.05}>
        Voice alone
      </Txt>
      <Muted size={16}>Record a vocal take with no backing track.</Muted>
      <Action
        variant="primary"
        icon={Mic}
        label="Record vocals"
        disabled={!live || task.busy}
        onPress={() => {
          wake();
          router.push('/record?voice=1');
        }}
      />
    </View>
  );

  const note = (
    <Muted size={13} center={!wide}>
      Silence at the start and end is trimmed after capture.
    </Muted>
  );

  // Wide: the connection on the left, with its note at the foot of the card, and the button to arm in the middle of the rest.
  if (wide)
    return (
      <Screen gap={24}>
        {title}
        <View style={{ flex: 1, flexDirection: 'row', gap: 40 }}>
          <Card style={{ flex: 1, padding: 24, gap: 22 }}>
            {state}
            <View style={{ flexGrow: 1, justifyContent: 'flex-end' }}>{note}</View>
          </Card>
          <View style={{ flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 28 }}>{arm}</View>
        </View>
      </Screen>
    );

  return (
    <Screen gap={24} padBottom={32}>
      {title}

      <Card style={{ borderColor: live ? C.accent : C.border }}>{state}</Card>

      <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 20 }}>{arm}</View>

      {note}
    </Screen>
  );
}

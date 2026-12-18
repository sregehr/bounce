import { useState } from 'react';
import { Image, Platform, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { chooseInput } from '@/ui/AudioInputs';
import { router, useLocalSearchParams } from 'expo-router';

import { Cable, Mic, Import, ArrowRight, AudioLines, ChevronLeft } from 'lucide-react-native';
import { Action } from '@/ui/Actions';
import { backupAvailable } from '@/data/backup';
import { DemoAction } from '@/ui/AddBeat';
import { importBeat, openDemo } from '@/data/beats';
import type { Project } from '@/data/model';
import { setProfile, useLibrary } from '@/data/store';
import { measureLatency, openInput, reportedLatencyMs, setPair, useEngine } from '@/engine/engine';
import { Btn, Card, Eyebrow, Muted, NavLink, Screen, TopBar, Txt, s } from '@/ui/kit';
import { ARTIST, Logo, Reveal } from '@/ui/Logo';
import { estimateMs } from '@/data/timing';
import { useTiming } from '@/ui/timing';
import { useTask } from '@/ui/hooks';
import { asSheet, useSheet } from '@/ui/nav';
import { ClapCheck, InputPanel, type ClapOutcome } from '@/ui/parts';
import { useTextScale } from '@/ui/type';
import { C } from '@/ui/theme';
import { useWide } from '@/ui/wide';

// The first launch is one screen: what WAVFWD is, and how to start a session. Everything it used to ask first
// (a name, an account, the microphone, the timing) is asked where it is needed. The two setup steps remain, as a sheet.
type StepId = 'welcome' | 'sound' | 'timing';

function Onboarding() {
  const wide = useWide();
  const { width, height } = useWindowDimensions();
  const scale = useTextScale();
  const [source, setSource] = useState(useLocalSearchParams<{ source?: string }>().source === 'voice');
  const insets = useSafeAreaInsets();
  const settings = useLibrary((l) => l.settings);
  const input = useEngine((e) => e.input);
  // Opened from the mic screen or Settings, this is just the two setup steps (sound check, timing) and then back again.
  const params = useLocalSearchParams<{ setup?: string }>();
  const setup = !!params.setup;
  const [step, setStep] = useState<StepId>(setup ? 'sound' : 'welcome');
  const sheet = useSheet();
  const leave = () => (sheet ? sheet.close() : router.canGoBack() ? router.back() : router.replace('/'));
  const [timing, setTiming] = useState<{
    ms: number;
    measured: boolean;
    heard: number;
    of: number;
    /** Done by hand, and how: clapped or tapped. */ by?: 'claps' | 'taps';
  } | null>(null);
  const [tapping, setTapping] = useState(false);
  const check = useTask();
  const start = useTask();
  const live = input.status === 'ready';

  const route = useTiming();
  // What this setup starts at before any check: 84 ms on a phone's own microphone, 230 ms on wireless earbuds, and so on.
  const estimate = estimateMs(route.route, reportedLatencyMs());
  const setupName = [route.route.input, route.route.output].filter(Boolean).join(' and ') || 'this setup';
  const runCheck = () =>
    check.run(async () => {
      const result = await measureLatency();
      const ms = result.medianMs !== null ? Math.round(result.medianMs) : estimate;
      route.set(result.medianMs !== null ? ms : null);
      setTiming({ ms, measured: result.medianMs !== null, heard: result.detected, of: result.clicks });
    });
  const clapped = (outcome: ClapOutcome) => {
    setTapping(false);
    const ms = outcome.ms !== null ? Math.min(500, outcome.ms) : estimate;
    route.set(outcome.ms !== null ? ms : null);
    setTiming({ ms, measured: outcome.ms !== null, heard: outcome.matched, of: outcome.clicks, by: outcome.by });
  };
  const finish = (work?: () => Promise<Project | null>, to: '/song' | '/capture' | '/capture?voice=1' | '/settings' | '/' = '/song') =>
    start.run(async () => {
      if (work && !(await work())) return;
      setProfile({ onboarded: true });
      router.replace(to);
    });

  if (step === 'welcome') {
    const heroHeight = wide ? height : Math.max(238, Math.min(height * 0.416, width * 0.88));
    const size = Math.min(76, wide ? width * 0.049 : width * 0.122, wide ? 76 : 66) / scale;
    const artwork = (
      <View aria-hidden style={{ overflow: 'hidden', height: heroHeight, width: wide ? '59%' : '100%', backgroundColor: 'black' }}>
        <Image
          source={ARTIST}
          resizeMode="stretch"
          style={{ position: 'absolute', width: (heroHeight * 1800) / 850, height: heroHeight, left: '50%', marginLeft: -heroHeight * 1.273 }}
        />
      </View>
    );
    const file = (
      <Action
        icon={Import}
        variant="outline"
        label="Import file"
        style={{ flexGrow: 1, flexBasis: 132 * scale }}
        disabled={start.busy}
        onPress={() => finish(importBeat)}
      />
    );
    return (
      <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', backgroundColor: '#050606' }}>
        {wide && artwork}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, alignItems: 'center' }}>
          {!wide && artwork}
          <View
            style={{
              flexGrow: 1,
              justifyContent: 'center',
              width: '100%',
              maxWidth: wide ? 540 : 530,
              paddingTop: wide ? 38 : 16,
              paddingBottom: insets.bottom + 22,
              paddingHorizontal: wide ? 38 : 20,
            }}
          >
            <Reveal key={String(source)}>
              <View style={{ alignItems: 'center', gap: wide ? 22 : 14 }}>
                <Logo width={wide ? 162 : 128} />
                <View>
                  <Txt center size={size} w="heavy" lh={1.04} ls={-0.066}>
                    {source ? 'Record' : Platform.OS === 'web' ? 'From sampler' : 'Catch it'}
                  </Txt>
                  <Txt center size={size} w="heavy" lh={1.06} ls={-0.066} color={C.accent}>
                    {source ? 'vocals.' : Platform.OS === 'web' ? 'to Suno.' : 'while it’s live.'}
                  </Txt>
                </View>
                {!source && Platform.OS === 'web' && (
                  <Muted center size={16}>
                    Record a beat from your gear, layer vocals and master your track. Send it to Suno if you want to try an AI remix.
                  </Muted>
                )}
                <View style={{ width: '100%', gap: 12 }}>
                  {source ? (
                    <>
                      <Action
                        icon={Mic}
                        label="Voice alone"
                        variant="primary"
                        disabled={start.busy}
                        onPress={() => finish(undefined, '/capture?voice=1')}
                      />
                      <Action icon={AudioLines} label="Over a backing track" variant="outline" disabled={start.busy} onPress={() => finish(importBeat)} />
                      <Action icon={ChevronLeft} label="Back" disabled={start.busy} onPress={() => setSource(false)} />
                    </>
                  ) : (
                    <>
                      <Action icon={Cable} label="Connect gear" variant="primary" disabled={start.busy} onPress={() => finish(undefined, '/capture')} />
                      <View style={[s.row, { gap: 10, flexWrap: 'wrap', alignItems: 'stretch' }]}>
                        <Action
                          icon={Mic}
                          label="Record vocals"
                          variant="outline"
                          style={{ flexGrow: 1, flexBasis: 154 * scale }}
                          disabled={start.busy}
                          onPress={() => setSource(true)}
                        />
                        {file}
                      </View>
                      <DemoAction disabled={start.busy} onPress={() => finish(openDemo)} />
                    </>
                  )}
                  {start.busy && <Muted center>Opening audio…</Muted>}
                  {start.error && (
                    <Txt center size={14} color={C.recText}>
                      {start.error}
                    </Txt>
                  )}
                  <View style={{ marginTop: 6, borderTopWidth: 1, borderColor: C.line, paddingTop: 16 }}>
                    <Muted size={13} center>
                      {live ? 'Input connected.' : 'Mic off.'}{' '}
                      {settings.backup && backupAvailable ? 'Backup is on for saved work.' : 'Work is saved on this device.'}
                    </Muted>
                    <View style={[s.row, { justifyContent: 'center', flexWrap: 'wrap', gap: 2 }]}>
                      <NavLink size={14} onPress={() => finish(undefined, '/settings')}>
                        Manage backup
                      </NavLink>
                      <Action
                        label="Open Library"
                        icon={ArrowRight}
                        size={16}
                        style={{ flexDirection: 'row-reverse' }}
                        disabled={start.busy}
                        onPress={() => finish(undefined, '/')}
                      />
                    </View>
                  </View>
                </View>
              </View>
            </Reveal>
          </View>
        </ScrollView>
      </View>
    );
  }

  // Only the next useful action is lime: connecting, then continuing; a check that failed leads with the way that works.
  const failed = !!timing && !timing.measured;
  const measured = timing ? timing.measured : route.measured;
  const steps = (
    <>
      {/* The first of the two setup steps closes the sheet; the second steps back to the first. */}
      {setup && <TopBar back={step === 'timing' ? { onBack: () => setStep('sound') } : true} left="Setup" />}

      {step === 'sound' && (
        <>
          <View style={{ gap: 8, paddingTop: 24 }}>
            <Txt size={34} w="display" lh={1.05}>
              Sound check
            </Txt>
            <Muted size={15}>
              {live
                ? 'Make some noise: the meters should move. Wear headphones when you record vocals, so the beat stays out of the mic.'
                : 'Choose a microphone for vocals or an audio interface for your gear.'}
            </Muted>
          </View>
          <Card>
            <View style={[s.row, { gap: 8 }]}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: live ? C.accent : C.dim }} />
              <Eyebrow accent={live}>{live ? 'Connected' : input.status === 'opening' ? 'Connecting' : 'Not connected'}</Eyebrow>
            </View>
            {live ? (
              <InputPanel
                input={input}
                onPair={setPair}
                onPick={(deviceId) => void chooseInput(deviceId)}
              />
            ) : (
              <>
                <Muted>{input.error ?? 'The browser will ask for permission. WAVFWD only listens while you are capturing or recording.'}</Muted>
                <Btn
                  label={input.error ? 'Try again' : 'Connect an input'}
                  busy={input.status === 'opening'}
                  onPress={() => void openInput(settings.inputId, 'mic')}
                />
              </>
            )}
          </Card>
          <View style={{ gap: 12 }}>
            {/* Until an input is connected, connecting is the one thing to do here; the close button leaves. */}
            {live ? (
              <Btn label="Continue" onPress={() => setStep('timing')} />
            ) : (
              <NavLink tone="quiet" center size={14} onPress={leave}>
                Skip for now
              </NavLink>
            )}
          </View>
        </>
      )}

      {step === 'timing' && (
        <>
          <View style={{ gap: 8, paddingTop: 24 }}>
            <Txt size={34} w="display" lh={1.05}>
              Line up your takes
            </Txt>
            <Muted size={15}>
              Every setup hears itself a little late. WAVFWD plays six clicks and listens for them, then shifts your vocals by exactly that much so they
              land on the beat.
            </Muted>
          </View>
          <Card>
            <Eyebrow accent={measured}>{measured ? 'Measured' : 'Using an estimate'}</Eyebrow>
            <Txt size={44} w="display" lh={1}>
              {timing ? timing.ms : route.ms} ms
            </Txt>
            {tapping ? (
              <ClapCheck input={input} onDone={clapped} onCancel={() => setTapping(false)} />
            ) : (
              <>
                <Muted>
                  {check.error ??
                    (timing
                      ? timing.measured
                        ? timing.by
                          ? `Measured from ${timing.heard} of ${timing.of} ${timing.by}. Your takes will be moved ${timing.ms} ms earlier.`
                          : `Heard all the clicks it needed (${timing.heard} of ${timing.of}). Your takes will be moved ${timing.ms} ms earlier.`
                        : timing.by
                          ? `Only ${timing.heard} of ${timing.of} ${timing.by} lined up, so the estimate for this setup is used. Try again, right on each click.`
                          : `Only ${timing.heard} of ${timing.of} clicks came back, so the estimate for this setup is used. With headphones on, hold one ear cup to the mic and try again, or clap or tap along instead.`
                      : `${route.measured ? `Measured for ${setupName}.` : `An estimate for ${setupName}.`} For an exact figure, turn the volume up and take your headphones off, or hold one ear cup to the mic. The clicks are short and loud.`)}
                </Muted>
                {failed ? (
                  // The clicks did not come back, which is what earbuds do: the way that works with them leads.
                  <>
                    <Btn label="Clap or tap along" disabled={check.busy} onPress={() => setTapping(true)} />
                    <Btn kind="outline" label="Run it again" busy={check.busy} onPress={runCheck} style={{ flex: 0 }} />
                  </>
                ) : (
                  <>
                    <Btn
                      kind={timing ? 'outline' : 'primary'}
                      label={timing ? 'Run it again' : 'Play the clicks'}
                      busy={check.busy}
                      onPress={runCheck}
                      style={timing ? { flex: 0 } : undefined}
                    />
                    <NavLink center size={14} onPress={() => !check.busy && setTapping(true)}>
                      Wearing earbuds? Clap or tap along instead
                    </NavLink>
                  </>
                )}
              </>
            )}
          </Card>
          <View style={{ gap: 12 }}>
            {/* Done is the lime button only once there is a measured figure to be done with. */}
            <Btn
              kind={timing?.measured ? 'primary' : 'outline'}
              label={timing?.measured ? 'Done' : 'Use the estimate'}
              onPress={leave}
              disabled={check.busy || tapping}
            />
          </View>
        </>
      )}
    </>
  );

  return (
    <Screen gap={20} padBottom={32}>
      {steps}
    </Screen>
  );
}

// The first time it is the whole screen. Opened again from the mic screen for the two setup steps, it is a sheet over that screen.
export default asSheet(Onboarding, { when: (params) => !!params.setup, fallback: '/vocals' });

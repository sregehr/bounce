import { whyNotSaved } from '@/data/saveError';
import { useEffect, useRef, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Mic } from 'lucide-react-native';
import { Action } from '@/ui/Actions';
import { Redirect, router, useLocalSearchParams } from 'expo-router';

import { saveFiles } from '@/data/files';
import { gearName } from '@/data/labels';
import { nextBeatName } from '@/data/store';
import { addBeat, addVoice, TooShort } from '@/data/studio';
import { toDb } from '@/dsp/core';
import { encodeWav } from '@/dsp/wav';
import { armCapture, cancelCapture, closeInput, startCaptureNow, stopCapture, takeSalvaged, useEngine } from '@/engine/engine';
import type { Captured } from '@/engine/types';
import { Bars, Btn, Card, Eyebrow, Pulse, Foot, Meter, Muted, NavLink, Screen, StopButton, Txt, s, type Bar } from '@/ui/kit';
import { success, thump } from '@/ui/haptics';
import { useArmed, useOnScreen, useRecordingGuard } from '@/ui/hooks';
import { BackButton } from '@/ui/nav';
import { C, clock, db, meterPct, rateLabel, timecode } from '@/ui/theme';
import { useWide } from '@/ui/wide';

const BAR_COUNT = 68;
// The wide layout spreads twice as many across the screen.
const BAR_COUNT_WIDE = 136;
// A capture is held in memory until it is stopped, so it ends itself before that gets too large.
const MAX_SECONDS = 12 * 60;

export default function Record() {
  const { voice, now } = useLocalSearchParams<{voice?: string; now?: string}>();
  const back = voice ? '/capture?voice=1' : '/capture';
  const input = useEngine((e) => e.input);
  const cap = useEngine((e) => e.capture);
  const addVocals = useRef(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // A capture that could not be written to storage. It stays here until it is saved, exported or dropped.
  const [failed, setFailed] = useState<Captured | null>(null);
  const [armed, armDiscard, disarm] = useArmed(5000);
  const recording = cap.status === 'recording';
  useRecordingGuard(recording || saving || !!failed);
  // The capture starting by itself at the first sound, and stopping, can each be felt. Arriving on the screen is neither.
  const wasRecording = useRef(false);
  useEffect(() => {
    if (recording !== wasRecording.current) thump();
    wasRecording.current = recording;
  }, [recording]);
  const wide = useWide();
  const { height } = useWindowDimensions();
  const short = !wide && height < 770;

  useOnScreen(() => {
    armCapture();
    if (voice || now) startCaptureNow();
    // Leaving without pressing stop abandons the take.
    return cancelCapture;
  });

  const save = async (captured: Captured, cutShort = false) => {
    disarm();
    setSaving(true);
    setNotice(null);
    try {
      if (voice) await addVoice(captured, captured.label, nextBeatName().replace('Untitled beat', 'Voice memo'), captured.clipped);
      else await addBeat({ channels: captured.channels, sampleRate: captured.sampleRate }, { source: 'capture', label: captured.label, name: nextBeatName(), clipped: captured.clipped });
      success();
      // Only hand off after the beat is stored. Release the sampler so the
      // vocal screen can open the preferred mic, even after a save retry.
      if (addVocals.current && !voice) {
        closeInput();
        router.replace('/vocals');
      } else router.replace('/song');
    } catch (e) {
      setSaving(false);
      if (e instanceof TooShort) {
        addVocals.current = false;
        setNotice(e.message);
        if (cutShort) router.replace(back);
        else armCapture();
        return;
      }
      // Keep the only copy rather than arming for a new one over it.
      setFailed(captured);
      setNotice(`That capture could not be saved. ${whyNotSaved(e)} It is still here.`);
    }
  };

  const retry = () => failed && !saving && void save(failed);
  const saveAsFile = async () => {
    if (!failed || saving) return;
    disarm();
    const name = await saveFiles([{ name: `${nextBeatName()}.wav`, data: encodeWav(failed.channels, failed.sampleRate, 24), type: 'audio/wav' }]).catch(() => '');
    setNotice(name ? `Saved to your downloads as ${name}. Add it from Library with “Import file” once there is space.` : 'This device could not save the file either. Free some space, then try again.');
  };
  const discard = () => {
    if (!armed) return armDiscard();
    disarm();
    setFailed(null);
    setNotice(null);
    addVocals.current = false;
    if (input.status === 'ready') armCapture();
    else router.replace(back);
  };

  // If the cable comes out mid-capture, keep what was recorded up to that point.
  useEffect(() => {
    if (input.status === 'ready' || saving || failed) return;
    const captured = takeSalvaged();
    // The engine transfers ownership of the stopped buffer once, on this event.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (captured) void save(captured, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input.status]);

  // A long capture ends itself and is saved, the same as pressing stop.
  const full = recording && !saving && cap.elapsed >= MAX_SECONDS;
  useEffect(() => {
    const captured = full ? stopCapture() : null;
    // The engine transfers ownership of the stopped buffer once, on this event.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (captured) void save(captured);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);

  if (input.status !== 'ready' && !saving && !failed) return <Redirect href={back} />;

  const count = wide ? BAR_COUNT_WIDE : BAR_COUNT;
  const recent = cap.wave.slice(-count);
  const bars: Bar[] = Array.from({ length: count }, (_, i) => (i < recent.length ? { h: Math.round(8 + Math.sqrt(recent[i]) * (wide ? 134 : short ? 60 : 104)), c: C.accent } : { h: 4, c: C.dim }));

  const finish = async (vocals = false) => {
    if (saving) return;
    addVocals.current = vocals;
    const captured = stopCapture();
    if (!captured) {
      router.replace(back);
      return;
    }
    await save(captured);
  };

  const status = (
    <View style={s.topbar}>
      <View style={[s.row, { gap: 10 }]}>
        {/* Back is there while it is only armed. Once sound is being captured the way out is the stop button, which keeps it. */}
        {!recording && !saving && !failed && <BackButton to={back} style={{ marginRight: -6 }} />}
        <Pulse size={10} color={recording || failed ? C.rec : C.accent} on={recording && !saving} />
        <Eyebrow size={13} color={recording || failed ? C.recText : C.accent}>
          {saving ? 'Saving' : failed ? 'Not saved' : recording ? 'Recording' : 'Armed'}
        </Eyebrow>
      </View>
      <Txt size={13} color={C.muted} numberOfLines={1} style={{ flexShrink: 1 }}>
        {input.label} · {rateLabel(input.sampleRate)}
      </Txt>
    </View>
  );

  const time = (
    <View style={{ alignItems: 'center', gap: 6, paddingTop: wide || short ? 0 : 12 }}>
      <Txt size={failed ? (wide ? 84 : 46) : wide ? 136 : 60} w="clock" ls={-0.03} lh={1} style={{ fontVariant: ['tabular-nums'] }}>
        {timecode(failed ? failed.channels[0].length / failed.sampleRate : cap.elapsed)}
      </Txt>
      <Muted size={wide ? 16 : 14}>{saving ? (voice ? 'Saving vocal' : 'Trimming silence and finding the tempo') : failed ? `${clock(failed.channels[0].length / failed.sampleRate)} captured, not saved yet` : recording ? `${clock(MAX_SECONDS - cap.elapsed)} remaining` : `Press play on ${gearName(input.label)} to start`}</Muted>
      {notice && !recording && (
        <View accessibilityRole="alert">
          <Txt size={14} color={C.recText} center>
            {notice}
          </Txt>
        </View>
      )}
    </View>
  );

  // Keep the only copy here. A stop gesture must never double as an immediate discard.
  if (failed) return (
    <Screen gap={24}>
      {status}
      <View style={{ maxWidth: 520, width: '100%', alignSelf: 'center', gap: 22 }}>
        {time}
        {!saving && (
          <>
            <Card>
              <Btn label="Try again" onPress={retry} />
              <Btn kind="outline" label="Save as a file" onPress={() => void saveAsFile()} />
              <Muted size={13}>Keep this screen open until the beat is saved. You can import a downloaded WAV later.</Muted>
            </Card>
            <NavLink center tone="danger" onPress={discard}>
              {armed ? 'Tap again to discard' : 'Discard capture'}
            </NavLink>
          </>
        )}
      </View>
    </Screen>
  );

  const level = (
    <Card style={[{ paddingVertical: 18, paddingHorizontal: 20, gap: 12 }, wide && { flex: 1 }]}>
      <View style={[s.row, s.between, { flexWrap:'wrap',gap:6 }]}>
        <Eyebrow>Input level</Eyebrow>
        <Txt size={13} w="medium" color={cap.clipped ? C.recText : C.text}>
          {!recording ? 'Waiting for sound' : `Peak ${db(toDb(cap.peak), 1)} · ${cap.clipped ? 'clipping' : 'no clipping'}`}
        </Txt>
      </View>
      <Meter label="L" pct={meterPct(input.levelL)} height={8} />
      <Meter label="R" pct={meterPct(input.levelR)} height={8} />
    </Card>
  );

  const stop = <StopButton size={wide ? 112 : short ? 78 : 96} live={recording} label={recording ? 'Stop recording' : 'Cancel'} onPress={() => void finish()} disabled={saving} />;
  const next = !voice && recording && !saving && (
    <Action icon={Mic} label="Stop & add vocals" variant="primary" onPress={() => void finish(true)} style={{width:'100%',maxWidth:340}} />
  );
  const hint = voice ? 'Stop to keep this vocal as your first take.' : recording
      ? `Stop to review, or go straight to vocals. Silence is trimmed. Auto-stop after ${MAX_SECONDS / 60} minutes.`
      : 'Nothing is recorded until there is sound.';
  const startNow = !recording && !saving && !failed && (
    <NavLink center={!wide} size={14} onPress={startCaptureNow}>
      Start recording now instead
    </NavLink>
  );

  // Wide: the clock and the waveform take the middle of the screen, and the level, the stop button and its hint share the bottom row.
  if (wide)
    return (
      <Screen gap={28} style={{ justifyContent: 'space-between' }}>
        {status}
        {time}
        <View accessible={false} style={{ height: 150, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', overflow: 'hidden' }}>
          {bars.map((b, i) => (
            <View key={i} style={{ width: 4, height: b.h, borderRadius: 2, backgroundColor: b.c }} />
          ))}
        </View>
        <View style={[s.row, { gap: 48 }]}>
          {level}
          {stop}
          <View style={{ flex: 1, gap: 12 }}>
            {next}
            <Muted size={15} lh={1.5}>
              {hint}
            </Muted>
            {startNow}
          </View>
        </View>
      </Screen>
    );

  return (
    <Screen gap={short ? 14 : 22} padBottom={24}>
      {status}

      {time}

      <Bars bars={bars} height={short ? 72 : 120} />

      {level}

      <Foot center gap={16}>
        {stop}
        {next}
        <Muted center style={{ maxWidth: 280 }}>
          {hint}
        </Muted>
        {startNow}
      </Foot>
    </Screen>
  );
}

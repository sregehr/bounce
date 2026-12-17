import { whyNotSaved } from '@/data/saveError';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Mic } from 'lucide-react-native';
import { Action } from '@/ui/Actions';
import { Redirect, router, useLocalSearchParams } from 'expo-router';

import { SAVED_TO, saveFiles } from '@/data/files';
import { gearName } from '@/data/labels';
import { nextBeatName } from '@/data/store';
import { addBeat, addVoice, TooShort } from '@/data/studio';
import { toDb } from '@/dsp/core';
import { encodeWav } from '@/dsp/wav';
import { armCapture, cancelCapture, closeInput, startCaptureNow, stopCapture, takeSalvaged, useEngine } from '@/engine/engine';
import type { Captured } from '@/engine/types';
import { Btn, Card, Eyebrow, Pulse, Meter, Muted, NavLink, Screen, Txt, s } from '@/ui/kit';
import { success, thump } from '@/ui/haptics';
import { useArmed, useOnScreen, useRecordingGuard } from '@/ui/hooks';
import { pairLabel } from '@/ui/parts';
import { BackButton } from '@/ui/nav';
import { C, clock, db, meterPct, rateLabel, timecode } from '@/ui/theme';
import { useBar, useWide } from '@/ui/wide';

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
  const insets = useSafeAreaInsets();
  const bar = useBar();
  const { width, height } = useWindowDimensions();
  const short = height < 670;
  const landscape = height < 510 && width >= 590;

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
    setNotice(name ? `Saved to ${SAVED_TO} as ${name}. Add it from Library with “Import file” once there is space.` : 'This device could not save the file either. Free some space, then try again.');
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
    <View style={{ alignItems: 'center', gap: 6, flexShrink: 1 }}>
      <Txt size={failed ? (wide ? 84 : 46) : landscape ? 54 : wide ? 128 : width >= 600 ? 96 : 60} w="clock" ls={-0.03} lh={1} style={{ fontVariant: ['tabular-nums'] }}>
        {timecode(failed ? failed.channels[0].length / failed.sampleRate : cap.elapsed)}
      </Txt>
      <Muted center size={wide ? 16 : 14}>{saving ? (voice ? 'Saving vocal' : 'Trimming silence and finding the tempo') : failed ? `${clock(failed.channels[0].length / failed.sampleRate)} captured, not saved yet` : recording ? `${clock(MAX_SECONDS - cap.elapsed)} remaining` : `Press play on ${gearName(input.label)} to start`}</Muted>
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

  const auto = !recording && !input.pairLocked && input.channels > 2;
  const side = input.gearChannel !== 'Stereo' && input.gearChannel;
  const mono = side || input.pair * 2 + 1 >= input.channels;
  const route = auto ? 'Auto input' : pairLabel(input);
  const level = (
    <View style={{ gap: 12, width: '100%', maxWidth: 620, alignSelf: 'center', ...(landscape && { flex: 1 }) }}>
      <View style={[s.row, s.between, { flexWrap: 'wrap', gap: 6 }]}>
        <Eyebrow>{route}{side && input.channels > 1 ? ' · ' + side : ''}</Eyebrow>
        <Txt size={13} w="medium" color={input.muted || cap.clipped ? C.recText : C.text}>
          {input.muted ? 'Input muted' : !recording ? 'Waiting for sound' : `Peak ${db(toDb(cap.peak), 1)}${cap.clipped ? ' · clipping' : ''}`}
        </Txt>
      </View>
      <Meter label={mono ? undefined : 'L'} pct={meterPct(input.levelL)} height={8} />
      {!mono && <Meter label="R" pct={meterPct(input.levelR)} height={8} />}
      {input.muted && <Txt size={14} color={C.recText} center>Unmute your input or end the call to restore sound.</Txt>}
      {!input.muted && cap.clipped && <Txt size={14} color={C.recText} center>Lower the gain on your input to prevent distortion.</Txt>}
    </View>
  );

  const count = Math.max(1, Math.min(144, Math.floor((width - insets.left - insets.right - (wide ? 80 : 48)) / (wide ? 7 : 5))));
  const recent = cap.wave.slice(-count);
  const waveHeight = landscape ? 54 : short ? 76 : wide ? 178 : 140;
  const wave = (
    <View aria-hidden style={[s.row, s.between, { height: waveHeight, gap: 0, overflow: 'hidden' }]}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{
          width: wide ? 4 : 3,
          height: i < recent.length ? 6 + Math.sqrt(Math.min(1, recent[i])) * (waveHeight - 6) : 4,
          borderRadius: 2,
          backgroundColor: i < recent.length ? C.accent : C.dim,
        }} />
      ))}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Screen gap={short ? 14 : 24} style={{
        width: '100%', maxWidth: 1120, alignSelf: 'center', justifyContent: 'space-between',
        paddingTop: insets.top + (short ? 8 : 24), paddingBottom: short ? 14 : 36,
      }}>
        {status}
        {landscape ? (
          <>
            {wave}
            <View style={[s.row, { gap: 28 }]}>
              {time}
              {level}
            </View>
          </>
        ) : (
          <>
            {time}
            {wave}
            {level}
          </>
        )}
      </Screen>
      {!saving && (
        <View style={{
          borderTopWidth: 1, borderColor: C.line, paddingTop: 14, paddingBottom: Math.max(insets.bottom, 14) + bar.room,
          paddingLeft: insets.left + 14, paddingRight: insets.right + 14,
        }}>
          <View style={[s.row, { gap: 10, alignSelf: 'center', width: '100%', maxWidth: 620, justifyContent: 'center' }]}>
            {recording ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Stop recording"
                  onPress={() => void finish()}
                  style={({ pressed }) => [s.row, {
                    minHeight: 54, flex: 1, gap: 8, justifyContent: 'center', borderRadius: 8,
                    borderWidth: 1, borderColor: C.borderStrong, backgroundColor: pressed ? C.surface : C.bg,
                  }]}
                >
                  <View style={{ width: 14, height: 14, borderRadius: 3, backgroundColor: C.rec }} />
                  <Txt w="semi" size={15}>{voice ? 'Stop & save vocal' : width < 370 ? 'Review' : 'Stop & review'}</Txt>
                </Pressable>
                {!voice && <Action icon={width < 370 ? undefined : Mic} label="Stop & add vocals" variant="primary" onPress={() => void finish(true)} style={{ flex: width < 370 ? 1.65 : 1.35 }} />}
              </>
            ) : (
              <>
                <Action label="Cancel" onPress={() => void finish()} />
                <Action label="Start now" variant="outline" disabled={input.muted} onPress={startCaptureNow} style={{ flex: 1 }} />
              </>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

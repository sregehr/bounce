import type { InputDevice } from './types';

// Meter feedback and recording must agree on when a sound can trigger capture.
export const SIGNAL_THRESHOLD = 0.003;
export const CLIP_THRESHOLD = 0.999;
export type GearChannel = 'Stereo' | 'Left' | 'Right';

// Duplicate the selected mono input to both sides before metering, triggering
// and saving. Keep the other channel out of the recording entirely.
export function gearChannels(l: Float32Array, r: Float32Array, channel?: GearChannel) {
  return { l: channel === 'Right' ? r : l, r: channel === 'Left' ? l : r };
}

export function isMicrophone(label: string) {
  return /microphone|\bmic\b|built-in|airpods|headset|headphones|webcam|facetime/i.test(label);
}

// Keep a system-selected interface even when another device has a familiar name.
// A saved choice takes precedence over this fallback in openInput.
export function gearFallback(currentLabel: string, inputs: InputDevice[]) {
  if (!isMicrophone(currentLabel)) return undefined;
  return inputs.find((input) => !isMicrophone(input.label));
}

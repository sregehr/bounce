export type Section = { start: number; end: number; lead: string };

/** Both buffers are on the song clock. Crossfades stay inside the selection.
 * An early stop preserves the remaining original, including the end of the phrase. */
export function replaceSection(original: Float32Array, input: Float32Array, rate: number, range: Section) {
  const start = Math.round(range.start * rate);
  const end = Math.min(input.length, Math.round(range.end * rate));
  if (start < 0 || end - start < rate * 0.1 || !Number.isFinite(end - start)) return null;
  const out = new Float32Array(Math.max(original.length, end));
  out.set(original);
  const fade = Math.max(1, Math.round(rate * 0.008));
  for (let i = start; i < end; i++) {
    const mix = Math.min(1, (i - start + 1) / fade, (end - i) / fade);
    out[i] = out[i] * (1 - mix) + input[i] * mix;
  }
  return out;
}

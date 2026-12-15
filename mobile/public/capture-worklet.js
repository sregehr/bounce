// Runs on the audio thread. Reports a peak per input channel and forwards the selected
// stereo pair to the main thread in 2048-frame blocks, each stamped with the audio
// clock frame of its first sample so recordings can be lined up with playback exactly.
const BLOCK = 2048

class CaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super()
    this.pair = 0
    // A sampler can intentionally pan fully left. Only infer mono on mic inputs.
    this.detectMono = !options?.processorOptions?.gear
    // Phone microphones are mono but some browsers present them as a stereo input whose
    // right side is digital silence. When that is what arrives, the left side is used for both.
    this.mono = false
    this.deadRight = 0
    this.peaks = new Float32Array(0)
    this.l = new Float32Array(BLOCK)
    this.r = new Float32Array(BLOCK)
    this.fill = 0
    this.blockFrame = 0
    this.trigger = null
    this.port.onmessage = (e) => {
      if (typeof e.data.pair === 'number') this.select(e.data.pair)
      if ('trigger' in e.data) this.trigger = e.data.trigger
    }
  }

  select(pair) {
    if (pair === this.pair) return
    this.pair = pair
    // Never label a partial block from the previous inputs as the new pair.
    this.fill = 0
    this.peaks.fill(0)
  }

  // The first transient can be entirely over before the main thread receives
  // a meter update. Pick its pair here, before copying this render quantum.
  followOnset(input) {
    const { channel, threshold } = this.trigger
    let best = this.pair
    let bestPeak = threshold
    let current = 0
    for (let c = 0; c < input.length; c++) {
      if (channel === 'Left' && c % 2) continue
      if (channel === 'Right' && !(c % 2) && c + 1 < input.length) continue
      const samples = input[c]
      const pair = c >> 1
      let peak = 0
      for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]))
      if (pair === this.pair) current = Math.max(current, peak)
      if (peak > bestPeak) {
        bestPeak = peak
        best = pair
      }
    }
    if (bestPeak <= threshold) return
    if (current <= threshold || bestPeak > current * 4) this.select(best)
    // Later hits, even louder ones, must never reroute a running recording.
    this.trigger = null
  }

  process(inputs) {
    const input = inputs[0]
    if (!input || input.length === 0) return true
    const channels = input.length
    const frames = input[0].length
    if (this.trigger && channels > 2) this.followOnset(input)
    if (this.peaks.length !== channels) this.peaks = new Float32Array(channels)

    for (let c = 0; c < channels; c++) {
      const data = input[c]
      let peak = this.peaks[c]
      for (let i = 0; i < frames; i++) {
        const v = data[i] < 0 ? -data[i] : data[i]
        if (v > peak) peak = v
      }
      this.peaks[c] = peak
    }

    const li = Math.min(this.pair * 2, channels - 1)
    const left = input[li]
    let right = input[Math.min(li + 1, channels - 1)]
    if (this.detectMono && channels === 2) {
      let lp = 0
      let rp = 0
      for (let i = 0; i < frames; i++) {
        const a = left[i] < 0 ? -left[i] : left[i]
        const b = right[i] < 0 ? -right[i] : right[i]
        if (a > lp) lp = a
        if (b > rp) rp = b
      }
      if (rp > 1e-6) {
        this.deadRight = 0
        this.mono = false
      } else if (lp > 1e-4 && ++this.deadRight >= 20) this.mono = true
      if (this.mono) right = left
    } else this.mono = false
    let offset = 0
    while (offset < frames) {
      if (this.fill === 0) this.blockFrame = currentFrame + offset
      const n = Math.min(frames - offset, BLOCK - this.fill)
      this.l.set(left.subarray(offset, offset + n), this.fill)
      this.r.set(right.subarray(offset, offset + n), this.fill)
      this.fill += n
      offset += n
      if (this.fill === BLOCK) {
        const l = this.l
        const r = this.r
        const peaks = this.peaks
        this.port.postMessage({ peaks, l, r, pair: this.pair, frame: this.blockFrame, mono: this.mono }, [l.buffer, r.buffer, peaks.buffer])
        this.l = new Float32Array(BLOCK)
        this.r = new Float32Array(BLOCK)
        this.peaks = new Float32Array(channels)
        this.fill = 0
      }
    }
    return true
  }
}

registerProcessor('capture', CaptureProcessor)

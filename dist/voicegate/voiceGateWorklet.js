// public/voicegate/voiceGateWorklet.js
// "Closest voice" gate for the live-classroom mic (AudioWorklet, self-hosted).
//
// Runs AFTER the AI noise remover. That remover keeps every voice — including a
// TV or people talking across the room — because they are speech. This gate keeps
// the voice CLOSEST to the mic and turns down voices that are much quieter than it.
//
// How: it tracks this person's own speaking level (a slowly-decaying peak of the
// signal envelope). Anything more than `margin` dB below that level is treated as
// a far voice / background sound and attenuated to a soft floor (not hard silence,
// which sounds broken). The person's own voice opens the gate instantly and it
// stays open briefly after they stop (hold), so word endings are not clipped.
//
// RELATIVE, not a fixed loudness threshold: a fixed threshold either lets a loud TV
// through or cuts a soft-spoken child. Following the speaker's own level avoids both.
//
// Levels (margin below the speaker's level, then the gate closes):
//   off    → pass-through
//   light  → 18 dB  ("Gentle" in the UI: only clearly distant sound is cut) ← default
//   medium → 14 dB
//   strong → 10 dB  (aggressive: only the near voice passes)
// Measured on a short-window RMS level (not sample peaks): speech peaks jump
// ~10 dB around its average, so a peak detector let far voices flicker the gate
// open and the hold kept it open — the first test only cut a far TV by ~9 dB.
const MARGINS = { light: 18, medium: 14, strong: 10 };
const ABS_FLOOR_DB = -58;       // never gate below this — near-silence is left alone anyway
const CLOSED_GAIN = 0.06;       // ~ -24 dB: background is pushed far down, not chopped to zero
const HOLD_MS = 280;            // stay open this long after the voice drops
const REF_DECAY_DB_PER_S = 0.35; // how fast the remembered speaking level relaxes
const REF_MIN_DB = -50;         // remembered level never drops below this

const dbOf = (x) => (x > 1e-9 ? 20 * Math.log10(x) : -180);

class VoiceGateProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.level = (options && options.processorOptions && options.processorOptions.level) || 'light';
    this.env = 0;                 // signal envelope (linear)
    this.refDb = REF_MIN_DB;      // remembered speaking level (dB)
    this.gain = 1;                // smoothed applied gain
    this.holdSamples = 0;
    this.port.onmessage = (e) => {
      if (e.data && e.data.type === 'level') this.level = e.data.value;
    };
  }

  process(inputs, outputs) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !input.length || !output || !output.length) return true;
    const inp = input[0];
    const n = inp.length;
    const sr = sampleRate;

    if (this.level === 'off' || !MARGINS[this.level]) {
      for (let c = 0; c < output.length; c++) output[c].set(input[c] || inp);
      this.gain = 1;
      return true;
    }

    // Short-window POWER envelope (~20 ms) → RMS level in dB.
    const k = Math.exp(-1 / (0.020 * sr));
    for (let i = 0; i < n; i++) {
      const x = inp[i];
      this.env = k * this.env + (1 - k) * x * x;
    }
    const envDb = 10 * Math.log10(this.env + 1e-12);

    // Remembered speaking level: jumps up to the voice, relaxes slowly.
    const decay = REF_DECAY_DB_PER_S * (n / sr);
    this.refDb = Math.max(REF_MIN_DB, this.refDb - decay);
    if (envDb > this.refDb) this.refDb = envDb;

    const threshold = Math.max(ABS_FLOOR_DB, this.refDb - MARGINS[this.level]);
    if (envDb >= threshold) this.holdSamples = Math.round((HOLD_MS / 1000) * sr);
    else this.holdSamples = Math.max(0, this.holdSamples - n);
    const target = this.holdSamples > 0 ? 1 : CLOSED_GAIN;

    // Smooth the gain: open fast (~3 ms), close gently (~120 ms) — no clicks.
    const up = Math.exp(-1 / (0.003 * sr));
    const down = Math.exp(-1 / (0.120 * sr));
    for (let c = 0; c < output.length; c++) {
      const src = input[c] || inp;
      const dst = output[c];
      let g = this.gain;
      for (let i = 0; i < n; i++) {
        g = target > g ? up * g + (1 - up) * target : down * g + (1 - down) * target;
        dst[i] = src[i] * g;
      }
      if (c === output.length - 1) this.gain = g;
    }
    return true;
  }
}

registerProcessor('cn-voice-gate', VoiceGateProcessor);

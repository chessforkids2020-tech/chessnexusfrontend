// lib/noiseSuppression.js
// FREE, open-source AI noise suppression for the live classroom mic — the "sounds
// clean like Zoom" layer, without Zoom or Krisp's licensing/cost. Uses RNNoise (the
// same denoiser Discord/OBS/Jitsi use) via @sapphi-red/web-noise-suppressor, wired as
// a LiveKit audio TrackProcessor so EVERYONE hears the coach/student with the fan hum,
// keyboard, and background chatter removed.
//
// Self-hosted assets (no CDN): /public/rnnoise/{rnnoise.wasm, rnnoise_simd.wasm,
// rnnoiseWorklet.js}. RNNoise assumes a 48 kHz mono voice stream — which matches the
// mic capture defaults in useLiveKitRoom.js.
//
// LiveKit's LocalAudioTrack.setProcessor(...) calls processor.init({ track,
// audioContext, ... }) and then publishes processor.processedTrack. We build a Web
// Audio graph: source(track) → RnnoiseWorkletNode → destination, and hand back the
// destination's cleaned MediaStreamTrack.

// ── "Closest voice" gate (public/voicegate/voiceGateWorklet.js) ──────────────
// Runs after RNNoise. RNNoise keeps every VOICE (a TV, people across the room);
// the gate keeps the voice closest to the mic and turns down voices much quieter
// than it.
//
// AUTOMATIC (owner, 2026-11-27): no user setting. Fixed at 'medium' — cuts sound
// ≥14 dB quieter than the speaker; a soft-spoken child (a few dB below their own
// loud moments) is never cut. Tested: far TV/voices −24 dB, near voice untouched.
// Levels the worklet understands: 'off' | 'light' | 'medium' | 'strong'.
export const VOICE_GATE_LEVELS = ['off', 'light', 'medium', 'strong'];
const AUTO_GATE_LEVEL = 'medium';
let gateLevel = AUTO_GATE_LEVEL;
let activeGateNode = null;   // the gate node of the mic currently being processed
export function getVoiceGateLevel() { return gateLevel; }
// Kept for support/debugging from the console only — there is no UI for it.
export function setVoiceGateLevel(level) {
  if (!VOICE_GATE_LEVELS.includes(level)) return;
  gateLevel = level;
  try { activeGateNode?.port.postMessage({ type: 'level', value: level }); } catch { /* */ }
}

// ── DeepFilterNet3 (stronger AI remover) ─────────────────────────────────────
// Built from the OFFICIAL DeepFilterNet source in Docker (see public/deepfilter/
// BUILD.md) and self-hosted under /public/deepfilter: df.js (wasm-bindgen glue),
// df_bg.wasm (engine), DeepFilterNet3_onnx.dfmodel (model — the official .tar.gz,
// renamed so servers don't send it as gzip and let the browser unzip it), dfProcessor.js (our
// worklet). Much better than RNNoise on dog barks, a crying baby, vehicles and
// kitchen bangs. It is heavier, so it runs on LAPTOPS/DESKTOPS only; phones and
// tablets keep RNNoise. Any failure → RNNoise. Fully automatic, no user switch.
const DF_ATTEN_LIM_DB = 70;     // how far noise may be pushed down (dB)
const DF_READY_TIMEOUT_MS = 4000;
// Worklets have no TextDecoder/TextEncoder; the wasm-bindgen glue may build one at
// load time. Minimal UTF-8 shims (only used for error strings, not audio).
// Worklets also have NO \`crypto\`. The engine asks for random bytes once at
// start-up (getrandom → crypto.getRandomValues, used for internal hashing — not for
// security); without it the engine panics ("unreachable") and we'd fall back to
// RNNoise every time. Supply getRandomValues from Math.random.
const WORKLET_TEXT_SHIM = `
if (typeof globalThis.crypto === 'undefined' || typeof globalThis.crypto.getRandomValues !== 'function') { globalThis.crypto = { getRandomValues(a) { for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); return a; } }; }
if (typeof TextDecoder === 'undefined') { globalThis.TextDecoder = class { constructor(){} decode(b){ if(!b) return ''; const u=b instanceof Uint8Array?b:new Uint8Array(b.buffer||b); let s=''; for (let i=0;i<u.length;i++) s+=String.fromCharCode(u[i]); try { return decodeURIComponent(escape(s)); } catch { return s; } } }; }
if (typeof TextEncoder === 'undefined') { globalThis.TextEncoder = class { encode(str=''){ const s=unescape(encodeURIComponent(str)); const u=new Uint8Array(s.length); for (let i=0;i<s.length;i++) u[i]=s.charCodeAt(i); return u; } encodeInto(str,dest){ const u=this.encode(str); dest.set(u.subarray(0,dest.length)); return { read: str.length, written: Math.min(u.length,dest.length) }; } }; }
`;

function deepFilterCapable() {
  try {
    if (typeof WebAssembly !== 'object' || typeof AudioWorkletNode === 'undefined') return false;
    const ua = navigator.userAgent || '';
    // iPadOS reports as Mac — touch points give it away.
    const touchMac = /Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1;
    if (/Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(ua) || touchMac) return false;
    if ((navigator.hardwareConcurrency || 2) < 4) return false;
    // The engine is built with WebAssembly SIMD (see public/deepfilter/BUILD.md).
    // Tiny SIMD module (from wasm-feature-detect): validates only where SIMD exists.
    return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3,
      2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
  } catch { return false; }
}

let dfAssetsPromise = null;     // fetched + compiled once per page, reused per mic
function loadDeepFilterAssets(base) {
  if (!dfAssetsPromise) {
    dfAssetsPromise = (async () => {
      const ok = (r) => { if (!r.ok) throw new Error(`deepfilter asset ${r.url} → ${r.status}`); return r; };
      const [glue, proc, wasmModule, modelBytes] = await Promise.all([
        fetch(`${base}deepfilter/df.js`).then(ok).then(r => r.text()),
        fetch(`${base}deepfilter/dfProcessor.js`).then(ok).then(r => r.text()),
        fetch(`${base}deepfilter/df_bg.wasm`).then(ok).then(r => r.arrayBuffer()).then(b => WebAssembly.compile(b)),
        fetch(`${base}deepfilter/DeepFilterNet3_onnx.dfmodel`).then(ok).then(r => r.arrayBuffer()),
      ]);
      const src = `${WORKLET_TEXT_SHIM}\n${glue}\n${proc}`;
      return { src, wasmModule, modelBytes };
    })().catch((e) => { dfAssetsPromise = null; throw e; });
  }
  return dfAssetsPromise;
}

// Build a DeepFilterNet worklet node in `ctx`, resolved only once the engine
// reports ready (model loaded). Rejects on error/timeout so the caller falls back.
async function createDeepFilterNode(ctx, base) {
  const { src, wasmModule, modelBytes } = await loadDeepFilterAssets(base);
  const url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
  try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
  const dfNode = new AudioWorkletNode(ctx, 'cn-deepfilter', {
    numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
    processorOptions: { wasmModule, modelBytes, attenLim: DF_ATTEN_LIM_DB },
  });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('deepfilter: not ready in time')), DF_READY_TIMEOUT_MS);
    dfNode.port.onmessage = (e) => {
      if (e.data?.type === 'ready') { clearTimeout(t); resolve(); }
      else if (e.data?.type === 'error') { clearTimeout(t); reject(new Error(e.data.message)); }
    };
  });
  return dfNode;
}

// A LiveKit-compatible AUDIO processor. Same public contract as a video processor:
// { name, init, restart, destroy, processedTrack }.
export function createNoiseSuppressionProcessor() {
  let gateNode = null;       // "closest voice" gate (optional — skipped if it can't load)
  let hpNode = null;        // high-pass, kills tablet handling rumble
  let ownCtx = null;         // an AudioContext we created (only if LiveKit didn't give one)
  let node = null;           // RnnoiseWorkletNode
  let srcNode = null;        // MediaStreamAudioSourceNode
  let dstNode = null;        // MediaStreamAudioDestinationNode

  return {
    name: 'cn-rnnoise',
    processedTrack: undefined,

    async init(opts) {
      const track = opts.track || opts.inputTrack;
      // RNNoise needs a 48 kHz context. Prefer LiveKit's audioContext if it's 48k;
      // otherwise make our own at 48k so the frame math is correct.
      let ctx = opts.audioContext;
      if (!ctx || ctx.sampleRate !== 48000) {
        ctx = new AudioContext({ sampleRate: 48000 });
        ownCtx = ctx;
      }
      if (ctx.state === 'suspended') { try { await ctx.resume(); } catch { /* */ } }

      const base = import.meta.env.BASE_URL || '/';

      // Stronger remover first (laptops/desktops), RNNoise otherwise or on any failure.
      node = null;
      if (deepFilterCapable()) {
        try { node = await createDeepFilterNode(ctx, base); this.engine = 'deepfilternet3'; }
        catch (e) { node = null; console.warn('[noise] DeepFilterNet unavailable, using RNNoise:', e?.message || e); }
      }
      if (!node) {
        const { loadRnnoise, RnnoiseWorkletNode } = await import('@sapphi-red/web-noise-suppressor');
        // Register the worklet module (self-hosted) + load the wasm (self-hosted).
        await ctx.audioWorklet.addModule(`${base}rnnoise/rnnoiseWorklet.js`);
        const wasmBinary = await loadRnnoise({
          url: `${base}rnnoise/rnnoise.wasm`,
          simdUrl: `${base}rnnoise/rnnoise_simd.wasm`,
        });
        node = new RnnoiseWorkletNode(ctx, { maxChannels: 1, wasmBinary });
        this.engine = 'rnnoise';
      }

      // Build the graph: mic → HIGH-PASS → rnnoise → a destination we publish.
      //
      // WHY THE HIGH-PASS: RNNoise (and the browser's own suppressor) is trained
      // on STEADY noise — fans, hum, traffic. It learns a profile and subtracts
      // it. Handling noise is the opposite: a sudden low-frequency thump when a
      // hand grips or sets down a tablet. Being transient and loud, it reads as a
      // real sound and passes straight through — which is the "every time a
      // student touches their iPad" complaint from live classes. On a tablet the
      // mic is a hole in the chassis, so touching the case couples vibration
      // almost directly into it.
      //
      // Speech has essentially no energy below ~100 Hz (adult male fundamentals
      // start ~85 Hz; a child's voice is far higher, ~250-400 Hz), while handling
      // rumble is concentrated there. Rolling off below 120 Hz removes the thump
      // and takes nothing audible from a child's voice.
      srcNode = ctx.createMediaStreamSource(new MediaStream([track]));
      hpNode = ctx.createBiquadFilter();
      hpNode.type = 'highpass';
      hpNode.frequency.value = 120;
      // Butterworth-ish Q: a flat passband, so the filter is inaudible on voice
      // rather than adding a resonant peak right where speech begins.
      hpNode.Q.value = 0.707;
      dstNode = ctx.createMediaStreamDestination();
      srcNode.connect(hpNode);
      hpNode.connect(node);
      // mic → high-pass → RNNoise → closest-voice gate → destination. The gate is
      // best-effort: if its worklet can't load, RNNoise still runs on its own.
      try {
        await ctx.audioWorklet.addModule(`${base}voicegate/voiceGateWorklet.js`);
        gateNode = new AudioWorkletNode(ctx, 'cn-voice-gate', {
          numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
          processorOptions: { level: gateLevel },
        });
        node.connect(gateNode);
        gateNode.connect(dstNode);
        activeGateNode = gateNode;
      } catch {
        gateNode = null;
        node.connect(dstNode);
      }

      this.processedTrack = dstNode.stream.getAudioTracks()[0];
    },

    async restart(opts) { await this.destroy(); await this.init(opts); },

    async destroy() {
      try { srcNode?.disconnect(); } catch { /* */ }
      try { hpNode?.disconnect(); } catch { /* */ }
      try { node?.disconnect(); node?.destroy?.(); } catch { /* */ }
      try { gateNode?.disconnect(); } catch { /* */ }
      if (activeGateNode === gateNode) activeGateNode = null;
      gateNode = null;
      try { dstNode?.disconnect(); } catch { /* */ }
      // Only close a context WE created — never LiveKit's shared one.
      try { if (ownCtx) await ownCtx.close(); } catch { /* */ }
      ownCtx = node = srcNode = dstNode = hpNode = null;
      this.processedTrack = undefined;
    },
  };
}

// public/deepfilter/dfProcessor.js
// DeepFilterNet3 AI noise removal for the live-classroom mic (AudioWorklet).
//
// NOT loaded on its own: lib/noiseSuppression.js fetches the wasm-bindgen glue
// (deepfilter/df.js, built from the official DeepFilterNet source in Docker) and
// THIS file, joins them into one script and registers it. So `wasm_bindgen` (the
// glue's global) is defined above this code when it runs.
//
// The compiled engine (WebAssembly.Module) and the model bytes are fetched on the
// main thread and handed in via processorOptions — an AudioWorklet cannot fetch.
// All audio stays on the device.
//
// DeepFilterNet works on fixed frames (480 samples = 10 ms at 48 kHz); the audio
// graph delivers 128-sample blocks. So input is queued into frames and output is
// played back from a queue, primed with one frame of silence: +10 ms latency.

class DeepFilterProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = (options && options.processorOptions) || {};
    this.ok = false;
    try {
      // This glue (wasm-bindgen of the pinned DeepFilterNet build) takes the module
      // itself; newer wasm-bindgen versions take { module }.
      wasm_bindgen.initSync(o.wasmModule);
      this.st = wasm_bindgen.df_create(new Uint8Array(o.modelBytes), o.attenLim || 70);
      this.frame = wasm_bindgen.df_get_frame_length(this.st);
      this.inBuf = new Float32Array(this.frame);
      this.inLen = 0;
      // Output ring: primed with one frame of silence (the fixed latency).
      this.outQ = new Float32Array(this.frame * 8);
      this.outRead = 0;
      this.outWrite = this.frame;
      this.ok = true;
      this.port.postMessage({ type: 'ready', frame: this.frame });
    } catch (e) {
      this.port.postMessage({ type: 'error', message: String((e && e.message) || e) });
    }
  }

  _pushOut(frame) {
    const cap = this.outQ.length;
    for (let i = 0; i < frame.length; i++) {
      this.outQ[this.outWrite % cap] = frame[i];
      this.outWrite++;
    }
  }

  process(inputs, outputs) {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || !output.length) return true;
    const out = output[0];
    const inp = input && input[0];

    if (!this.ok || !inp) {
      // Not ready / no input: pass through (or silence) so the mic never dies.
      if (inp) out.set(inp); else out.fill(0);
      for (let c = 1; c < output.length; c++) output[c].set(out);
      return true;
    }

    // Queue input into DeepFilterNet frames; process each full frame.
    for (let i = 0; i < inp.length; i++) {
      this.inBuf[this.inLen++] = inp[i];
      if (this.inLen === this.frame) {
        let cleaned;
        try { cleaned = wasm_bindgen.df_process_frame(this.st, this.inBuf); }
        catch { cleaned = this.inBuf.slice(); }
        this._pushOut(cleaned);
        this.inLen = 0;
      }
    }

    // Play out from the queue.
    const cap = this.outQ.length;
    for (let i = 0; i < out.length; i++) {
      if (this.outRead < this.outWrite) { out[i] = this.outQ[this.outRead % cap]; this.outRead++; }
      else out[i] = 0;
    }
    for (let c = 1; c < output.length; c++) output[c].set(out);
    return true;
  }
}

registerProcessor('cn-deepfilter', DeepFilterProcessor);

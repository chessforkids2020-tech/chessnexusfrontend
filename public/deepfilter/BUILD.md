# DeepFilterNet3 browser engine — how these files were made

Used by `src/lib/noiseSuppression.js` (laptops/desktops) for automatic AI noise
removal in the live classroom. Audio never leaves the device.

| File | What | SHA-256 |
|---|---|---|
| `df_bg.wasm` | DeepFilterNet engine, compiled to WebAssembly **with SIMD** | `abe58fb0a45a1314abfda1b311df42721a531959637203453e6b541dec46dcc1` |
| `df.js` | wasm-bindgen glue (generated with the engine) | `14d306590b6b861f5c296f64eac89659a4cd667c0167eb4efc5952ed9a56140a` |
| `DeepFilterNet3_onnx.dfmodel` | Official DFN3 model — the repo's `DeepFilterNet3_onnx.tar.gz`, byte-identical, RENAMED: servers (Vite, Vercel) send `.gz` files with `Content-Encoding: gzip`, the browser unzips them, and the engine (which expects the .tar.gz bytes) fails with "unreachable" | `c94d91f70911001c946e0fabb4aa9adc37045f45a03b56008cb0c8244cb63616` |
| `dfProcessor.js` | Our AudioWorklet that runs the engine | (ours) |

Source: https://github.com/Rikorose/DeepFilterNet at commit
`7b14b895fe7fc42cab72b4a4c1e49c982bd6404b`, crate `libDF`, feature `wasm`.
Licence: MIT / Apache-2.0 (see LICENSE-MIT, LICENSE-APACHE).

Rebuild (needs only Docker) — built 2026-11-27:

```
docker build -t cn-dfn-wasm -f Dockerfile.build .
cid=$(docker create cn-dfn-wasm); docker cp "$cid:/out/." ./out/; docker rm "$cid"
# copy out/pkg/df.js, out/pkg/df_bg.wasm here, and out/DeepFilterNet3_onnx.tar.gz
# here RENAMED to DeepFilterNet3_onnx.dfmodel
```

Built with `RUSTFLAGS="-C target-feature=+simd128"` (~15-20% faster than the plain build;
noiseSuppression.js only uses it where the browser supports WebAssembly SIMD, else RNNoise).
`CARGO_NET_GIT_FETCH_WITH_CLI=true` avoids a flaky SSL error fetching a git dependency.

`--no-opt` is used because wasm-pack's wasm-opt download failed in the container;
the engine is ~13 MB unoptimised (compresses well over gzip/brotli).

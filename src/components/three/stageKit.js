// components/three/stageKit.js
//
// The engine behind the 3D feature showcases (Coach Hub, Study): a glowing
// pedestal, theme-coloured materials, chess pieces and boards, canvas-drawn
// panels, and a loop that shows one model at a time — it spins in, plays its
// own little scene, and hands over to the next.
//
//   mountStage(THREE, host, { build, onActive, canvasClass }) -> { jump, dispose }
//   mountMultiStage(THREE, host, { build, views }) -> { replay, dispose }   (one model per card)
//
// `build(kit)` adds the models: kit.model(g => { ...add meshes to g...;
// return (t, kIn) => { animate } }). Everything a model needs comes in `kit`.
//
// - Colours come from the theme (--accent-rgb, --warning-rgb, --success-rgb,
//   --danger-rgb), re-read each time a model appears.
// - Paused off screen and in background tabs.
// - prefers-reduced-motion: no spinning or movement; models just swap.
// - Throws if WebGL can't start, so the caller can show a fallback.
// - The canvas is sized by CSS; the renderer never writes a style attribute.

export const clamp01 = x => Math.min(1, Math.max(0, x));
export const smoother = x => x * x * x * (x * (x * 6 - 15) + 10);
export const easeOutBack = x => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2; };
export const easeInCubic = x => x * x * x;
export const lerp = (a, b, k) => a + (b - a) * k;


// Materials, theme colours, pieces, boards and canvas panels — shared by
// every scene drawn with them. `host` is the element whose CSS variables
// give the theme colours.
export function createKit(THREE, host) {
  // ── Theme colours ───────────────────────────────────────────────────
  const css = name => {
    const v = getComputedStyle(host).getPropertyValue(name).trim().split(/[\s,]+/).map(Number);
    return v.length >= 3 && v.every(n => !Number.isNaN(n))
      ? new THREE.Color().setRGB(v[0] / 255, v[1] / 255, v[2] / 255, THREE.SRGBColorSpace)
      : null;
  };
  const pal = {
    accent: new THREE.Color('#d4a72c'), warning: new THREE.Color('#f5b83d'),
    success: new THREE.Color('#34d399'), danger: new THREE.Color('#f43f5e'),
  };
  const readTheme = () => {
    pal.accent = css('--accent-rgb') || pal.accent;
    pal.warning = css('--warning-rgb') || pal.warning;
    pal.success = css('--success-rgb') || pal.success;
    pal.danger = css('--danger-rgb') || pal.danger;
  };
  const WHITE = new THREE.Color(1, 1, 1), BLACK = new THREE.Color(0, 0, 0);
  const cssColor = (role, mixWhite = 0, mixBlack = 0) =>
    `#${pal[role].clone().lerp(WHITE, mixWhite).lerp(BLACK, mixBlack).getHexString(THREE.SRGBColorSpace)}`;

  const owned = [];                     // to dispose
  const keyLights = [];                 // tinted with the accent colour
  const themed = [];                    // [material, role, mixToWhite, glow]
  const redraws = [];                   // canvas textures drawn in theme colours
  const geo = g => { owned.push(g); return g; };
  const std = (opts = {}) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3, ...opts }); owned.push(m); return m; };
  const tone = (role, mix = 0, glow = 0, opts = {}) => { const m = std(opts); themed.push([m, role, mix, glow]); return m; };
  const basicTone = (role, opts = {}) => { const m = new THREE.MeshBasicMaterial(opts); owned.push(m); themed.push([m, role, 0, 0]); return m; };
  const paint = () => {
    themed.forEach(([m, role, mix, glow]) => {
      m.color.copy(pal[role]).lerp(WHITE, mix);
      if (glow) { m.emissive.copy(pal[role]); m.emissiveIntensity = glow; }
    });
    keyLights.forEach(l => l.color.copy(pal.accent).lerp(WHITE, 0.55));
    redraws.forEach(fn => fn());
  };

  const dark = std({ color: 0x1c1e24, roughness: 0.55, metalness: 0.45 });
  const darker = std({ color: 0x121317, roughness: 0.7, metalness: 0.3 });
  const grey = std({ color: 0x8d939e, roughness: 0.9, metalness: 0 });
  const ivory = std({ color: 0xf1ece0, roughness: 0.35, metalness: 0.05 });
  const ebony = std({ color: 0x24252b, roughness: 0.35, metalness: 0.35 });
  const box = (w, h, d, m) => new THREE.Mesh(geo(new THREE.BoxGeometry(w, h, d)), m);
  const sphere = (r, m) => new THREE.Mesh(geo(new THREE.SphereGeometry(r, 20, 14)), m);

  // A canvas drawn in 2D and used as a texture (screens, calendar, tags).
  const canvasPlane = (pw, ph, w, h, draw, themedDraw = false) => {
    const c = document.createElement('canvas'); c.width = pw; c.height = ph;
    const ctx = c.getContext('2d');
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    owned.push(tex);
    const redraw = () => { ctx.clearRect(0, 0, pw, ph); ctx.save(); draw(ctx, pw, ph); ctx.restore(); tex.needsUpdate = true; };
    redraw();
    if (themedDraw) redraws.push(redraw);
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true }); owned.push(m);
    return new THREE.Mesh(geo(new THREE.PlaneGeometry(w, h)), m);
  };
  const rrect = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
  const FONT = '"Inter","Segoe UI",system-ui,sans-serif';
  const GLYPH_FONT = '"Segoe UI Symbol","Noto Sans Symbols 2","DejaVu Sans",serif';

  // ── Chess pieces & boards ───────────────────────────────────────────
  const PROFILE = {
    p: [[0, 0], [0.36, 0], [0.36, 0.08], [0.27, 0.14], [0.15, 0.45], [0.25, 0.52], [0.13, 0.58], [0.21, 0.7], [0.19, 0.8], [0.09, 0.86], [0, 0.88]],
    r: [[0, 0], [0.38, 0], [0.38, 0.1], [0.29, 0.16], [0.23, 0.68], [0.31, 0.72], [0.31, 0.94], [0, 0.94]],
    b: [[0, 0], [0.37, 0], [0.37, 0.08], [0.27, 0.15], [0.14, 0.72], [0.24, 0.78], [0.14, 0.82], [0.19, 0.97], [0.13, 1.1], [0.05, 1.17], [0, 1.19]],
    q: [[0, 0], [0.4, 0], [0.4, 0.1], [0.29, 0.17], [0.16, 0.86], [0.29, 0.93], [0.19, 0.99], [0.3, 1.18], [0.17, 1.2], [0.09, 1.28], [0, 1.3]],
    k: [[0, 0], [0.4, 0], [0.4, 0.1], [0.29, 0.17], [0.17, 0.88], [0.3, 0.95], [0.2, 1.0], [0.27, 1.2], [0, 1.22]],
    n: [[0, 0], [0.38, 0], [0.38, 0.1], [0.27, 0.17], [0.22, 0.32], [0, 0.32]],
  };
  const pieceGeos = {};
  Object.entries(PROFILE).forEach(([t, pts]) => {
    pieceGeos[t] = geo(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 20));
  });
  const crossGeo = geo(new THREE.BoxGeometry(0.08, 0.3, 0.08));
  const crossHGeo = geo(new THREE.BoxGeometry(0.22, 0.08, 0.08));
  const neckGeo = geo(new THREE.BoxGeometry(0.3, 0.55, 0.26));
  const headGeo = geo(new THREE.BoxGeometry(0.22, 0.22, 0.5));
  const piece = (type, white) => {
    const m = white ? ivory : ebony;
    const g = new THREE.Group();
    g.add(new THREE.Mesh(pieceGeos[type], m));
    if (type === 'k') {
      const v = new THREE.Mesh(crossGeo, m); v.position.y = 1.35; g.add(v);
      const h = new THREE.Mesh(crossHGeo, m); h.position.y = 1.38; g.add(h);
    }
    if (type === 'n') {
      const n = new THREE.Mesh(neckGeo, m); n.position.set(0, 0.55, -0.02); n.rotation.x = -0.25; g.add(n);
      const h = new THREE.Mesh(headGeo, m); h.position.set(0, 0.82, white ? -0.12 : 0.12); h.rotation.x = white ? 0.35 : -0.35; g.add(h);
    }
    return g;
  };
  // An 8×8 board lying in its group's x/z plane; rank 1 nearest +z.
  const chessboard = (sq, pieceScale) => {
    const g = new THREE.Group();
    const lt = tone('accent', 0.72), dk = tone('accent', 0.08);
    const rim = box(sq * 8 + sq * 0.5, sq * 0.3, sq * 8 + sq * 0.5, dark); rim.position.y = -sq * 0.16; g.add(rim);
    const sqGeo = geo(new THREE.BoxGeometry(sq, sq * 0.12, sq));
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const q = new THREE.Mesh(sqGeo, (r + f) % 2 ? lt : dk);
      q.position.set((f - 3.5) * sq, 0, (3.5 - r) * sq); g.add(q);
    }
    const at = s => [s.charCodeAt(0) - 97, Number(s[1]) - 1];
    const pos = (f, r) => new THREE.Vector3((f - 3.5) * sq, sq * 0.06, (3.5 - r) * sq);
    const bySq = {};
    const put = (type, white, s) => {
      const p = piece(type, white); p.scale.setScalar(sq * pieceScale);
      const [f, r] = at(s); p.position.copy(pos(f, r)); g.add(p); bySq[s] = p; return p;
    };
    const place = list => list.split(' ').forEach(tok => put(tok[0].toLowerCase(), tok[0] === tok[0].toUpperCase(), tok.slice(1)));
    // Moves play forwards then unwind. Positions are worked out from the
    // time alone (no state between frames), so hiding the model halfway
    // through a game never leaves the board out of step.
    //   line(moves) -> resolved [{ p, from, to }]
    //   play(line, u, hop) with u in [0, 2·n): slot i plays move i
    //   forwards, then slot 2n-1-i takes it back.
    const line = moves => {
      const map = { ...bySq };
      return moves.map(mv => {
        const a = mv.slice(0, 2), b = mv.slice(2, 4), p = map[a];
        map[b] = p; delete map[a];
        const [fa, ra] = at(a), [fb, rb] = at(b);
        return { p, from: pos(fa, ra), to: pos(fb, rb) };
      });
    };
    const play = (ln, u, hop = sq * 1.4) => {
      const n = ln.length;
      ln.forEach(({ p, from, to }, j) => {
        if (!p) return;
        let k;
        if (u < j) k = 0;
        else if (u < j + 1) k = smoother(clamp01((u - j) * 1.4));
        else if (u < 2 * n - 1 - j) k = 1;
        else if (u < 2 * n - j) k = 1 - smoother(clamp01((u - (2 * n - 1 - j)) * 1.4));
        else k = 0;
        p.position.set(lerp(from.x, to.x, k), from.y + Math.sin(k * Math.PI) * hop, lerp(from.z, to.z, k));
      });
    };
    return { g, place, line, play };
  };

  // Lights, pedestal, glowing ring and floating dust for one scene.
  const dress = scene => {
    // ── Lights & pedestal ───────────────────────────────────────────────
    scene.add(new THREE.HemisphereLight(0xffffff, 0x202030, 0.85));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(3, 6, 5);
    scene.add(sun);
    const keyLight = new THREE.PointLight(0xffffff, 16, 12); keyLights.push(keyLight);
    keyLight.position.set(-2.6, 1.6, 2.6);
    scene.add(keyLight);

    const pedestal = new THREE.Mesh(geo(new THREE.CylinderGeometry(1.9, 2.05, 0.22, 64)), dark);
    pedestal.position.y = -0.97;
    scene.add(pedestal);
    const ring = new THREE.Mesh(geo(new THREE.TorusGeometry(1.97, 0.025, 12, 120)), basicTone('accent', { transparent: true, opacity: 0.9 }));
    ring.rotation.x = Math.PI / 2; ring.position.y = -0.85;
    scene.add(ring);
    const NDUST = 60, dp = new Float32Array(NDUST * 3);
    for (let i = 0; i < NDUST; i++) {
      const a = Math.random() * Math.PI * 2, r = 1.8 + Math.random() * 1.6;
      dp[i * 3] = Math.cos(a) * r; dp[i * 3 + 1] = -0.7 + Math.random() * 2.8; dp[i * 3 + 2] = Math.sin(a) * r;
    }
    const dustGeo = geo(new THREE.BufferGeometry());
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    const dustM = new THREE.PointsMaterial({ size: 0.05, transparent: true, opacity: 0.75 });
    owned.push(dustM); themed.push([dustM, 'accent', 0.3, 0]);
    const dust = new THREE.Points(dustGeo, dustM);
    scene.add(dust);
    return { ring, dust };
  };

  return {
    THREE, model: null, geo, std, tone, basicTone, box, sphere, canvasPlane, rrect,
    FONT, GLYPH_FONT, piece, chessboard, pal, cssColor, owned, redraws, dark, darker, grey, ivory, ebony,
    readTheme, paint, dress,
  };
}

export function mountStage(THREE, host, { build, onActive, canvasClass = 'fx-stage-gl', showMs = 5200, inMs = 750, outMs = 450 }) {
  let disposed = false;
  // Throws when WebGL is unavailable: the caller shows its fallback.
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = canvasClass;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 1.25, 5.5);
  camera.lookAt(0, 0.2, 0);

  const kit = createKit(THREE, host);
  const { readTheme, paint, owned } = kit;
  const { ring, dust } = kit.dress(scene);

  // ── Models ──────────────────────────────────────────────────────────────
  const models = [];
  const anims = [];                      // (t seconds shown, kIn 0..1) => void
  const model = (fn) => { const g = new THREE.Group(); anims.push(fn(g)); models.push(g); };
  build({ ...kit, scene, camera, model });

  const baseY = models.map(m => m.position.y);
  models.forEach(m => { m.visible = false; scene.add(m); });
  readTheme(); paint();

  // ── Loop ────────────────────────────────────────────────────────────
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let idx = 0, shownAt = performance.now(), raf = 0, onScreen = true, last = performance.now();
  const show = i => {
    models[idx].visible = false;
    idx = ((i % models.length) + models.length) % models.length;
    shownAt = performance.now();
    readTheme(); paint();
    onActive?.(idx);
  };
  const jump = i => { if (i !== idx) show(i); else shownAt = performance.now(); };
  show(0);

  const frame = now => {
    raf = 0;
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000); last = now;
    let el = Math.max(0, now - shownAt);
    if (el >= showMs) { show(idx + 1); el = 0; }
    const m = models[idx];
    m.visible = true;
    const t = el / 1000;
    const kIn = clamp01(el / inMs);
    const kOut = clamp01((el - (showMs - outMs)) / outMs);
    if (reduce) {
      m.scale.setScalar(1); m.rotation.set(0, -0.2, 0); m.position.y = baseY[idx];
      anims[idx](3, 1);
    } else {
      m.scale.setScalar(Math.max(0.001, easeOutBack(kIn) * (1 - easeInCubic(kOut))));
      m.rotation.y = -Math.PI * (1 - kIn) ** 2 - 0.2 + Math.sin(t * 0.8) * 0.22 + kOut * Math.PI * 0.8;
      m.position.y = baseY[idx] + Math.sin(t * 1.8) * 0.04;
      anims[idx](t, kIn);
      ring.rotation.z += dt * 0.25;
      dust.rotation.y += dt * 0.12;
    }
    renderer.render(scene, camera);
    if (onScreen && !document.hidden) raf = requestAnimationFrame(frame);
  };
  const start = () => { if (!raf && !disposed) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);                 // false: no inline style
    camera.aspect = w / h;
    camera.fov = w / h < 1.6 ? 40 : 32;            // narrow screens see a little more
    camera.updateProjectionMatrix();
    if (!raf) renderer.render(scene, camera);
  };
  const ro = new ResizeObserver(resize); ro.observe(host); resize();
  const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen) start(); });
  io.observe(host);
  const onVis = () => { if (!document.hidden) start(); };
  document.addEventListener('visibilitychange', onVis);
  start();

  return {
    jump,
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      owned.forEach(o => o.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

// Many small scenes — one per card — drawn by ONE hidden WebGL renderer and
// copied into each card's own 2D canvas, so a page with seven 3D cards still
// opens a single WebGL context.
//
//   mountMultiStage(THREE, host, { build, views }) -> { replay(i), dispose }
//
// `build` adds models exactly as for mountStage; model i is drawn into
// views[i] (a <canvas>, or null to skip it). Each model loops its own scene
// with a short pop between loops; replay(i) spins it in again (on hover).
// `eye`/`look` place the camera: a little closer than the carousel's, as
// the cards' windows are small.
// Canvases off screen aren't drawn; nothing runs in a background tab.
export function mountMultiStage(THREE, host, { build, views, cycleMs = 6500, inMs = 750, eye = [0, 1.15, 4.7], look = [0, 0.25, 0] }) {
  let disposed = false;
  // Throws when WebGL is unavailable: the caller shows its fallback.
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power', preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);                         // sizes below are already in device pixels
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  renderer.setScissorTest(true);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const kit = createKit(THREE, host);
  const items = [];
  const now0 = performance.now();
  const model = fn => {
    const scene = new THREE.Scene();
    const deco = kit.dress(scene);
    const g = new THREE.Group();
    const anim = fn(g);
    scene.add(g);
    const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    cam.position.set(...eye); cam.lookAt(...look);
    // Stagger the loops so the cards don't all move in step.
    items.push({ scene, deco, g, anim, cam, baseY: g.position.y, shownAt: now0 - items.length * 900, intro: false });
  };
  build({ ...kit, model });
  kit.readTheme(); kit.paint();

  const canvases = items.map((_, i) => views[i] || null);
  const ctxs = canvases.map(c => (c ? c.getContext('2d') : null));
  const onScreen = canvases.map(() => true);
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, last = performance.now(), rw = 0, rh = 0;

  const draw = (i, now, dt) => {
    const c = canvases[i], ctx = ctxs[i], it = items[i];
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (!w || !h) return;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    if (w > rw || h > rh) { rw = Math.max(rw, w); rh = Math.max(rh, h); renderer.setSize(rw, rh, false); }
    it.cam.aspect = w / h;
    it.cam.fov = w / h < 1.25 ? 40 : 34;             // cards: crop the pedestal's sides before shrinking
    it.cam.updateProjectionMatrix();

    const el = Math.max(0, now - it.shownAt);
    if (it.intro && el > inMs) it.intro = false;
    const t = reduce ? 3 : (el % cycleMs) / 1000;
    const { g } = it;
    if (reduce) {
      g.scale.setScalar(1); g.rotation.set(0, -0.2, 0);
    } else if (it.intro) {
      const k = clamp01(el / inMs);                   // hover: spin in like the carousel
      g.scale.setScalar(Math.max(0.001, easeOutBack(k)));
      g.rotation.y = -Math.PI * (1 - k) ** 2 - 0.2;
    } else {
      const ms = el % cycleMs;                        // a small pop between loops
      const out = clamp01((ms - (cycleMs - 300)) / 300), inn = clamp01(ms / 450);
      g.scale.setScalar(Math.max(0.001, (0.7 + 0.3 * easeOutBack(inn)) * (1 - 0.3 * easeInCubic(out))));
      g.rotation.y = -0.2 + Math.sin(now / 1000 * 0.6 + i) * 0.25;
    }
    g.position.y = it.baseY + (reduce ? 0 : Math.sin(now / 1000 * 1.8 + i) * 0.03);
    it.anim(t, 1);
    if (!reduce) { it.deco.ring.rotation.z += dt * 0.25; it.deco.dust.rotation.y += dt * 0.12; }

    renderer.setViewport(0, 0, w, h);
    renderer.setScissor(0, 0, w, h);
    renderer.clear();
    renderer.render(it.scene, it.cam);
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(renderer.domElement, 0, rh - h, w, h, 0, 0, w, h);   // WebGL draws from the bottom
  };

  const frame = now => {
    raf = 0;
    if (disposed) return;
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000); last = now;
    canvases.forEach((c, i) => { if (c && onScreen[i]) draw(i, now, dt); });
    if (!reduce && !document.hidden && onScreen.some((v, i) => v && canvases[i])) raf = requestAnimationFrame(frame);
  };
  const start = () => { if (!raf && !disposed) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  const io = new IntersectionObserver(entries => {
    entries.forEach(e => { const i = canvases.indexOf(e.target); if (i >= 0) onScreen[i] = e.isIntersecting; });
    start();
  });
  canvases.forEach(c => c && io.observe(c));
  const ro = new ResizeObserver(() => start());
  canvases.forEach(c => c && ro.observe(c));
  const onVis = () => { if (!document.hidden) start(); };
  document.addEventListener('visibilitychange', onVis);
  start();

  return {
    replay(i) {
      const it = items[i];
      if (!it || reduce) return;
      it.shownAt = performance.now(); it.intro = true;
      start();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      io.disconnect(); ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      kit.owned.forEach(o => o.dispose());
      renderer.dispose();
    },
  };
}

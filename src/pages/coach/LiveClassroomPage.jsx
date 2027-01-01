// pages/coach/LiveClassroomPage.jsx
// The live classroom: Zoom-style video grid + pinned screen-share + synced chess
// board + live countdown + (host) waiting-room panel with Present/Catch up/Remove.
// Used by both the host (via MyMeetings "Start") and admitted students (via join link).
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Chess } from 'chess.js';
import api from '../../api';
import socket from '../../socket';
import { useAuth } from '../../contexts/AuthContext';
import Chessboard from '../../components/Chessboard';
import useLiveKitRoom from '../../hooks/useLiveKitRoom';
import LiveClassChat from '../../components/LiveClassChat';
import { buildTreeFromPgn, nodeAtPath, addMove, getMainlinePath } from '../../components/gameTree';
import EditableBoard from '../../components/PositionEditor/EditableBoard';
import { EngineCoachStage, EngineStudentStage } from '../../components/coach/EngineGameStage';
import PieceSelector from '../../components/PositionEditor/PieceSelector';
import { SideToMoveControl, CastlingControl, EnPassantControl } from '../../components/PositionEditor/SetupControls';
import EnginePanel from '../../components/EnginePanel';
import ClassOpeningExplorer from '../../components/coach/ClassOpeningExplorer';
import { copyText } from '../../utils/clipboard';
import { floatTileWidth, boxFor, readSavedCols } from '../../utils/videoGrid';
import { renderFrame } from '../../lib/videoEffects';
import CoachArenaLive from './CoachArenaLive';
import WhiteboardOverlay, { wbToolbarSpace } from '../../components/coach/WhiteboardOverlay';
import WhiteboardPanel from '../../components/coach/WhiteboardPanel';
// Tile overlay sizes that follow each tile's width (container queries).
import './LiveClassroomTiles.css';
import { wbPanelWidth } from '../../components/coach/whiteboardPanelSizes';
import VideoDebugPanel from '../../components/coach/VideoDebugPanel';
import { createSampler, collectStudentReport } from '../../lib/videoDebug';
import { t as tr } from '../../i18n/LanguageContext';
import { getTopicTitle, useTopicTitles } from '../../utils/topicTitles';

// Classroom puzzles are fetched in sets: one pick of level/topic = this many
// puzzles, stepped through with Next; a new set comes after the last one.
const PUZZLE_SET_SIZE = 5;

// Zoom-style tile layout: pick the column count that maximizes each tile's area for
// the stage shape + count (so few people → big tiles), and return that tile width so
// the caller can lay tiles out in a centered, wrap flexbox (last row centered, no gap).
// Module-scoped pure helper — used by the main stage, the float box, and the pop-out.
function bestGrid(n, stageW, stageH, ar = 16 / 9, gap = 10) {
  if (n <= 1) return { cols: 1, tileW: Math.max(0, Math.min(stageW, stageH * ar)) };
  let best = { cols: 1, tileW: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const cellW = (stageW - (cols - 1) * gap) / cols;
    const cellH = (stageH - (rows - 1) * gap) / rows;
    const tileW = Math.min(cellW, cellH * ar);
    if (tileW > best.tileW) best = { cols, tileW };
  }
  return best;
}

// ── Zoom-style mic / camera icons ─────────────────────────────────────────────
// The icon IS the mic/camera shape; "off" draws a diagonal slash across the SAME
// icon (like Zoom / Meet) instead of swapping in a separate ✗/🚫 glyph. The slash
// has a tiny background-coloured underlay so it reads cleanly over the shape.
function SlashOverlay({ color }) {
  // A short diagonal line across the icon (Zoom-style "off" indicator).
  return <line x1="3" y1="3" x2="21" y2="21" stroke={color} strokeWidth="3.4" strokeLinecap="round" opacity="0.9" />;
}
function MicIcon({ off = false, size = 18, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ display: 'block' }}>
      <rect x="9" y="3" width="6" height="11" rx="3" fill={color} />
      <path d="M6 11a6 6 0 0 0 12 0" stroke={color} strokeWidth="2" fill="none" strokeLinecap="round" />
      <line x1="12" y1="17" x2="12" y2="21" stroke={color} strokeWidth="2" strokeLinecap="round" />
      <line x1="8" y1="21" x2="16" y2="21" stroke={color} strokeWidth="2" strokeLinecap="round" />
      {off && <SlashOverlay color={color} />}
    </svg>
  );
}
function CamIcon({ off = false, size = 18, color = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ display: 'block' }}>
      <rect x="2.5" y="6.5" width="12.5" height="11" rx="2.5" fill={color} />
      <path d="M15 10.5 L21 7.5 V16.5 L15 13.5 Z" fill={color} />
      {off && <SlashOverlay color={color} />}
    </svg>
  );
}

// Big initial-letter circle (used when there's no camera and no profile photo).
function AvatarFallback({ name, speaking }) {
  const letter = (name || '?').trim().charAt(0).toUpperCase();
  return (
    <div style={{
      width: 64, height: 64, borderRadius: 'var(--radius-circle)', display: 'grid', placeItems: 'center',
      fontSize: 26, fontWeight: 800, color: '#04211d',
      background: 'linear-gradient(135deg,#06b6d4,#10b981)',
      boxShadow: speaking ? '0 0 0 3px #22c55e' : 'none',
    }}>{letter}</div>
  );
}

// ── Student star mark ───────────────────────────────────────────────────────
// The 0-5 monthly star rating a student earned with their coach, shown beside
// their name here as well as on the leaderboard. Compact by design: a count
// with ONE star, because five glyphs on every row of a class roster is noise.
// Inline-styled like the rest of this page, so it needs no stylesheet.
const STAR_TIER_COLOR = ['#f59e0b', '#cbd5e1', '#ea8c55', '#c9a227', '#c9a227'];
function StarMark({ stars = 0 }) {
  if (!stars) return null;
  const color = STAR_TIER_COLOR[Math.min(stars, 5) - 1];
  return (
    <span
      title={tr("{stars} of 5 stars", { stars: stars })}
      style={{ marginLeft: 5, color, fontSize: 11, fontWeight: 800, whiteSpace: 'nowrap' }}
    >★{stars}</span>
  );
}

// One participant tile: video when the camera is on; otherwise their profile
// photo / avatar (like Zoom). Also plays the participant's audio (remote only —
// Live self-preview for the Video-effects panel. Grabs its OWN camera stream and
// applies the effects as a live CSS filter, so the user SEES the change while they
// drag the sliders (like Zoom). Uses a fresh getUserMedia stream (not the published
// track) so the CSS filter isn't double-applied on top of the baked-in processor.
function FxPreview({ effects, blurOn, deviceId }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const blurVideoRef = useRef(null);   // <video> that shows the REAL blurred output
  const effectsRef = useRef(effects);
  effectsRef.current = effects; // read live so dragging a slider updates instantly
  const [blurPreviewReady, setBlurPreviewReady] = useState(false);

  // Base camera stream for the preview (shared by both the canvas + blur paths).
  useEffect(() => {
    let stream, raf, cancelled = false;
    const video = document.createElement('video');
    video.autoplay = true; video.playsInline = true; video.muted = true;
    videoRef.current = video;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: deviceId ? { deviceId: { ideal: deviceId } } : true, audio: false,
        });
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return; }
        video.srcObject = stream;
        await video.play().catch(() => {});
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d', { alpha: false });
        const loop = () => {
          if (cancelled || !ctx) return;
          const w = video.videoWidth || 640, h = video.videoHeight || 480;
          if (canvas.width !== w) canvas.width = w;
          if (canvas.height !== h) canvas.height = h;
          // Renders the light/colour pipeline (used when blur is OFF).
          renderFrame(ctx, video, w, h, effectsRef.current);
          raf = requestAnimationFrame(loop);
        };
        loop();
      } catch { /* camera busy/denied — preview stays black */ }
    })();
    return () => { cancelled = true; if (raf) cancelAnimationFrame(raf); try { stream?.getTracks().forEach(t => t.stop()); } catch { /* */ } };
  }, [deviceId]);

  // When blur is ON, run the SAME MediaPipe background-blur the call uses, on the
  // preview's own camera track, and show its processed output. This makes the
  // preview honest — "what you see is what students get" — instead of showing a
  // sharp background while the call is blurred.
  useEffect(() => {
    if (!blurOn) { setBlurPreviewReady(false); return; }
    let cancelled = false, procStream, processor, elVideo;
    setBlurPreviewReady(false);
    (async () => {
      try {
        procStream = await navigator.mediaDevices.getUserMedia({
          video: deviceId ? { deviceId: { ideal: deviceId } } : true, audio: false,
        });
        if (cancelled) { procStream.getTracks().forEach(t => t.stop()); return; }
        const track = procStream.getVideoTracks()[0];
        const { BackgroundBlur } = await import('@livekit/track-processors');
        const base = import.meta.env.BASE_URL || '/';
        processor = BackgroundBlur(12, undefined, undefined, {
          assetPaths: {
            tasksVisionFileSet: `${base}mediapipe/wasm`,
            modelAssetPath: `${base}mediapipe/selfie_segmenter.tflite`,
          },
        });
        // The processor needs a <video> element bound to the source track.
        elVideo = document.createElement('video');
        elVideo.autoplay = true; elVideo.playsInline = true; elVideo.muted = true;
        elVideo.srcObject = new MediaStream([track]);
        await elVideo.play().catch(() => {});
        await processor.init({ kind: 'video', track, element: elVideo });
        if (cancelled) return;
        const out = processor.processedTrack;
        if (out && blurVideoRef.current) {
          blurVideoRef.current.srcObject = new MediaStream([out]);
          await blurVideoRef.current.play().catch(() => {});
          setBlurPreviewReady(true);
        }
      } catch { /* blur unsupported here — fall back to the canvas preview */ }
    })();
    return () => {
      cancelled = true;
      try { processor?.destroy?.(); } catch { /* */ }
      try { procStream?.getTracks().forEach(t => t.stop()); } catch { /* */ }
      try { if (blurVideoRef.current) blurVideoRef.current.srcObject = null; } catch { /* */ }
    };
  }, [blurOn, deviceId]);

  return (
    <div style={{ position: 'relative', width: '100%', aspectRatio: '4/3', borderRadius: 'var(--radius-lg)', overflow: 'hidden', background: '#000', marginBottom: 14 }}>
      {/* Canvas = light/colour preview (shown when blur is off, or while blur loads). */}
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)', display: blurOn && blurPreviewReady ? 'none' : 'block' }} />
      {/* Video = the ACTUAL blurred output (shown once the blur processor is ready). */}
      <video ref={blurVideoRef} autoPlay playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)', display: blurOn && blurPreviewReady ? 'block' : 'none' }} />
      <span style={{ position: 'absolute', left: 8, bottom: 8, fontSize: 11, fontWeight: 700, background: 'rgba(0,0,0,0.55)', padding: '2px 8px', borderRadius: 'var(--radius-sm)' }}>
        {tr("Live preview — you")}
      </span>
      {blurOn && (
        <span style={{ position: 'absolute', right: 8, bottom: 8, fontSize: 11, background: 'rgba(6,182,212,0.85)', color: '#04222a', padding: '2px 8px', borderRadius: 'var(--radius-sm)', fontWeight: 700 }}>
          {blurPreviewReady ? tr('🌫️ Blur active') : tr('🌫️ Starting blur…')}
        </span>
      )}
    </div>
  );
}

// ── Remote audio playback ────────────────────────────────────────────────────
// One hidden <audio> per remote participant, rendered ONCE at page level and
// never inside a video tile. Audio must not depend on layout: tiles unmount
// whenever the videos are floated/popped/hidden, the board or activities take
// the stage, or a tile scrolls out of the rail — and the voice used to unmount
// with them. The speaking indicator kept working (it comes from LiveKit's data
// channel, which needs no element), which is why a student could visibly be
// talking with a green border while nobody could hear them.
// Local audio is deliberately never played back — that would be an echo.
function RemoteAudio({ participants }) {
  return (
    <div aria-hidden="true" style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }}>
      {participants
        // Filter on the RAW track, not `audioTrack`. `audioTrack` goes null the
        // moment someone mutes, which unmounted the <audio> entirely — and since
        // LiveKit returns the SAME track object on unmute, React saw no change
        // and never re-attached. That is the "mic was allowed but I still can't
        // hear the coach, fixed by rejoining" report. Staying mounted across the
        // mute lets the element recover on its own.
        .filter((p) => !p.isLocal && (p.audioTrackRaw || p.audioTrack))
        .map((p) => (
          <RemoteAudioTrack
            key={p.identity}
            track={p.audioTrackRaw || p.audioTrack}
            audioPub={p.audioPub}
            who={p.name || p.identity}
          />
        ))}
    </div>
  );
}

function RemoteAudioTrack({ track, audioPub, who }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !track) return;

    const doAttach = () => {
      try { track.attach(el); } catch { /* ignore */ }
      // Some browsers leave a freshly attached element paused; nudge it. Failures
      // are expected when autoplay is still blocked — the page-level prompt
      // (lk.audioBlocked) is what recovers that case.
      el.play?.().catch(() => { /* autoplay blocked — prompt handles it */ });
    };
    doAttach();

    // Re-attach when the speaker unmutes. The element stays mounted through the
    // mute now, so this listener is still alive to hear it.
    let off = () => {};
    try {
      track.on?.('unmuted', doAttach);
      off = () => { try { track.off?.('unmuted', doAttach); } catch { /* */ } };
    } catch { /* older livekit — best effort */ }

    // HEALTH MONITOR — runs for the LIFE of the element.
    //
    // This replaces a two-shot recovery net ([500, 2000] then nothing), which
    // only ever covered a bad JOIN. Audio that died LATER in the lesson — a
    // subscription dropped after a wifi blip, a decoder that stalled, a
    // renegotiation that silently killed the stream — had nothing watching it,
    // and no way back short of rejoining. That is the "I could not hear the
    // student for most of the class" report.
    //
    // Video already had exactly this watchdog; audio never got it. The checks
    // mirror that one:
    //
    //   * srcObject missing or empty  -> the element lost its stream
    //   * element paused              -> playback stopped (autoplay, or a stall)
    //   * publication not subscribed  -> the SFU stopped sending; re-request it
    //
    // Deliberately NOT judged on audio levels. A silent student is normal, and
    // treating quiet as broken would re-attach constantly during a lesson where
    // one person is talking. Only structural failures are repaired.
    let repairs = 0;
    const watchdog = setInterval(() => {
      if (!el.isConnected) return;               // unmounted — cleanup will clear
      try {
        // 1. Subscription lost. adaptiveStream and reconnects can both drop it,
        //    and audio has no video element whose visibility would bring it
        //    back, so nothing else would ever re-request it.
        if (audioPub && audioPub.isSubscribed === false && typeof audioPub.setSubscribed === 'function') {
          audioPub.setSubscribed(true);
        }
        // 2. Element lost its stream, or was left paused.
        const stream = el.srcObject;
        const dead = !stream || (stream.getAudioTracks?.().length ?? 0) === 0;
        if (dead || el.paused) {
          repairs++;
          // Back off after the first few: a legitimately muted speaker can sit
          // paused for a whole lesson, and re-attaching every 2s for everyone in
          // a large class is pointless work.
          if (repairs <= 5 || repairs % 30 === 0) doAttach();
        } else {
          repairs = 0;
        }
      } catch { /* never let diagnostics break a class */ }
    }, 2000);

    return () => {
      off();
      clearInterval(watchdog);
      try { track.detach(el); } catch { /* ignore */ }
    };
  }, [track, audioPub]);
  return <audio ref={ref} autoPlay playsInline data-remoteaudio={who || 'unknown'} />;
}

// never your own, to avoid echo).
// `local` marks YOUR own tile: we render the RAW camera MediaStreamTrack directly
// (bypassing the encode/simulcast path) so the self-view is instant and full-res —
// exactly how Zoom shows your own preview. Remote tiles still attach the LiveKit track.
function MediaTile({ track, rawTrack, videoPub, muted, micOff, label, isScreen, avatarUrl, speaking, ratio, local, camConnecting, onFixVideo }) {
  const ref = useRef(null);
  // A track exists but nothing is painting — the classic BLACK TILE. Set by the
  // watchdog below after a few failed attach attempts, so the repair button can
  // be shown OVER the dead video instead of only in the no-track branch.
  const [blackTile, setBlackTile] = useState(false);

  // True for the first few seconds a tile has no track. A camera legitimately
  // takes a moment to open — especially the first time in a session, when the
  // browser is still granting the device — and during that window the tile is
  // not broken, it is starting. Used to keep the repair button hidden until
  // waiting is genuinely unusual.
  const [settling, setSettling] = useState(true);
  useEffect(() => {
    if (track) { setSettling(false); return undefined; }
    setSettling(true);
    const t = setTimeout(() => setSettling(false), 6000);
    return () => clearTimeout(t);
  }, [track]);

  // THE SELF-VIEW BLINK.
  //
  // onFixVideo is passed as `p.isLocal && lk.camOn ? fixMyVideo : undefined`,
  // and fixMyVideo is a plain function re-created on every render of the page.
  // Its identity therefore changed constantly, and while it sat in the attach
  // effect's dependency array that effect re-ran on every render — its cleanup
  // sets `el.srcObject = null`, blanking the picture for a frame. A live
  // classroom re-renders many times a minute (clock ticks, participant updates,
  // waiting-room polls), which is the flicker.
  //
  // Only the LOCAL tile suffered: remote tiles receive `undefined`, which is
  // referentially stable, so their effect never re-ran. That matches the report
  // exactly — everyone sees everyone else perfectly, but their own tile blinks.
  //
  // Holding it in a ref keeps the button calling the latest function while the
  // attach effect stops seeing it change.
  const onFixVideoRef = useRef(onFixVideo);
  useEffect(() => { onFixVideoRef.current = onFixVideo; }, [onFixVideo]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !track) return;
    // Self-view: attach the underlying camera track straight to the <video> via a
    // dedicated MediaStream — no SFU round-trip, no ~1s encode lag, no down-scaled
    // simulcast layer. `mediaStreamTrack` is the processed track when a video effect
    // processor is active, else the raw camera.
    if (local) {
      // (Re)point the <video> at whatever the CURRENT mediaStreamTrack is. This must
      // run again when a processor is attached/detached/changed — otherwise the coach's
      // own tile stays on the raw camera and effect changes only show after a reload.
      // IDEMPOTENT. Assigning srcObject tears down and rebuilds the element's
      // pipeline, which paints one black frame — so doing it unconditionally on
      // a 1s interval made the coach's own tile strobe. Only re-point when the
      // underlying MediaStreamTrack is genuinely different from what is already
      // playing.
      // DIAGNOSTIC COUNTERS. Three different things can blank a self-view and
      // they are indistinguishable by eye, which is why this bug has been
      // guessed at rather than found: a remount (new <video> element), a
      // srcObject reassignment, or the camera track itself being replaced.
      // Count each so the camera-report says which one is actually happening.
      window.__svDiag = window.__svDiag || { mounts: 0, attaches: 0, trackIds: [] };
      window.__svDiag.mounts++;

      const attachLocal = () => {
        const cur = track.mediaStreamTrack;
        if (!cur) return;
        const playing = el.srcObject?.getVideoTracks?.()[0];
        if (playing === cur) return;      // already showing this exact track
        window.__svDiag.attaches++;
        const d = window.__svDiag.trackIds;
        if (d[d.length - 1] !== cur.id) d.push(cur.id);
        if (d.length > 12) d.shift();
        el.srcObject = new MediaStream([cur]);
      };
      attachLocal();
      // Re-attach on every event that can replace or revive the underlying
      // MediaStreamTrack.
      //
      // This used to listen ONLY for 'trackProcessorUpdate', which is why the
      // camera off→on cycle left the student's own tile black: LiveKit mutes
      // the track rather than destroying it, so React sees the same `track`
      // object, skips this effect, and el.srcObject keeps pointing at a
      // MediaStreamTrack that has been stopped. A page reload built a fresh
      // stream, which is exactly why reloading "fixed" it.
      //
      //   unmuted  — camera turned back on
      //   restarted — LiveKit re-acquired the device (restartTrack, device change)
      //   ended    — the underlying MediaStreamTrack died (OS/driver blip)
      const EVENTS = ['trackProcessorUpdate', 'unmuted', 'restarted', 'ended'];
      let off = () => {};
      try {
        for (const ev of EVENTS) track.on?.(ev, attachLocal);
        off = () => {
          for (const ev of EVENTS) { try { track.off?.(ev, attachLocal); } catch { /* */ } }
        };
      } catch { /* older livekit — best effort */ }

      // Self-view health monitor. Same shape as the remote one below, and same
      // reason: it used to `clearInterval` on the first painted frame, so a
      // self-view that froze later in the lesson had nothing watching it.
      //
      // Judged on `currentTime` advancing rather than `videoWidth > 0`. A frozen
      // picture keeps its dimensions indefinitely, so the width check called a
      // dead tile healthy; the media clock only moves while frames are actually
      // being decoded.
      //
      // The repair is `attachLocal()`, which is idempotent and re-points the
      // element at the current MediaStreamTrack. It never calls setCam or
      // restartTrack, so the camera device is untouched and there is nothing to
      // see — that distinction is what made the earlier automatic repairs a
      // visible glitch and this one silent.
      //
      // The overlay still needs a SUSTAINED failure (6s), never a single dip:
      // videoWidth/currentTime both stutter briefly whenever the browser
      // reallocates the decoder, and flagging on that is what painted a black
      // sheet over a perfectly good picture.
      let selfBadSince = null;
      let selfLastTime = -1;
      const selfCheck = setInterval(() => {
        if (!el.isConnected) return;
        const now = Date.now();
        const advancing = el.currentTime > selfLastTime;
        selfLastTime = el.currentTime;
        if (advancing && el.videoWidth > 0) {
          selfBadSince = null;
          setBlackTile(false);
          return;                        // NOTE: keep watching
        }
        if (selfBadSince === null) { selfBadSince = now; return; }
        if (now - selfBadSince < 6000) return;   // a dip is not a fault
        setBlackTile(true);
        attachLocal();
        el.play?.().catch(() => { /* autoplay rejection is harmless, tile is muted */ });
      }, 2000);

      return () => {
        off();
        clearInterval(selfCheck);
        try { el.srcObject = null; } catch { /* */ }
      };
    }
    // Remote tile. Attach, then keep it attached across mute/unmute.
    //
    // The bug this guards against: a student turns their camera off and on
    // again and their tile stays BLACK for everyone else. LiveKit mutes the
    // publication rather than destroying the track, so on unmute the SAME track
    // object comes back — React sees identical deps, skips this effect, and the
    // <video> that was detached on mute is never re-attached.
    //
    // The unmute listener lives in its own effect below, keyed on `rawTrack` —
    // it has to survive `track` going null on mute, which is exactly when this
    // effect tears down.
    const doAttach = () => {
      try { track.attach(el); } catch { /* */ }
      // A freshly attached element is sometimes left paused; nudge it. Autoplay
      // rejections are expected and harmless here — the tile is muted.
      el.play?.().catch(() => { /* ignore */ });
    };
    doAttach();

    // HEALTH MONITOR — runs for the LIFE of the tile.
    //
    // The bug this replaces: the old watchdog did `clearInterval` the moment the
    // element painted one frame. A tile that came up fine therefore had NO
    // monitor for the rest of the lesson, so a subscription dropped at minute
    // fifteen, a decoder that stalled after a wifi blip, or a renegotiation that
    // silently killed the stream all went unobserved. That is precisely the
    // report from real classes: the student's camera is on, their tile looked
    // fine when they joined, and it is black now — only a reload clears it.
    //
    // Two things had to change:
    //
    //   1. Never stop watching. The monitor keeps running until the tile
    //      unmounts.
    //   2. Judge on FRAMES, not on `videoWidth`. `videoWidth > 0` only proves a
    //      frame arrived at some point — a frozen picture keeps its dimensions
    //      forever, so the old check reported a dead tile as perfectly healthy.
    //      `currentTime` advances only while frames are actually being decoded.
    //
    // Repairs are viewer-side ONLY (re-attach the element, re-request the
    // subscription). Nothing here touches the student's camera device, so unlike
    // the repairs removed earlier today there is nothing for anyone to see.
    let badSince = null;
    let lastTime = -1;
    let escalated = false;
    let repairs = 0;
    const TICK = 2000;
    const REPAIR_AFTER = 6000;     // silent re-attach
    const ESCALATE_AFTER = 20000;  // force a resubscribe
    const watchdog = setInterval(() => {
      if (!el.isConnected) return;                 // unmounted — cleanup will clear
      const now = Date.now();
      // Frames are arriving iff the media clock moved since the last tick.
      const advancing = el.currentTime > lastTime;
      lastTime = el.currentTime;
      if (advancing && el.videoWidth > 0) {
        badSince = null;
        escalated = false;
        setBlackTile(false);                       // painting — tile is healthy
        return;                                    // NOTE: no clearInterval
      }
      if (badSince === null) { badSince = now; return; }
      const stalledFor = now - badSince;
      if (stalledFor < REPAIR_AFTER) return;       // a dip is not a fault
      // Sustained stall — this is a genuine black tile, not a hiccup. Say so, so
      // the repair button can appear over the dead video.
      setBlackTile(true);

      // STEP 1 — re-attach the element. Detach first: attaching over a live
      // srcObject can leave the old, dead MediaStream in place, which is the
      // stale-attach case that a page reload used to be the only cure for.
      // Entirely viewer-side and invisible.
      //
      // Backed off after the first few attempts. A tile whose camera is simply
      // off never advances its clock, so without this it would be re-attached
      // every 2s for the whole lesson — pointless work on every tile in a class
      // where somebody has their camera down. Re-attach hard for the first ~20s
      // (when a real stall is most likely to be recoverable), then once a minute.
      // Escalate BEFORE the re-attach backoff can `return`, or a tile that has
      // been dead long enough to need a resubscribe would never get one.
      if (!escalated && stalledFor >= ESCALATE_AFTER) {
        escalated = true;
        try {
          if (videoPub) {
            if (videoPub.isSubscribed === false) {
              videoPub.setSubscribed?.(true);
            } else {
              // Subscribed but dead — bounce it.
              videoPub.setSubscribed?.(false);
              setTimeout(() => { try { videoPub.setSubscribed?.(true); } catch { /* */ } }, 300);
            }
          }
        } catch { /* best effort */ }
      }

      repairs++;
      const shouldRepair = repairs <= 8 || repairs % 30 === 0;
      if (!shouldRepair) return;
      try { track.detach(el); } catch { /* */ }
      doAttach();
    }, TICK);

    return () => {
      clearInterval(watchdog);
      try { track.detach(el); } catch { /* */ }
    };
    // onFixVideo is deliberately NOT a dependency — see the ref above. Including
    // it re-ran this effect on every render of the page and the cleanup blanked
    // the self-view each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track, rawTrack, videoPub, local]);

  // Camera off → on must recover WITHOUT a page reload.
  //
  // LiveKit mutes the publication rather than destroying the track, and returns
  // the SAME object on unmute. buildParticipants maps a muted camera to
  // `videoTrack: null`, so the effect above unmounts and — the object being
  // unchanged — never re-runs when the camera comes back. The tile stayed black
  // until reload, which is not something a coach can ask a child to do.
  //
  // `rawTrack` is the same publication INCLUDING while muted, so this listener
  // survives the whole off→on cycle and re-attaches the instant it unmutes.
  useEffect(() => {
    if (local || !rawTrack) return;
    const onUnmuted = () => {
      const el = ref.current;
      if (el) { try { rawTrack.attach(el); } catch { /* */ } }
    };
    try { rawTrack.on?.('unmuted', onUnmuted); } catch { return undefined; }
    return () => { try { rawTrack.off?.('unmuted', onUnmuted); } catch { /* */ } };
  }, [rawTrack, local]);

  // NOTE: remote audio is NOT played here. It used to be, and that was the cause
  // of "I can see the green speaking border but hear nothing": the <audio> lived
  // inside this tile, so whenever the tile unmounted (videos floated/popped/
  // hidden, board or activities on stage, tile scrolled out of the rail) the
  // student's voice went with it. Playback now lives in <RemoteAudio/>, rendered
  // once at page level and independent of any layout. See below.
  return (
    <div style={{
      position: 'relative', background: '#111', borderRadius: isScreen ? 10 : 12, overflow: 'hidden',
      aspectRatio: isScreen ? '16/9' : (ratio || '4/3'),
      outline: speaking && !isScreen ? '2px solid #22c55e' : 'none',
    }}>
      {track
        ? (
          <>
            {/* data-remotetile lets the diagnostics sweep below find OTHER
                people's tiles. Only the self-view was tagged, so a student who
                went black FOR THE COACH — the case that actually gets reported —
                produced no telemetry at all: the reporter had no element to
                measure. data-black is written by the watchdog so the sweep can
                report the tiles already known to be stalled. */}
            <video
              ref={ref}
              data-selfview={local ? "1" : undefined}
              data-remotetile={!local && !isScreen ? (label || 'unknown') : undefined}
              data-black={!local && blackTile ? "1" : undefined}
              autoPlay playsInline muted={muted}
              style={{ width: '100%', height: '100%', objectFit: 'cover', transform: (local && !isScreen) ? 'scaleX(-1)' : 'none' }}
            />
            {/* The video is there but showing nothing. Say so ON TOP of it —
                this is the case students actually hit, and previously the
                message was unreachable here because it lived only in the branch
                where no track exists at all.

                SHOWN FOR REMOTE TILES TOO. This used to require `local`, so a
                black tile was announced only on your own video: watching
                somebody ELSE go black — the common case, and the one people
                report — gave a plain black rectangle with no explanation. The
                watchdog above was already detecting it and repairing silently,
                so the viewer had no way to tell a broken tile from a camera
                pointed at a dark room, and no reason to believe anything was
                being done about it.

                The BUTTON stays local-only: onFixVideo republishes your own
                camera, which does nothing for someone else's tile (it is passed
                as undefined for remote participants anyway). A remote viewer
                gets the diagnosis and the reassurance that a retry is running;
                the person who can actually fix it gets the button. */}
            {blackTile && !isScreen && (
              <div style={{
                position: 'absolute', inset: 0, display: 'grid', placeItems: 'center',
                gap: 8, background: 'rgba(0,0,0,0.72)',
              }}>
                <div style={{ fontSize: 12, color: '#facc15', fontWeight: 700, textAlign: 'center', padding: '0 8px' }}>
                  {local ? tr('Your video is not showing') : tr("{v0}'s video is not showing", { v0: label || tr('This student') })}
                </div>
                {local && onFixVideo ? (
                  <button
                    onClick={onFixVideo}
                    style={{
                      background: '#facc15', color: '#111', border: 'none',
                      borderRadius: 'var(--radius-md)', padding: '6px 12px', fontSize: 12,
                      fontWeight: 800, cursor: 'pointer',
                    }}
                  >
                    {tr("🔄 Fix my video")}
                  </button>
                ) : (
                  // Nothing for the viewer to press — the repair is automatic and
                  // viewer-side. Saying so stops the coach chasing a child to
                  // reload mid-lesson for something already being retried.
                  <div style={{ fontSize: 10.5, color: '#e5e7eb', opacity: 0.85 }}>
                    {tr("Reconnecting…")}
                  </div>
                )}
              </div>
            )}
          </>
        )
        : (
          <div style={{ display: 'grid', placeItems: 'center', height: '100%', gap: 8 }}>
            {avatarUrl
              ? <img src={avatarUrl} alt={label} style={{ width: 64, height: 64, borderRadius: 'var(--radius-circle)', objectFit: 'cover', boxShadow: speaking ? '0 0 0 3px #22c55e' : 'none' }} />
              : <AvatarFallback name={label} speaking={speaking} />}
            {camConnecting && (
              <div style={{ fontSize: 11, color: '#facc15', fontWeight: 600 }}>
                {tr("Camera on — connecting…")}
              </div>
            )}
            {/* The same reassurance for your OWN tile. camConnecting is
                remote-only (it reads camPublished, which a local participant
                does not report), so a student watching their own camera come up
                previously saw nothing but a blank tile and a repair button. */}
            {local && settling && !isScreen && (
              <div style={{ fontSize: 11, color: '#facc15', fontWeight: 600 }}>
                {tr("Starting your camera…")}
              </div>
            )}
            {/* Self-repair, on the student's OWN tile only.
                A child cannot be told to "reload the page" — they do not know
                what that means and end up fetching a parent mid-lesson. One
                obvious button they can press themselves republishes the camera
                and fixes a stuck tile without leaving the class.

                NOT while the camera is still coming up. This branch renders
                whenever `track` is null, which includes the first seconds after
                joining — so every student was shown "Fix my video" on arrival,
                when nothing was wrong yet, and it then vanished the moment the
                track appeared. Exactly backwards: present when it is useless,
                gone when it is needed. `settling` hides it for the first few
                seconds so it only appears once the camera has genuinely failed
                to arrive. */}
            {local && onFixVideo && !settling && (
              <button
                onClick={onFixVideo}
                style={{
                  background: '#facc15', color: '#111', border: 'none',
                  borderRadius: 'var(--radius-md)', padding: '6px 12px', fontSize: 12,
                  fontWeight: 800, cursor: 'pointer',
                }}
              >
                {tr("🔄 Fix my video")}
              </button>
            )}
          </div>
        )}
      {/* Audio is NOT rendered here — see the note above. <RemoteAudio/> at page
          level owns playback so it survives any layout change. */}

      {/* Muted badge. A camera-off student is obvious (the tile shows an avatar),
          but a MUTED one looked identical to someone who simply wasn't talking —
          the mic state only appeared in the participants list, which a coach
          isn't looking at while teaching. Same MicIcon the roster uses, so the
          two agree. */}
      {micOff && !isScreen && (
        <div
          title={tr("Microphone off")}
          className="lc-tile-mic"
          style={{
            position: 'absolute', top: 6, right: 6,
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            borderRadius: 'var(--radius-circle)',
            background: 'rgba(0,0,0,0.62)', color: '#f87171',
            boxShadow: '0 1px 4px rgba(0,0,0,0.5)',
          }}
        >
          <MicIcon off size={14} />
        </div>
      )}

      {label && <div className="lc-tile-label" style={{ position: 'absolute', bottom: 6, left: 8, color: '#fff', background: 'rgba(0,0,0,0.5)', borderRadius: 'var(--radius-sm)' }}>{label}</div>}
    </div>
  );
}

function Countdown({ endsAt, onExpire, unlimited }) {
  // Zoom-style: endsAt is null until the first student arrives — the class clock
  // hasn't started, so show a paused indicator instead of counting down from 0.
  //
  // An UNLIMITED class also has endsAt === null, but forever: there is no clock
  // to wait for. Without `unlimited` those two states are indistinguishable and
  // the bar would read "waiting for students" for the whole lesson.
  const hasClock = !!endsAt;
  const [left, setLeft] = useState(() => hasClock ? Math.max(0, new Date(endsAt) - Date.now()) : 0);
  useEffect(() => {
    if (!hasClock) return; // don't tick until the clock has started
    const id = setInterval(() => {
      const ms = Math.max(0, new Date(endsAt) - Date.now());
      setLeft(ms);
      if (ms <= 0) { clearInterval(id); onExpire && onExpire(); }
    }, 1000);
    return () => clearInterval(id);
  }, [endsAt, onExpire, hasClock]);
  if (unlimited) {
    return <span style={{ fontWeight: 700, color: '#94a3b8', fontSize: 13 }}>{tr("∞ no time limit")}</span>;
  }
  if (!hasClock) {
    return <span style={{ fontWeight: 700, color: '#94a3b8', fontSize: 13 }}>{tr("⏸ waiting for students")}</span>;
  }
  const m = Math.floor(left / 60000), sec = Math.floor((left % 60000) / 1000);
  const low = left <= 60000;
  return <span style={{ fontWeight: 800, color: low ? '#ef4444' : '#e2e8f0', fontVariantNumeric: 'tabular-nums' }}>
    {m}:{String(sec).padStart(2, '0')}
  </span>;
}

// Fun animated waiting-room screen — floating chess pieces, a bobbing avatar, a
// live "getting things ready" indicator, and rotating chess tips so kids aren't
// staring at a blank page.
const CHESS_TIPS = [
  // Opening principles
  'Control the center — it gives your pieces more room to move.',
  'Develop your knights and bishops before bringing out the queen.',
  'Castle early to keep your king safe and connect your rooks.',
  'Try not to move the same piece twice in the opening.',
  'A knight on the rim is dim — keep your knights near the center.',
  'Don’t bring your queen out too early — it can get chased around.',
  'Move a few pawns, then get your pieces out — don’t push only pawns.',
  'Every piece wants a job. Get them all into the game.',
  // Good habits
  'Before every move ask: “Is it safe? What is my opponent threatening?”',
  'Always look for checks, captures, and threats — yours and theirs.',
  'When you see a good move, look for a better one.',
  'Never rush. Take your time and think before you move.',
  'If your opponent makes a move, ask “Why did they do that?”',
  'Count your attackers and defenders before you trade.',
  'Don’t leave pieces hanging — a piece with no defender can be taken free.',
  'Play with a plan, not just one move at a time.',
  // Tactics
  'A fork attacks two pieces at once — knights love forking!',
  'A pin stops a piece from moving because something better is behind it.',
  'A skewer is like a pin, but the big piece is in front.',
  'Look for pieces lined up — they might be pinned or skewered.',
  'A discovered attack can be very powerful — move one piece, reveal another.',
  'If you can win material for free, usually take it!',
  // Endgame
  'In the endgame, bring your king out — it becomes a strong piece.',
  'Passed pawns want to run — push them toward promotion.',
  'Rooks belong on open files where they can attack.',
  'When you’re ahead in material, trade pieces — not pawns.',
  'Two rooks or a queen can checkmate a lonely king — practice it!',
  'Keep your rook active behind passed pawns.',
  // Mindset / fun
  'Losing is part of learning — every master lost thousands of games.',
  'Mistakes are okay. Learn one thing from each game.',
  'Have fun! Chess is a game — enjoy the puzzles on the board.',

  // ── Intermediate tips (for stronger kids) ──
  'Doubled pawns can be weak — but they open a file for your rook.',
  'A bishop pair is strong in open positions with room to move.',
  'Trade your bad bishop (stuck behind its own pawns) when you can.',
  'Knights are strong in closed positions; bishops love open ones.',
  'Put your rook on the 7th rank — it attacks pawns and traps the king.',
  'Don’t trade a good piece for a bad one just to “make a move”.',
  'Create a passed pawn and it becomes a long-term winning weapon.',
  'Opposite-colored bishops often make the endgame a draw.',
  'Improve your worst-placed piece — that’s often the best move.',
  'Prophylaxis means stopping your opponent’s plan before your own.',
  'A strong outpost is a square your knight can sit on, safe from pawns.',
  'In king-and-pawn endings, “the opposition” wins key squares.',
  'Overprotect an important central pawn so pieces defend from behind it.',
  'Two weaknesses win: stretch the defense across the board.',
  'Don’t release central tension too early — keep options open.',
  'Rooks belong behind passed pawns — yours to push, theirs to stop.',
  'Calculate forcing lines (checks and captures) to the very end.',
  'A pawn majority on the wing away from the kings can create a passer.',
  'When attacking the king, bring more pieces than the defenders.',
  'Trade pieces when ahead in material; keep pieces when attacking.',
];
const FLOATERS = ['♟', '♞', '♝', '♜', '♛', '♚', '♙', '♘'];

// SAN notation panel with variations, rendered from the shared game tree.
// Clicking a move jumps everyone to it (host/controller drives). Read-only for
// students without control (they just follow the highlight).
function MoveTreeNotation({ tree, path, onJump, canNavigate, height, collapsed, onToggle, width }) {
  const curId = path.length ? path[path.length - 1] : 'root';

  // Render a chain of moves; branch (children[1..]) shown as indented variations.
  const renderLine = (node, basePath, startPly) => {
    const out = [];
    let cur = node;
    let p = basePath;
    let ply = startPly;
    while (cur.children.length > 0) {
      const main = cur.children[0];
      const mainPath = [...p, main.id];
      const moveNo = Math.floor(ply / 2) + 1;
      const white = ply % 2 === 0;
      // Move number label (white: "1.", black after variation: "1...").
      if (white) out.push(<span key={`n${main.id}`} style={nt.num}>{moveNo}.</span>);
      out.push(
        <span key={main.id}
          onClick={() => canNavigate && onJump(mainPath)}
          style={{ ...nt.mv, ...(String(main.id) === String(curId) ? nt.mvOn : {}), cursor: canNavigate ? 'pointer' : 'default' }}
        >{main.san}</span>
      );
      // Sibling variations (children[1..]) branch off the CURRENT node `cur`.
      cur.children.slice(1).forEach((sib, i) => {
        out.push(
          <div key={`v${sib.id}-${i}`} style={nt.variation}>
            ({renderLine({ children: [sib] }, p, ply)})
          </div>
        );
      });
      cur = main; p = mainPath; ply += 1;
    }
    return out;
  };

  const hasMoves = tree && tree.children && tree.children.length > 0;
  return (
    <div style={{ ...nt.wrap, width: collapsed ? 150 : (width || 300), height: collapsed ? 'auto' : (height || 420) }}>
      <div style={{ ...nt.title, cursor: onToggle ? 'pointer' : 'default', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
        onClick={onToggle} title={onToggle ? (collapsed ? tr('Expand moves') : tr('Collapse moves — more room for videos')) : ''}>
        <span>{tr("📝 Moves")}</span>
        {onToggle && <span style={{ fontSize: 13 }}>{collapsed ? '▸' : '▾'}</span>}
      </div>
      {!collapsed && (
        <div style={nt.body}>
          {hasMoves ? renderLine(tree, [], 0, false)
            : <div style={{ color: '#6b7280', fontSize: 12 }}>No moves yet. {canNavigate ? 'Make a move on the board.' : ''}</div>}
        </div>
      )}
    </div>
  );
}
// Endgame family labels for the PREMIUM picker. The free browse index ships its own
// `label` per family; premium picks carry only the raw family key.
const EG_LABEL = {
  pawn: 'Pawn', knight: 'Knight', bishop: 'Bishop', bishop_knight: 'Bishop + Knight',
  rook: 'Rook', queen: 'Queen', queen_rook: 'Queen + Rook', other_mixed: 'Other / mixed',
};

const nt = {
  wrap: { width: 300, flexShrink: 0, maxHeight: '70vh', display: 'flex', flexDirection: 'column',
    background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 'var(--radius-lg)', overflow: 'hidden' },
  title: { flexShrink: 0, padding: '9px 12px', fontSize: 12, fontWeight: 800, color: '#67e8f9', borderBottom: '1px solid rgba(255,255,255,0.06)' },
  // flex:1 + minHeight:0 makes the moves area fill the whole card height and scroll
  // WITHIN it. overflowX:hidden + wordBreak keep moves WRAPPING to new lines and
  // scrolling VERTICALLY only — never widening the card or scrolling sideways.
  body: { flex: 1, minWidth: 0, minHeight: 0, padding: 10, overflowY: 'auto', overflowX: 'hidden',
    lineHeight: 1.9, fontSize: 13.5, wordBreak: 'break-word', overflowWrap: 'anywhere' },
  num: { color: '#6b7280', marginRight: 3, marginLeft: 4, whiteSpace: 'nowrap' },
  // A SAN move is atomic — "O-O", "O-O-O", "Bxc3+" must never break INSIDE the token
  // (the container's overflowWrap:anywhere was splitting "O-O" into "O-" / "O").
  // inline-block + nowrap keeps each move whole; wrapping still happens between moves.
  mv: { color: '#e2e8f0', padding: '1px 5px', borderRadius: 'var(--radius-sm)', marginRight: 2, display: 'inline-block', whiteSpace: 'nowrap' },
  mvOn: { background: 'rgba(6,182,212,0.3)', color: '#fff', fontWeight: 700 },
  variation: { color: '#9ca3af', fontSize: 12, margin: '2px 0 2px 12px', borderLeft: '2px solid rgba(255,255,255,0.1)', paddingLeft: 6 },
};

const MEDALS = ['🥇', '🥈', '🥉'];

function WaitingRoom({ note, user, joinCode }) {
  const [tip, setTip] = useState(0);
  const [board, setBoard] = useState(null); // { top:[], me, totalStudents }
  useEffect(() => {
    // Slow rotation — kids need time to read each tip (9s per tip).
    const id = setInterval(() => setTip(t => (t + 1) % CHESS_TIPS.length), 9000);
    return () => clearInterval(id);
  }, []);
  // Fetch the "star students" leaderboard (host's students by activity XP).
  useEffect(() => {
    if (!joinCode) return;
    let alive = true;
    const load = () => api.get(`/api/coach-live/join/${joinCode}/leaderboard`)
      .then(r => { if (alive) setBoard(r.data); })
      .catch(() => {});
    load();
    const id = setInterval(load, 30000); // refresh while waiting
    return () => { alive = false; clearInterval(id); };
  }, [joinCode]);
  const name = user?.displayName || user?.username || 'there';
  const avatar = user?.profilePhotoUrl;

  return (
    <div style={wr.wrap}>
      <style>{`
        @keyframes wrFloat { 0%{transform:translateY(0) rotate(0)} 50%{transform:translateY(-26px) rotate(8deg)} 100%{transform:translateY(0) rotate(0)} }
        @keyframes wrBob   { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-10px)} }
        @keyframes wrPulse { 0%{box-shadow:0 0 0 0 rgba(16,185,129,0.45)} 70%{box-shadow:0 0 0 22px rgba(16,185,129,0)} 100%{box-shadow:0 0 0 0 rgba(16,185,129,0)} }
        @keyframes wrDot   { 0%,80%,100%{opacity:.2;transform:translateY(0)} 40%{opacity:1;transform:translateY(-5px)} }
        @keyframes wrFade  { from{opacity:0;transform:translateY(6px)} to{opacity:1;transform:translateY(0)} }
        @keyframes wrShine { 0%{background-position:-200% 0} 100%{background-position:200% 0} }
      `}</style>

      {/* Floating chess pieces in the background */}
      <div style={wr.floaters} aria-hidden>
        {FLOATERS.map((p, i) => {
          // Alternate teal/green tints so pieces are clearly visible (not near-invisible).
          const tint = ['rgba(103,232,249,0.28)', 'rgba(52,211,153,0.26)', 'rgba(255,255,255,0.20)'][i % 3];
          return (
            <span key={i} style={{
              position: 'absolute',
              left: `${(i * 12 + 6) % 92}%`,
              top: `${(i * 27 + 10) % 80}%`,
              fontSize: 40 + (i % 3) * 18,
              color: tint,
              textShadow: '0 2px 12px rgba(16,185,129,0.25)',
              animation: `wrFloat ${5 + (i % 4)}s ease-in-out ${i * 0.4}s infinite`,
            }}>{p}</span>
          );
        })}
      </div>

      <div style={wr.row}>
        {/* Main waiting card */}
        <div style={wr.card}>
          {/* Bobbing avatar with a pulsing ring */}
          <div style={{ animation: 'wrBob 3s ease-in-out infinite', marginBottom: 18 }}>
            <div style={{ ...wr.avatarRing, animation: 'wrPulse 2.4s infinite' }}>
              {avatar
                ? <img src={avatar} alt="" style={{ width: 76, height: 76, borderRadius: 'var(--radius-circle)', objectFit: 'cover' }} />
                : <img src="/logo.png" alt={tr("Chess Nexus")} style={{ width: 60, height: 60, objectFit: 'contain' }} />}
            </div>
          </div>

          {/* Live status pill — makes the "you're in the lobby" state explicit (Zoom-style). */}
          <div style={wr.statusPill}>
            <span style={wr.statusDot} />{tr("Waiting to be admitted")}
          </div>

          <h1 style={wr.hi}>{tr("Hi")} {name}! 👋</h1>
          <p style={wr.sub}>{note || 'Your coach will let you in any moment now.'}</p>

          {/* Animated "getting ready" dots */}
          <div style={{ display: 'flex', gap: 7, margin: '18px 0 6px', justifyContent: 'center' }}>
            {[0, 1, 2].map(i => (
              <span key={i} style={{ width: 10, height: 10, borderRadius: 'var(--radius-circle)', background: '#10b981', animation: `wrDot 1.4s ${i * 0.2}s infinite` }} />
            ))}
          </div>

          {/* Rotating chess tip */}
          <div style={wr.tipBox}>
            <div style={wr.tipLabel}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" style={{ display: 'inline-block', verticalAlign: '-2px', marginRight: 5 }}>
                <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.2 1 2.5h6c0-1.3.3-1.8 1-2.5A6 6 0 0 0 12 3Z" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {tr("While you wait")}
            </div>
            <div key={tip} style={{ ...wr.tipText, animation: 'wrFade 1.2s ease' }}>{CHESS_TIPS[tip]}</div>
          </div>
        </div>

        {/* Star students leaderboard — SIDE panel (right of the card, wraps below on mobile). */}
        {board && board.top && board.top.length > 0 && (
          <div style={wr.lbBox}>
            <div style={wr.lbTitle}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" style={{ display: 'inline-block', verticalAlign: '-3px', marginRight: 6 }}>
                <path d="M7 4h10v3a5 5 0 0 1-10 0V4ZM7 6H4.5A2.5 2.5 0 0 0 7 10.5M17 6h2.5A2.5 2.5 0 0 1 17 10.5M9.5 14.5h5M12 12v2.5M8 20h8M10 17h4v3h-4z" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {tr("Star Students")}
            </div>
            {board.top.map(r => (
              <div key={r.id} style={{ ...wr.lbRow, ...(r.isMe ? wr.lbMe : {}) }}>
                <span style={wr.lbRank}>{r.rank <= 3 ? MEDALS[r.rank - 1] : r.rank}</span>
                {r.avatar
                  ? <img src={r.avatar} alt="" style={wr.lbAvatar} />
                  : <span style={{ ...wr.lbAvatar, ...wr.lbAvatarFallback }}>{(r.name || '?').charAt(0).toUpperCase()}</span>}
                <span style={wr.lbName}>{r.name}{r.isMe ? ' (you)' : ''}</span>
                <span style={wr.lbXp}>{r.xp} {tr("XP")}</span>
              </div>
            ))}
            {board.me && (
              <>
                <div style={wr.lbDots}>⋯</div>
                <div style={{ ...wr.lbRow, ...wr.lbMe }}>
                  <span style={wr.lbRank}>{board.me.rank}</span>
                  {board.me.avatar
                    ? <img src={board.me.avatar} alt="" style={wr.lbAvatar} />
                    : <span style={{ ...wr.lbAvatar, ...wr.lbAvatarFallback }}>{(board.me.name || '?').charAt(0).toUpperCase()}</span>}
                  <span style={wr.lbName}>{board.me.name} {tr("(you)")}</span>
                  <span style={wr.lbXp}>{board.me.xp} {tr("XP")}</span>
                </div>
              </>
            )}
            <div style={wr.lbHint}>Play games, solve puzzles & finish assignments to climb! 🚀</div>
          </div>
        )}
      </div>
    </div>
  );
}

const wr = {
  wrap: { position: 'relative', minHeight: '100vh', overflow: 'hidden', display: 'grid', placeItems: 'center',
    background: 'radial-gradient(1100px 560px at 15% -10%, rgba(6,182,212,0.12), transparent 60%), radial-gradient(1000px 560px at 85% 0%, rgba(16,185,129,0.12), transparent 60%), #0b0f14',
    color: '#eef2f6', fontFamily: "'Poppins',sans-serif" },
  statusPill: { display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 4, padding: '5px 13px', borderRadius: 'var(--radius-pill)',
    fontSize: 11.5, fontWeight: 700, letterSpacing: '0.03em', textTransform: 'uppercase',
    color: '#6ee7b7', background: 'rgba(16,185,129,0.10)', border: '1px solid rgba(52,211,153,0.28)' },
  statusDot: { width: 7, height: 7, borderRadius: 'var(--radius-circle)', background: '#10b981', animation: tr('wrDot 1.4s infinite') },
  floaters: { position: 'absolute', inset: 0, pointerEvents: 'none' },
  // Card + leaderboard sit side by side (wrap to stacked on narrow screens).
  row: { position: 'relative', zIndex: 1, display: 'flex', gap: 16, alignItems: 'stretch',
    justifyContent: 'center', flexWrap: 'wrap', width: '94%', maxWidth: 860, maxHeight: '94vh' },
  card: { flex: '1 1 380px', textAlign: 'center', padding: '30px 26px', maxWidth: 480,
    background: 'rgba(18,26,38,0.7)', border: '1px solid rgba(16,185,129,0.22)', borderRadius: 'var(--radius-2xl)',
    backdropFilter: 'blur(10px)', boxShadow: '0 24px 70px -30px rgba(0,0,0,0.8)' },
  avatarRing: { width: 92, height: 92, margin: '0 auto', borderRadius: 'var(--radius-circle)', display: 'grid', placeItems: 'center',
    background: 'linear-gradient(135deg, rgba(6,182,212,0.25), rgba(16,185,129,0.25))', border: '2px solid rgba(16,185,129,0.5)' },
  hi: { margin: '0 0 6px', fontSize: 26, fontWeight: 800,
    background: 'linear-gradient(90deg,#67e8f9,#34d399,#67e8f9)', backgroundSize: '200% auto',
    WebkitBackgroundClip: 'text', backgroundClip: 'text', WebkitTextFillColor: 'transparent',
    animation: 'wrShine 4s linear infinite' },
  sub: { margin: 0, color: '#9fb4c4', fontSize: 14.5, lineHeight: 1.6 },
  tipBox: { marginTop: 16, padding: '14px 16px', borderRadius: 'var(--radius-lg)', background: 'rgba(6,182,212,0.08)',
    border: '1px solid rgba(6,182,212,0.2)', textAlign: 'left' },
  tipLabel: { display: 'flex', alignItems: 'center', fontSize: 11, fontWeight: 800, letterSpacing: 1, color: '#67e8f9', marginBottom: 6, textTransform: 'uppercase' },
  tipText: { fontSize: 14, color: '#e2e8f0', lineHeight: 1.5, minHeight: 42 },
  // Leaderboard — side panel
  lbBox: { flex: '1 1 300px', maxWidth: 360, alignSelf: 'stretch', overflowY: 'auto',
    padding: '18px 16px 14px', borderRadius: 'var(--radius-xl)', background: 'rgba(245,158,11,0.06)',
    border: '1px solid rgba(245,158,11,0.22)', textAlign: 'left', backdropFilter: 'blur(10px)' },
  lbTitle: { display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 800, color: '#fcd34d', marginBottom: 14, textAlign: 'center' },
  lbRow: { display: 'flex', alignItems: 'center', gap: 9, padding: '6px 8px', borderRadius: 'var(--radius-md)' },
  lbMe: { background: 'rgba(16,185,129,0.14)', border: '1px solid rgba(16,185,129,0.3)' },
  lbRank: { width: 22, textAlign: 'center', fontWeight: 800, fontSize: 14, color: '#e2e8f0', flexShrink: 0 },
  lbAvatar: { width: 28, height: 28, borderRadius: 'var(--radius-circle)', objectFit: 'cover', flexShrink: 0 },
  lbAvatarFallback: { background: 'linear-gradient(135deg,#06b6d4,#10b981)', color: '#04211d', display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 800 },
  lbName: { flex: 1, fontSize: 13.5, color: '#e2e8f0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  lbXp: { fontSize: 12.5, fontWeight: 800, color: '#34d399', flexShrink: 0 },
  lbDots: { textAlign: 'center', color: '#6b7280', fontSize: 16, lineHeight: 1 },
  lbHint: { marginTop: 8, fontSize: 11.5, color: '#9fb4c4', textAlign: 'center' },
};

// mm:ss for a clock in seconds. Under 20s shows a tenths-free red-ready value.
function fmtClock(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

// A small clock row above/below a board (white + black, side-to-move highlighted).
function ClockRow({ game, hasClock }) {
  if (!hasClock) return null;
  const turn = game.turn || 'white';
  const pill = (color) => (
    <span style={{
      fontVariantNumeric: 'tabular-nums', fontWeight: 800, fontSize: 14,
      padding: '3px 10px', borderRadius: 'var(--radius-md)', minWidth: 62, textAlign: 'center',
      background: color === 'white' ? '#f1f5f9' : '#1f2937',
      color: color === 'white' ? '#0f172a' : '#e2e8f0',
      border: game.status === 'active' && turn === color ? '2px solid #22c55e' : '2px solid transparent',
      opacity: game.status === 'active' && turn === color ? 1 : 0.75,
    }}>{fmtClock(game.clocks?.[color])}</span>
  );
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, width: '100%' }}>
      {pill('white')}{pill('black')}
    </div>
  );
}

// The result label for a finished game.
function resultLabel(g) {
  if (g.status !== 'finished') return null;
  if (!g.winnerColor) return `½–½ ${g.result || tr('Draw')}`;
  const name = g.winnerColor === 'white' ? g.white?.name : g.black?.name;
  return tr("{name} won · {result}", { name: name, result: g.result });
}

// Simul boards carry only the student's name (no white/black names), so
// resultLabel() printed " won" with the winner blank. Winner = coach or student.
function simulResultLabel(b, coachColor) {
  if (!b || b.status !== 'finished') return null;
  if (!b.winnerColor) return `½–½ ${b.result || tr('Draw')}`;
  return b.winnerColor === coachColor
    ? tr("Coach won · {result}", { result: b.result })
    : tr("{name} won · {result}", { name: b.studentName, result: b.result });
}

// A Class-vs-Computer board → PGN, so the coach can review a student's engine
// game on the teaching board exactly as they already can with Play-in-class.
// Without this a finished engine game was a dead end: the coach could spotlight
// it, but not step through the moves or branch off to show a better line.
//
// Unlike a Play-in-class game these start from a position the COACH chose, so
// the FEN tag matters — replaying the movetext from the standard start would
// desync immediately (or throw) on an endgame study.
function engineBoardToPgn(board, game) {
  if (!board || !Array.isArray(board.moves) || board.moves.length === 0) return '';
  let movetext = '';
  for (let i = 0; i < board.moves.length; i++) {
    if (i % 2 === 0) movetext += `${i / 2 + 1}. `;
    movetext += `${board.moves[i]} `;
  }
  const studentIsWhite = (game?.studentColor || 'white') !== 'black';
  const student = board.studentName || tr('Student');
  const engine = tr("Computer ({v0})", { v0: game?.skill || 'medium' });
  // result is stored from the STUDENT's point of view ("You won" / "You lost").
  const r = String(board.result || '').toLowerCase();
  const studentWon = r.includes('won') || r.includes('win');
  const studentLost = r.includes('lost') || r.includes('loss');
  const res = board.status !== 'finished' ? '*'
    : studentWon ? (studentIsWhite ? '1-0' : '0-1')
    : studentLost ? (studentIsWhite ? '0-1' : '1-0')
    : '1/2-1/2';

  const startFen = game?.startFen || '';
  const tags =
    `[Event "Class vs Computer"]
` +
    `[Date "${new Date().toISOString().slice(0, 10).replace(/-/g, '.')}"]
` +
    `[White "${studentIsWhite ? student : engine}"]
` +
    `[Black "${studentIsWhite ? engine : student}"]
` +
    `[Result "${res}"]
` +
    (startFen ? `[SetUp "1"]
[FEN "${startFen}"]
` : '') +
    (board.result ? `[Termination "${board.result}"]
` : '') +
    `
`;
  return `${tags}${movetext.trim()} ${res}`;
}

// A Play-in-class game → PGN. Shared by "Review on board" (loads it onto the
// teaching board) and "Copy PGN" (clipboard), so both always agree.
// The PGN result tag uses the standard 1-0 / 0-1 / 1/2-1/2 / * codes.
function classGameToPgn(game) {
  if (!game || !Array.isArray(game.moves) || game.moves.length === 0) return '';
  let movetext = '';
  for (let i = 0; i < game.moves.length; i++) {
    if (i % 2 === 0) movetext += `${i / 2 + 1}. `;
    movetext += `${game.moves[i]} `;
  }
  const res = game.status !== 'finished' ? '*'
    : game.winnerColor === 'white' ? '1-0'
    : game.winnerColor === 'black' ? '0-1'
    : '1/2-1/2';
  const tags =
    `[Event "Play in class"]\n` +
    `[Date "${new Date().toISOString().slice(0, 10).replace(/-/g, '.')}"]\n` +
    `[White "${game.white?.name || tr('White')}"]\n` +
    `[Black "${game.black?.name || tr('Black')}"]\n` +
    `[Result "${res}"]\n` +
    (game.result ? `[Termination "${game.result}"]\n` : '') +
    `\n`;
  return `${tags}${movetext.trim()} ${res}`;
}

// Build the student's result popup from their colour + the game outcome.
// outcome: 'win' | 'loss' | 'draw'. reason is the how (Checkmate/Timeout/…).
function buildGameOverPopup(myColor, result, winnerColor) {
  const reason = result || tr('Game over');
  if (!winnerColor) {
    return { outcome: 'draw', emoji: '🤝', title: tr("It's a draw!"), reason };
  }
  const iWon = winnerColor === myColor;
  return iWon
    ? { outcome: 'win', emoji: '🎉', title: tr('You won!'), reason }
    : { outcome: 'loss', emoji: '😔', title: tr('You lost'), reason };
}

// ── ♟ Play in class (coach): pair the admitted class into games, then watch all
//    boards live in a grid + spotlight one for the spectators. ──
function ClassPlaySection({ participants = [], classGames = [], classSpotlightId, classHasClock, onStartGames, onSpotlight, onEndGames, onReview, playEnded = false }) {
  const admitted = React.useMemo(
    () => (participants || []).filter(p => p.state === 'admitted' && p.studentId)
      .map(p => ({ id: String(p.studentId), name: p.name || p.username || tr('Student') })),
    [participants]
  );
  const [tc, setTc] = useState('5+0');
  // Custom time control (minutes base + increment seconds), used when tc === 'custom'.
  // The backend accepts either a preset key or a { base, increment } object (seconds).
  const [customMin, setCustomMin] = useState(10);
  const [customInc, setCustomInc] = useState(0);
  // Pairings the coach is building: [{whiteId, blackId}] before Start.
  const [pairs, setPairs] = useState([]);
  // After a round ends the finished games are KEPT for review, which used to make
  // this component render the review grid forever — there was no way back to the
  // pairing form, so a coach could never start a second round without ending the
  // whole class. This flag flips the view back to setup on demand; the finished
  // games stay in `classGames` and remain reviewable via "← Back to the games".
  const [setupAgain, setSetupAgain] = useState(false);
  // A genuinely new round arriving (or the games being cleared) retires the flag,
  // so the live grid always wins over a stale setup view.
  React.useEffect(() => {
    if (classGames.some(g => g.status === 'active')) setSetupAgain(false);
  }, [classGames]);
  // Which game's PGN was just copied (shows "✓ Copied" on that card only).
  const [copiedId, setCopiedId] = useState(null);
  const copyGamePgn = async (g) => {
    const pgn = classGameToPgn(g);
    if (!pgn) return;
    const ok = await copyText(pgn);
    if (ok) { setCopiedId(g.id); setTimeout(() => setCopiedId(c => (c === g.id ? null : c)), 1500); }
  };
  const nameOf = (id) => admitted.find(a => a.id === id)?.name || '';
  const usedIds = new Set(pairs.flatMap(p => [p.whiteId, p.blackId]).filter(Boolean));
  const freeStudents = admitted.filter(a => !usedIds.has(a.id));

  const autoPair = () => {
    const next = [];
    for (let i = 0; i + 1 < admitted.length; i += 2) {
      next.push({ whiteId: admitted[i].id, blackId: admitted[i + 1].id });
    }
    setPairs(next);
  };
  const addGame = () => setPairs(p => [...p, { whiteId: '', blackId: '' }]);
  const removeGame = (i) => setPairs(p => p.filter((_, idx) => idx !== i));
  const setSide = (i, side, id) => setPairs(p => p.map((pr, idx) => idx === i ? { ...pr, [side]: id } : pr));

  const start = () => {
    const valid = pairs.filter(p => p.whiteId && p.blackId && p.whiteId !== p.blackId)
      .map(p => ({ whiteId: p.whiteId, whiteName: nameOf(p.whiteId), blackId: p.blackId, blackName: nameOf(p.blackId) }));
    if (valid.length === 0) return;
    // Custom → send { base, increment } in seconds. Clamp to the backend's accepted
    // range (base ≤ 3600 s = 60 min, inc 0–60 s) so the UI never promises more.
    const timeControl = tc === 'custom'
      ? { base: Math.max(1, Math.min(60, Number(customMin) || 10)) * 60, increment: Math.max(0, Math.min(60, Number(customInc) || 0)) }
      : tc;
    onStartGames && onStartGames(timeControl, valid);
  };

  // Live grid once games are running. `setupAgain` lets a coach step back to the
  // pairing form after a round has finished without losing the games for review.
  if (classGames.length > 0 && !setupAgain) {
    return (
      <div style={cg.section}>
        <div style={cg.secHead}>
          <div style={{ fontSize: 15, fontWeight: 800 }}>
            {playEnded ? tr('♟ Games to review') : tr('♟ Games in play')}
            <span style={{ color: '#9ca3af', fontWeight: 600 }}> ({classGames.length})</span>
          </div>
          {!playEnded ? (
            <button style={cg.endBtn} onClick={() => { onEndGames && onEndGames(); setPairs([]); }}>{tr("■ End games")}</button>
          ) : (
            // The whole point of the fix: another round, without ending the class.
            <button style={cg.newRoundBtn} onClick={() => { setPairs([]); setSetupAgain(true); }}>
              {tr("♟ New round")}
            </button>
          )}
        </div>
        <div style={cg.hint}>
          {playEnded
            ? <>{tr("Play is over. Hit")} <b>{tr("🔎 Review on board")}</b> {tr("on any game to walk through it — the whole class follows your board. Want them playing again? Hit")} <b>{tr("♟ New round")}</b> {tr("to re-pair the class.")}</>
            : <>{tr("Click")} <b>{tr("Spotlight")}</b> {tr("on any board — every non-playing student watches that board.")}</>}
        </div>
        <div style={cg.grid}>
          {classGames.map(g => {
            const spot = g.id === classSpotlightId;
            return (
              <div key={g.id} style={{ ...cg.card, ...(spot ? cg.cardSpot : {}) }}>
                <div style={cg.players}>
                  <span title={g.white?.name}>♙ {g.white?.name}</span>
                  <span title={g.black?.name}>{g.black?.name} ♟</span>
                </div>
                <ClockRow game={g} hasClock={classHasClock} />
                <div style={{ margin: '8px 0' }}>
                  <Chessboard position={g.fen} lastMove={g.lastMove} boardWidth={210} draggable={false} />
                </div>
                {g.status === 'finished' && <div style={cg.result}>🏁 {resultLabel(g)}</div>}
                <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
                  {g.status !== 'finished' && (
                    <button style={{ ...cg.spotBtn, ...(spot ? cg.spotBtnOn : {}) }} onClick={() => onSpotlight && onSpotlight(g.id)}>
                      {spot ? tr('★ Spotlighted') : tr('☆ Spotlight')}
                    </button>
                  )}
                  {/* Push this game's moves onto the shared teaching board to analyze
                      it with the class (works for finished OR in-progress games). */}
                  {(g.moves?.length > 0) && (
                    <button style={cg.reviewBtn} onClick={() => onReview && onReview(g)} title={tr("Load this game on the teaching board to analyze")}>
                      {tr("🔎 Review on board")}
                    </button>
                  )}
                  {/* Take the game out of the class — paste into a study, an
                      assignment, or the teaching board later. */}
                  {(g.moves?.length > 0) && (
                    <button
                      style={cg.reviewBtn}
                      onClick={() => copyGamePgn(g)}
                      title={tr("Copy this game's PGN to the clipboard")}
                    >
                      {copiedId === g.id ? '✓ Copied' : '📋 Copy PGN'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Setup UI (no games yet, or the coach stepped back here for another round).
  return (
    <div style={cg.section}>
      <div style={cg.secHead}>
        <div style={{ fontSize: 15, fontWeight: 800 }}>
          {setupAgain ? tr('♟ New round — pair the class again') : tr('♟ Play in class')}
        </div>
        {/* The previous round's games are still held for review; don't strand the
            coach in the setup form if they only wanted to look. */}
        {setupAgain && classGames.length > 0 && (
          <button style={cg.backBtn} onClick={() => setSetupAgain(false)}>{tr("← Back to the games")}</button>
        )}
      </div>
      {admitted.length < 2 ? (
        <div style={as.empty}>{tr("Admit at least 2 students to start games. Currently admitted:")} {admitted.length}.</div>
      ) : (
        <>
          <div style={cg.hint}>Pair students into games — the whole class can play at once. Each plays their own board; you watch them all.</div>
          <div style={cg.controls}>
            <label style={cg.lbl}>{tr("Time")}
              <select value={tc} onChange={e => setTc(e.target.value)} style={cg.select}>
                <option value="3+2">3 + 2</option>
                <option value="5+0">5 + 0</option>
                <option value="10+0">10 + 0</option>
                <option value="15+10">15 + 10</option>
                <option value="none">{tr("No clock")}</option>
                <option value="custom">{tr("Custom…")}</option>
              </select>
            </label>
            {tc === 'custom' && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#cbd5e1' }}>
                <input type="number" min={1} max={60} value={customMin}
                  onChange={e => setCustomMin(e.target.value)} style={{ ...cg.select, width: 58 }} /> min
                <span style={{ color: '#6b7280' }}>+</span>
                <input type="number" min={0} max={60} value={customInc}
                  onChange={e => setCustomInc(e.target.value)} style={{ ...cg.select, width: 58 }} /> sec
              </span>
            )}
            <button style={cg.ghostBtn} onClick={autoPair}>{tr("⚡ Auto-pair all")}</button>
            <button style={cg.ghostBtn} onClick={addGame}>{tr("＋ Add game")}</button>
          </div>
          {pairs.length === 0 ? (
            <div style={{ ...as.empty, marginTop: 8 }}>{tr("No games yet — click")} <b>{tr("Auto-pair all")}</b> {tr("or")} <b>{tr("Add game")}</b>.</div>
          ) : (
            <div style={cg.pairList}>
              {pairs.map((p, i) => (
                <div key={i} style={cg.pairRow}>
                  <span style={cg.pairNo}>{tr("Game")} {i + 1}</span>
                  <select value={p.whiteId} onChange={e => setSide(i, 'whiteId', e.target.value)} style={cg.select}>
                    <option value="">{tr("♙ White…")}</option>
                    {admitted.filter(a => a.id === p.whiteId || !usedIds.has(a.id)).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                  <span style={{ color: '#9ca3af' }}>{tr("vs")}</span>
                  <select value={p.blackId} onChange={e => setSide(i, 'blackId', e.target.value)} style={cg.select}>
                    <option value="">{tr("♟ Black…")}</option>
                    {admitted.filter(a => a.id === p.blackId || !usedIds.has(a.id)).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                  <button style={cg.rmBtn} title={tr("Remove game")} onClick={() => removeGame(i)}>✕</button>
                </div>
              ))}
            </div>
          )}
          {freeStudents.length > 0 && (
            <div style={cg.free}>{tr("Not yet paired:")} {freeStudents.map(a => a.name).join(', ')}</div>
          )}
          <button style={cg.startBtn} onClick={start} disabled={pairs.every(p => !(p.whiteId && p.blackId && p.whiteId !== p.blackId))}>
            {tr("▶ Start games")}
          </button>
        </>
      )}
    </div>
  );
}

// A big Lichess-style clock for one player: name + large mono time, side-to-move lit.
function PlayerClock({ name, color, game, hasClock, active }) {
  const time = game.clocks?.[color];
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
      padding: '8px 14px', borderRadius: 'var(--radius-md)', width: '100%', boxSizing: 'border-box',
      background: active ? 'rgba(34,197,94,0.12)' : 'rgba(255,255,255,0.04)',
      border: active ? '1px solid rgba(34,197,94,0.5)' : '1px solid rgba(255,255,255,0.08)',
    }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 700, color: '#e2e8f0', minWidth: 0 }}>
        <span style={{ width: 12, height: 12, borderRadius: 3, flex: '0 0 auto',
          background: color === 'white' ? '#f1f5f9' : '#111827', border: '1px solid rgba(255,255,255,0.3)' }} />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
      </span>
      {hasClock && (
        <span style={{ fontVariantNumeric: 'tabular-nums', fontSize: 26, fontWeight: 800, letterSpacing: 1,
          color: active ? '#6ee7b7' : '#cbd5e1' }}>{fmtClock(time)}</span>
      )}
    </div>
  );
}

// Move notation as numbered pairs (1. e4 e5  2. Nf3 …), from the SAN move list.
// Optional: viewPly (1-based ply currently shown) highlights that move, and onJump(ply)
// lets clicking a move step the board to that position.
function MoveNotation({ moves = [], viewPly, onJump }) {
  const rows = [];
  for (let i = 0; i < moves.length; i += 2) {
    rows.push({ n: i / 2 + 1, wPly: i + 1, bPly: i + 2, w: moves[i], b: moves[i + 1] });
  }
  const cell = (san, ply) => {
    if (!san) return <span style={{ flex: 1 }} />;
    const on = viewPly === ply;
    return (
      <span onClick={onJump ? () => onJump(ply) : undefined}
        style={{ flex: 1, color: on ? '#fff' : '#e2e8f0', fontWeight: 600, cursor: onJump ? 'pointer' : 'default',
          borderRadius: 'var(--radius-sm)', padding: '0 5px', background: on ? 'rgba(6,182,212,0.35)' : 'transparent',
          display: 'inline-block', whiteSpace: 'nowrap' }}>{san}</span>
    );
  };
  return (
    <div style={{ flex: 1, minHeight: 120, maxHeight: 300, overflowY: 'auto', width: '100%',
      background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 'var(--radius-md)', padding: '8px 6px' }}>
      {rows.length === 0
        ? <div style={{ color: '#6b7280', fontSize: 13, textAlign: 'center', padding: '20px 0' }}>{tr("No moves yet")}</div>
        : rows.map(r => (
          <div key={r.n} style={{ display: 'flex', fontSize: 14, fontVariantNumeric: 'tabular-nums', lineHeight: 1.7 }}>
            <span style={{ width: 34, color: '#6b7280', textAlign: 'right', paddingRight: 8 }}>{r.n}.</span>
            {cell(r.w, r.wPly)}
            {cell(r.b, r.bPly)}
          </div>
        ))}
    </div>
  );
}

// Move navigation for a live board driven by a SAN move list. Reconstructs the FEN
// at any ply by replaying moves (no per-ply data needed from the server). While the
// viewer is at the latest ply, new live moves keep it live; if they step back to
// review, live moves DON'T yank them forward (identity of `moves` change is tracked).
function useMoveNav(moves, liveFen) {
  const total = moves.length;
  const [ply, setPly] = React.useState(total);       // 1-based; == total means "live"
  const atLiveRef = React.useRef(true);
  React.useEffect(() => {
    // A new move arrived. If the viewer was watching the latest position, follow it;
    // otherwise leave them where they were reviewing.
    if (atLiveRef.current) setPly(total);
    else setPly(p => Math.min(p, total)); // clamp if moves somehow shrank
  }, [total]);
  const setPlyClamped = (p) => {
    const np = Math.max(0, Math.min(total, p));
    atLiveRef.current = np >= total;
    setPly(np);
  };
  const atLive = ply >= total;
  // FEN at `ply`: replay the first `ply` SAN moves. At live ply, prefer the server's
  // authoritative fen (handles the very last position exactly).
  const fen = React.useMemo(() => {
    if (atLive && liveFen) return liveFen;
    try {
      const c = new Chess();
      for (let i = 0; i < ply; i++) c.move(moves[i]);
      return c.fen();
    } catch { return liveFen || undefined; }
  }, [ply, moves, liveFen, atLive]);
  return {
    ply, fen, atLive, total,
    first: () => setPlyClamped(0),
    prev: () => setPlyClamped(ply - 1),
    next: () => setPlyClamped(ply + 1),
    last: () => setPlyClamped(total),
    jumpTo: (p) => setPlyClamped(p),
  };
}

// Prev/next/first/last board controls (Lichess-style).
function NavControls({ nav }) {
  const btn = (label, onClick, disabled, title) => (
    <button onClick={onClick} disabled={disabled} title={title}
      style={{ padding: '5px 10px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.14)',
        background: disabled ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.06)',
        color: disabled ? '#4b5563' : '#e2e8f0', cursor: disabled ? 'default' : 'pointer', fontSize: 14, fontWeight: 700 }}>
      {label}
    </button>
  );
  return (
    <div style={{ display: 'flex', gap: 6, justifyContent: 'center', alignItems: 'center' }}>
      {btn('⏮', nav.first, nav.ply === 0, 'Start')}
      {btn('◀', nav.prev, nav.ply === 0, 'Back')}
      {btn('▶', nav.next, nav.atLive, 'Forward')}
      {btn('⏭', nav.last, nav.atLive, 'Latest')}
      {!nav.atLive && <span style={{ fontSize: 11, color: '#fcd34d', fontWeight: 700 }}>reviewing</span>}
    </div>
  );
}

// ── Student stage: play your own board, or watch the coach's spotlighted board.
//    Lichess-style: board LEFT, [clock · notation · clock + names] MIDDLE. Videos
//    are shown by the class's right rail (railHasThumbs includes games). ──
function ClassGameStudentStage({ myGame, myColor, spotlightGame, hasClock, boardWidth, onMove, onResign,
                                finishedMyGame = false, watchableGames = [], onWatch }) {
  const game = myGame || spotlightGame;
  const nav = useMoveNav(game?.moves || [], game?.fen); // hook before any early return
  if (!game) return <div style={as.empty}>{tr("Waiting for the coach to start a game…")}</div>;
  const iAmPlayer = !!myGame;
  // Only move on the LIVE position (not while reviewing) and on my turn.
  const myTurn = iAmPlayer && game.status === 'active' && game.turn === myColor && nav.atLive;
  const onDrop = (from, to, promotion) => {
    if (!myTurn) return false;
    onMove && onMove(game.id, from, to, promotion);
    return true; // optimistic; server broadcast is authoritative and will correct
  };
  // Orientation: a player sees from their own side; a spectator from White.
  const orient = iAmPlayer ? myColor : 'white';
  // "Top" player is the opponent (or Black for a spectator); "bottom" is me/White.
  const topColor = orient === 'white' ? 'black' : 'white';
  const botColor = orient === 'white' ? 'white' : 'black';
  const nameOf = (c) => c === 'white' ? game.white?.name : game.black?.name;
  const bw = Math.min(boardWidth, 520);
  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap', width: '100%', justifyContent: 'center' }}>
      {/* LEFT — the board (shows the position at the currently-viewed ply) */}
      <div style={{ flex: '0 0 auto' }}>
        <Chessboard
          position={nav.fen}
          lastMove={nav.atLive ? game.lastMove : undefined}
          boardWidth={bw}
          draggable={myTurn}
          onDrop={iAmPlayer ? onDrop : undefined}
          orientation={orient}
        />
      </div>

      {/* MIDDLE — top clock, notation, nav, bottom clock + names + status */}
      <div style={{ flex: '1 1 240px', minWidth: 240, maxWidth: 340, display: 'flex', flexDirection: 'column', gap: 8, alignSelf: 'stretch' }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: '#9ca3af' }}>
          {iAmPlayer ? tr('♟ Your game') : tr("👀 Watching {name} vs {v1}", { name: game.white?.name, v1: game.black?.name })}
        </div>
        <PlayerClock name={nameOf(topColor)} color={topColor} game={game} hasClock={hasClock}
          active={game.status === 'active' && game.turn === topColor} />
        <MoveNotation moves={game.moves} viewPly={nav.ply} onJump={nav.jumpTo} />
        <NavControls nav={nav} />
        <PlayerClock name={nameOf(botColor)} color={botColor} game={game} hasClock={hasClock}
          active={game.status === 'active' && game.turn === botColor} />
        {game.status === 'finished'
          ? <div style={cg.result}>🏁 {resultLabel(game)}</div>
          : iAmPlayer
            ? <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
                <span style={{ color: myTurn ? '#6ee7b7' : '#9ca3af', fontSize: 13, fontWeight: 700 }}>
                  {game.turn === myColor ? (nav.atLive ? 'Your move' : 'Reviewing — go to Latest to move') : 'Waiting for opponent…'}
                </span>
                <button style={cg.rmBtn2} onClick={() => onResign && onResign(game.id)}>{tr("Resign")}</button>
              </div>
            : <div style={{ color: '#9ca3af', fontSize: 13 }}>
                {finishedMyGame
                  ? 'Your game is done — watching a classmate until everyone finishes.'
                  : 'Your coach chooses which game everyone watches.'}
              </div>}
        {/* Finished early and more than one game is still running → let me choose
            which to follow, instead of being stuck on whatever is first. */}
        {!iAmPlayer && finishedMyGame && watchableGames.length > 1 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {watchableGames.map(g => (
              <button
                key={g.id}
                style={{ ...cg.rmBtn2, ...(g.id === game.id ? { borderColor: '#06b6d4', color: '#67e8f9' } : {}) }}
                onClick={() => onWatch && onWatch(g.id)}
                title={tr("Watch {name} vs {v1}", { name: g.white?.name, v1: g.black?.name })}
              >
                {g.white?.name} v {g.black?.name}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── SIMUL — coach's play surface: one big active board + a strip of small boards
//    below. Click any small board to swap it into the big one (Lichess-style). ──
function SimulCoachStage({ simul, activeBoard, boardWidth, onMove, onFocus, onEnd }) {
  // Move nav for the CURRENTLY-focused board (notation of the active chessboard).
  const nav = useMoveNav(activeBoard?.moves || [], activeBoard?.fen);
  if (!simul || !activeBoard) return <div style={as.empty}>{tr("Starting the simul…")}</div>;
  const coachColor = simul.coachColor;
  // Move only on the live position + coach's turn (not while reviewing history).
  const coachTurn = activeBoard.status === 'active' && activeBoard.turn === coachColor && nav.atLive;
  const onDrop = (from, to, promotion) => {
    if (!coachTurn) return false;
    onMove && onMove(activeBoard.id, from, to, promotion);
    return true;
  };
  const boards = simul.boards || [];
  const waiting = boards.filter(b => b.status === 'active' && b.turn === coachColor).length;
  const big = Math.min(boardWidth, 480);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: '#e2e8f0' }}>
          {tr("♟ Simul — you play")} <b style={{ color: '#67e8f9' }}>{coachColor}</b> {tr("· vs")} {activeBoard.studentName}
        </div>
        <button style={cg.endBtn} onClick={() => onEnd && onEnd()}>{tr("■ End simul")}</button>
      </div>
      {waiting > 0 && (
        <div style={{ fontSize: 12.5, color: '#fcd34d' }}>{waiting} {tr("board")}{waiting === 1 ? '' : 's'} {tr("waiting for your move — click one below to play it.")}</div>
      )}
      {/* Big active board LEFT + notation/nav on the RIGHT (of the board). */}
      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap', justifyContent: 'center', width: '100%' }}>
        <div style={{ flex: '0 0 auto' }}>
          <Chessboard position={nav.fen} lastMove={nav.atLive ? activeBoard.lastMove : undefined} boardWidth={big}
            draggable={coachTurn} onDrop={onDrop} orientation={coachColor} />
        </div>
        <div style={{ flex: '1 1 220px', minWidth: 220, maxWidth: 320, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#9ca3af' }}>{tr("vs")} {activeBoard.studentName}</div>
          <MoveNotation moves={activeBoard.moves} viewPly={nav.ply} onJump={nav.jumpTo} />
          <NavControls nav={nav} />
          <div style={{ textAlign: 'center', fontSize: 13, fontWeight: 700,
            color: activeBoard.status === 'finished' ? '#6ee7b7' : coachTurn ? '#6ee7b7' : '#9ca3af' }}>
            {activeBoard.status === 'finished' ? `🏁 ${simulResultLabel(activeBoard, coachColor)}`
              : activeBoard.turn === coachColor ? (nav.atLive ? 'Your move' : 'Reviewing — go to Latest to move')
              : tr("{studentName} to move", { studentName: activeBoard.studentName })}
          </div>
        </div>
      </div>
      {/* Strip of small boards — click to swap into the big one. */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', width: '100%', paddingTop: 6 }}>
        {boards.map(b => {
          const isActive = b.id === activeBoard.id;
          const yourTurn = b.status === 'active' && b.turn === coachColor;
          return (
            <button key={b.id} onClick={() => onFocus && onFocus(b.id)} title={tr("Play {studentName}", { studentName: b.studentName })}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', position: 'relative' }}>
              <div style={{ borderRadius: 'var(--radius-sm)', padding: 2, border: isActive ? '2px solid #22c55e' : '2px solid transparent',
                boxShadow: isActive ? '0 0 0 2px rgba(34,197,94,0.25)' : 'none' }}>
                <Chessboard position={b.fen} lastMove={b.lastMove} boardWidth={104} draggable={false} orientation={coachColor} />
              </div>
              <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 2, maxWidth: 108, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {b.status === 'finished' ? '🏁 ' : yourTurn ? '🟢 ' : ''}{b.studentName}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── SIMUL — student's view (Play-in-class layout): board LEFT, [players · notation ·
//    nav · status] MIDDLE. Videos come from the class right rail. Play your own board,
//    or (if you didn't join) watch the coach's active board. Untimed → no clocks. ──
//
// FINISHED? WATCH THE OTHERS (2026-12-04). A student whose own game is over used to
// stay stuck on that finished board until every other game ended. Now, once their
// game is over (or if they never joined), a strip of every simul board shows under
// the board: by default they follow the coach's current board, and they can click
// any classmate's board — or "My game" to review their own. While their own game is
// still running they see only it, so nothing distracts them. Every board already
// reaches every student (simul:state / simul:board go to the whole room).
function SimulStudentStage({ myBoard, myColor, activeBoard, boards = [], boardWidth, onMove, onResign }) {
  // null = follow the coach's active board; 'mine' = my own game; else a board id.
  const [watchId, setWatchId] = React.useState(null);
  const myGameLive = !!myBoard && myBoard.status !== 'finished';
  const canBrowse = !myGameLive && boards.length > 0;

  let board;
  if (myGameLive) board = myBoard;
  else if (watchId === 'mine' && myBoard) board = myBoard;
  else if (watchId && watchId !== 'mine') board = boards.find(b => b.id === watchId) || activeBoard;
  else board = activeBoard || myBoard;
  if (!board) return <div style={as.empty}>{tr("Waiting for the coach's simul…")}</div>;

  const viewingMine = !!myBoard && board.id === myBoard.id;
  // key = board id → switching boards gives fresh move navigation (starts at live).
  const view = (
    <SimulStudentBoard key={board.id} board={board} iAmPlayer={viewingMine} myColor={myColor}
      boardWidth={boardWidth} onMove={onMove} onResign={onResign} />
  );
  if (!canBrowse) return view;

  const following = watchId === null;
  const chip = (on) => ({
    padding: '6px 12px', borderRadius: 999, fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
    border: on ? '1px solid #22c55e' : '1px solid rgba(255,255,255,0.15)',
    background: on ? 'rgba(34,197,94,0.15)' : 'rgba(255,255,255,0.04)',
    color: on ? '#86efac' : '#cbd5e1',
  });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, width: '100%' }}>
      {view}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', paddingTop: 4 }}>
        <span style={{ fontSize: 13, color: '#9ca3af', fontWeight: 700 }}>{tr("👀 Watch other games:")}</span>
        <button type="button" style={chip(following)} onClick={() => setWatchId(null)}>{tr("Follow my coach")}</button>
        {myBoard && <button type="button" style={chip(watchId === 'mine')} onClick={() => setWatchId('mine')}>{tr("My game")}</button>}
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', width: '100%' }}>
        {boards.filter(b => !myBoard || b.id !== myBoard.id).map(b => {
          const on = board.id === b.id && !viewingMine;
          return (
            <button key={b.id} type="button" onClick={() => setWatchId(b.id)} title={tr("Watch {studentName}", { studentName: b.studentName })}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
              <div style={{ borderRadius: 'var(--radius-sm)', padding: 2, border: on ? '2px solid #22c55e' : '2px solid transparent',
                boxShadow: on ? '0 0 0 2px rgba(34,197,94,0.25)' : 'none' }}>
                <Chessboard position={b.fen} lastMove={b.lastMove} boardWidth={104} draggable={false} orientation={myColor} />
              </div>
              <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 2, maxWidth: 108, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {b.status === 'finished' ? '🏁 ' : ''}{b.studentName}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// One simul board for a student: their own (playable while live) or a classmate's (watch only).
function SimulStudentBoard({ board, iAmPlayer, myColor, boardWidth, onMove, onResign }) {
  const nav = useMoveNav(board?.moves || [], board?.fen);
  // Can only move on the LIVE position (not while reviewing history) and on my turn.
  const myTurn = iAmPlayer && board.status === 'active' && board.turn === myColor && nav.atLive;
  const bw = Math.min(boardWidth, 520);
  const orient = myColor || 'white';
  const onDrop = (from, to, promotion) => {
    if (!myTurn) return false;
    onMove && onMove(board.id, from, to, promotion);
    return true;
  };
  const topName = orient === 'white' ? board.black?.studentName : board.white?.studentName;
  // In a simul the opponent is always "the coach" for a player; for a spectator show the student's name.
  const oppLabel = iAmPlayer ? tr('your coach') : board.studentName;
  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap', width: '100%', justifyContent: 'center' }}>
      {/* LEFT — the board */}
      <div style={{ flex: '0 0 auto' }}>
        <Chessboard position={nav.fen} lastMove={nav.atLive ? board.lastMove : undefined} boardWidth={bw}
          draggable={myTurn} onDrop={iAmPlayer ? onDrop : undefined} orientation={orient} />
      </div>
      {/* MIDDLE — you vs coach, notation, nav, status */}
      <div style={{ flex: '1 1 240px', minWidth: 240, maxWidth: 340, display: 'flex', flexDirection: 'column', gap: 8, alignSelf: 'stretch' }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: '#e2e8f0' }}>
          {iAmPlayer
            ? <>{tr("♟ You are")} <b style={{ color: myColor === 'white' ? '#f1f5f9' : '#93c5fd' }}>{myColor}</b> {tr("vs your coach")}</>
            : <>{tr("👀 Watching the coach play {studentName}", { studentName: board.studentName })}</>}
        </div>
        <MoveNotation moves={board.moves} viewPly={nav.ply} onJump={nav.jumpTo} />
        <NavControls nav={nav} />
        {board.status === 'finished'
          ? <div style={cg.result}>🏁 {simulResultLabel(board, myColor === 'white' ? 'black' : 'white')}</div>
          : iAmPlayer
            ? <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
                <span style={{ color: myTurn ? '#6ee7b7' : '#9ca3af', fontSize: 13, fontWeight: 700 }}>
                  {board.turn === myColor ? (nav.atLive ? 'Your move' : 'Reviewing — go to Latest to move') : 'Waiting for your coach…'}
                </span>
                <button style={cg.rmBtn2} onClick={() => onResign && onResign(board.id)}>{tr("Resign")}</button>
              </div>
            : null}
      </div>
    </div>
  );
}

// ── SIMUL setup (coach): create a simul + lobby, shown in Activities below tournaments. ──
function SimulSetupSection({ participants = [], simul, onCreate, onStart, onEnd }) {
  const [color, setColor] = useState('white');
  const admitted = (participants || []).filter(p => p.state === 'admitted' && p.studentId)
    .map(p => ({ id: String(p.studentId), name: p.name || p.username || tr('Student') }));
  const status = simul?.status;

  // Active simul → a compact note (the play surface is on the stage, not here).
  if (status === 'active') {
    return (
      <div style={cg.section}>
        <div style={cg.secHead}><div style={{ fontSize: 15, fontWeight: 800 }}>{tr("♟ Simul in progress")}</div>
          <button style={cg.endBtn} onClick={() => onEnd && onEnd()}>{tr("■ End simul")}</button></div>
        <div style={cg.hint}>{tr("Your simul boards are live on the stage.")}</div>
      </div>
    );
  }

  // Lobby → roster with Joined / Waiting + Start.
  if (status === 'lobby') {
    const joined = new Set((simul.joined || []).map(String));
    const nJoined = admitted.filter(a => joined.has(a.id)).length;
    return (
      <div style={cg.section}>
        <div style={cg.secHead}><div style={{ fontSize: 15, fontWeight: 800 }}>{tr("♟ Simul lobby")}</div>
          <button style={cg.endBtn} onClick={() => onEnd && onEnd()}>{tr("Cancel")}</button></div>
        <div style={cg.hint}>{tr("Request sent to the class. Students who accept appear as")} <b style={{ color: '#6ee7b7' }}>{tr("Joined")}</b>{tr(". Start when ready.")}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
          {admitted.map(a => (
            <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, padding: '4px 0' }}>
              <span style={{ color: '#e2e8f0' }}>{a.name}</span>
              {joined.has(a.id)
                ? <span style={{ color: '#6ee7b7', fontWeight: 700 }}>{tr("✓ Joined")}</span>
                : <span style={{ color: '#9ca3af' }}>{tr("… waiting")}</span>}
            </div>
          ))}
        </div>
        <button style={{ ...cg.startBtn, ...(nJoined === 0 ? { opacity: 0.5, cursor: 'not-allowed' } : {}) }}
          disabled={nJoined === 0} onClick={() => onStart && onStart()}>
          {tr("▶ Start simul (")}{nJoined} {tr("joined)")}
        </button>
      </div>
    );
  }

  // Not created yet → create card.
  return (
    <div style={cg.section}>
      <div style={cg.secHead}><div style={{ fontSize: 15, fontWeight: 800 }}>{tr("♟ Simul (play the whole class)")}</div></div>
      {admitted.length < 1 ? (
        <div style={as.empty}>{tr("Admit at least 1 student to run a simul.")}</div>
      ) : (
        <>
          <div style={cg.hint}>{tr("You play every student at once. Pick your colour, send the request, then start once students join.")}</div>
          <div style={cg.controls}>
            <label style={cg.lbl}>{tr("You play")}
              <select value={color} onChange={e => setColor(e.target.value)} style={cg.select}>
                <option value="white">{tr("White on all boards")}</option>
                <option value="black">{tr("Black on all boards")}</option>
              </select>
            </label>
            <button style={cg.startBtn} onClick={() => onCreate && onCreate(color)}>{tr("Send simul request →")}</button>
          </div>
        </>
      )}
    </div>
  );
}

// Activities view shown ON the class stage (host-only). Lists the coach's races +
// tournaments with live status; "Watch"/"Results" opens the leaderboard EMBEDDED here
// (no navigation, class video keeps running). Only "Create new" opens a new tab.
// ALSO hosts "♟ Play in class" (coach-run student games) at the top, above races.
// Coach picks who moves first and how strong the computer is, then sends the
// CURRENT teaching-board position to the class. Reusing the board they are
// already looking at means there is no second editor to learn.
function EngineSetup({ currentFen, onCreate }) {
  const [studentColor, setStudentColor] = useState('white');
  const [skill, setSkill] = useState('medium');
  return (
    <div style={as.lobbyBox}>
      <div style={as.setupRow}>
        <span style={as.setupLabel}>{tr("Students play")}</span>
        <select style={as.select} value={studentColor} onChange={e => setStudentColor(e.target.value)}>
          <option value="white">{tr("White")}</option>
          <option value="black">{tr("Black")}</option>
        </select>
        <span style={as.setupLabel}>{tr("Computer")}</span>
        <select style={as.select} value={skill} onChange={e => setSkill(e.target.value)}>
          <option value="easy">{tr("Easy")}</option>
          <option value="medium">{tr("Medium")}</option>
          <option value="hard">{tr("Hard")}</option>
        </select>
      </div>
      <button type="button" style={as.primaryBtn}
        onClick={() => onCreate?.(currentFen, studentColor, skill)}>
        {tr("Send this position to the class")}
      </button>
    </div>
  );
}

function ActivitiesStage({ races, tournaments, loading, onReload, onClose,
  participants = [], classGames = [], classSpotlightId, classHasClock,
  onStartGames, onSpotlight, onEndGames, onReview, playEnded = false,
  simul, onSimulCreate, onSimulStart, onSimulEnd,
  // Whole-class-vs-Stockfish: the coach sets one position and watches.
  engineGame, onEngineCreate, onEngineStart, onEngineEnd, boardFen,
  // Needed so the embedded race view can post its join link into class chat.
  sessionId = null }) {
  useTopicTitles(); // re-render once topic titles load
  const [watch, setWatch] = useState(null); // { kind:'race'|'tournament', roomId, id }
  const [actTab, setActTab] = useState('play'); // 'play' | 'simul' | 'arena'
  const chip = (s) => {
    const m = {
      waiting: ['⏳ Waiting', '#fcd34d'], active: ['🔴 Live', '#f87171'],
      completed: ['✅ Done', '#6ee7b7'], cancelled: ['✖ Cancelled', '#94a3b8'],
      scheduled: ['⏳ Scheduled', '#fcd34d'], lobby: ['⏳ Lobby', '#fcd34d'],
      pairing_stopped: ['🔴 Live', '#f87171'], finished: ['✅ Done', '#6ee7b7'],
    };
    const [label, color] = m[s] || [s, '#e2e8f0'];
    return <span style={{ color, fontWeight: 700, fontSize: 12.5 }}>{label}</span>;
  };

  // Embedded leaderboard view (race). Tournaments deep-link out for now (their live
  // view is a bigger component) — races cover the common case.
  if (watch?.kind === 'race') {
    return (
      <div style={as.wrap}>
        {/* sessionId enables "💬 Send link to class" — one click posts the join
            link into class chat instead of the coach copying and pasting it. */}
        <CoachArenaLive roomId={watch.roomId} embedded onBack={() => setWatch(null)} sessionId={sessionId} />
      </div>
    );
  }

  // Tabs so Play in class / Simul / Arena aren't stacked in one long scroll — the
  // coach picks one and sees only it (Simul was hidden way at the bottom before).
  const TABS = [
    { id: 'play', label: tr('♟ Play in class') },
    { id: 'simul', label: tr('♟ Simul') },
    { id: 'engine', label: tr('🤖 Vs Computer') },
    { id: 'arena', label: tr('🏁 Races & Tournaments') },
  ];

  return (
    <div style={as.wrap}>
      <div style={as.head}>
        <div style={{ fontSize: 18, fontWeight: 800 }}>{tr("🎯 Class activities")}</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button style={as.ghost} onClick={onReload}>{tr("↻ Refresh")}</button>
          {/* Only CREATE leaves the class (new tab) — everything else stays here. */}
          <a style={as.create} href="/arena/create?coach=1" target="_blank" rel="noopener noreferrer">{tr("＋ Create Race ↗")}</a>
          <a style={as.create} href="/arenatournament/create?coach=1" target="_blank" rel="noopener noreferrer">{tr("＋ Tournament ↗")}</a>
          <button style={as.ghost} onClick={onClose}>{tr("✕ Close")}</button>
        </div>
      </div>

      {/* Tab bar — switch between the three activity kinds without scrolling. */}
      <div style={as.tabs}>
        {TABS.map(t => (
          <button key={t.id} style={{ ...as.tab, ...(actTab === t.id ? as.tabOn : {}) }} onClick={() => setActTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {actTab === 'play' && (
        <ClassPlaySection
          participants={participants}
          classGames={classGames}
          classSpotlightId={classSpotlightId}
          classHasClock={classHasClock}
          onStartGames={onStartGames}
          onSpotlight={onSpotlight}
          onEndGames={onEndGames}
          onReview={onReview}
          playEnded={playEnded}
        />
      )}

      {actTab === 'engine' && (
        <div style={as.pane}>
          <div style={as.paneHead}>{tr("🤖 Whole class vs Computer")}</div>
          <div style={as.paneNote}>
            Set a position on the teaching board, then send it to the class — every
            student plays it against the computer on their own device. You just watch.
          </div>

          {!engineGame || engineGame.status === 'ended' ? (
            <EngineSetup currentFen={boardFen} onCreate={onEngineCreate} />
          ) : engineGame.status === 'lobby' ? (
            <div style={as.lobbyBox}>
              <div style={as.lobbyLine}>
                {engineGame.joined?.length || 0} student(s) joined · {engineGame.skill}
              </div>
              <button type="button" style={as.primaryBtn}
                onClick={onEngineStart} disabled={!(engineGame.joined?.length)}>
                {tr("Start — everyone plays")}
              </button>
              <button type="button" style={as.ghostBtn} onClick={onEngineEnd}>{tr("Cancel")}</button>
            </div>
          ) : (
            <div style={as.lobbyBox}>
              <div style={as.lobbyLine}>
                {tr("Running ·")} {engineGame.boards?.length || 0} {tr("boards")}
              </div>
              <button type="button" style={as.ghostBtn} onClick={onEngineEnd}>{tr("End activity")}</button>
            </div>
          )}
        </div>
      )}

      {actTab === 'simul' && (
        <SimulSetupSection
          participants={participants}
          simul={simul}
          onCreate={onSimulCreate}
          onStart={onSimulStart}
          onEnd={onSimulEnd}
        />
      )}

      {actTab === 'arena' && (
        loading ? (
          <div style={as.empty}>{tr("Loading your activities…")}</div>
        ) : (races.length === 0 && tournaments.length === 0) ? (
          <div style={as.empty}>{tr("No activities yet. Click")} <b>{tr("＋ Create Race")}</b> — it opens in a new tab; once created it shows here.</div>
        ) : (
          <div style={as.grid}>
            {races.map(r => (
              <div key={r._id} style={as.card}>
                <div style={as.cardName}>🏁 {r.name || 'Race'}</div>
                <div style={as.cardMeta}>{getTopicTitle(r.topic)} · {r.timeLimit} {tr("min ·")} {chip(r.status)}</div>
                <div style={as.cardSub}>{r.joined ?? 0}/{r.invited ?? 0} {tr("students joined")}</div>
                <button style={as.watch} onClick={() => setWatch({ kind: 'race', roomId: r.roomId })}>
                  {r.status === 'completed' ? '📊 Results' : '👀 Watch live'}
                </button>
              </div>
            ))}
            {tournaments.map(t => (
              <div key={t._id} style={as.card}>
                <div style={as.cardName}>🏆 {t.name || 'Tournament'}</div>
                <div style={as.cardMeta}>{chip(t.status)} · {t.participantCount || 0} {tr("joined")}</div>
                {/* Tournament live view stays a route for now — opens in a new tab. */}
                <a style={as.watch} href={`/coach/arena-tournament/${t._id}`} target="_blank" rel="noopener noreferrer">
                  {t.status === 'finished' ? '📊 Results ↗' : '👀 Watch ↗'}
                </a>
              </div>
            ))}
          </div>
        )
      )}

      <div style={as.foot}>{tr("Students join from the link you share in class chat — they stay in this class in their own tab.")}</div>
    </div>
  );
}

const as = {
  wrap: { flex: 1, minWidth: 0, background: 'rgba(20,20,30,0.5)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 'var(--radius-lg)', padding: 16, overflowY: 'auto', maxHeight: 'calc(100vh - 120px)' },
  head: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 14 },
  ghost: { padding: '7px 12px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.05)', color: '#e2e8f0', cursor: 'pointer', fontSize: 13, textDecoration: 'none' },
  create: { padding: '7px 12px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(6,182,212,0.4)', background: 'rgba(6,182,212,0.12)', color: '#67e8f9', cursor: 'pointer', fontSize: 13, fontWeight: 700, textDecoration: 'none' },
  empty: { padding: 30, textAlign: 'center', color: 'rgba(226,232,240,0.6)', fontSize: 14, border: '1px dashed rgba(255,255,255,0.14)', borderRadius: 'var(--radius-lg)' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(240px,1fr))', gap: 12 },
  card: { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 'var(--radius-lg)', padding: 14 },
  cardName: { fontSize: 15, fontWeight: 700, color: '#f1f5f9' },
  cardMeta: { fontSize: 12.5, color: '#a78bfa', margin: '6px 0' },
  cardSub: { fontSize: 12, color: 'rgba(226,232,240,0.6)', marginBottom: 10 },
  watch: { display: 'inline-block', padding: '7px 14px', borderRadius: 'var(--radius-md)', border: 'none', background: 'linear-gradient(135deg,#06b6d4,#10b981)', color: '#04211d', fontWeight: 700, fontSize: 13, cursor: 'pointer', textDecoration: 'none' },
  foot: { marginTop: 14, fontSize: 12, color: '#6b7280', textAlign: 'center' },
  tabs: { display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 12 },
  tab: { padding: '8px 16px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: 'rgba(226,232,240,0.75)', cursor: 'pointer', fontSize: 14, fontWeight: 700 },
  tabOn: { background: 'rgba(6,182,212,0.16)', border: '1px solid #06b6d4', color: '#67e8f9' },
};

// Styles for "♟ Play in class" (coach setup + live grid).
const cg = {
  section: { background: 'rgba(6,182,212,0.06)', border: '1px solid rgba(6,182,212,0.22)', borderRadius: 'var(--radius-lg)', padding: 14, marginBottom: 6 },
  secHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8, color: '#e2e8f0' },
  hint: { fontSize: 12.5, color: 'rgba(226,232,240,0.7)', marginBottom: 10, lineHeight: 1.5 },
  controls: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 },
  lbl: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#cbd5e1' },
  select: { padding: '6px 10px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.16)', background: 'rgba(255,255,255,0.06)', color: '#e2e8f0', fontSize: 13 },
  ghostBtn: { padding: '6px 12px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.16)', background: 'rgba(255,255,255,0.05)', color: '#e2e8f0', cursor: 'pointer', fontSize: 13, fontWeight: 600 },
  // ── Vs Computer panel ──
  pane: { display: 'flex', flexDirection: 'column', gap: 10, padding: '4px 2px' },
  paneHead: { fontSize: 14, fontWeight: 800, color: '#f8fafc' },
  paneNote: { fontSize: 12.5, color: '#9ca3af', lineHeight: 1.55 },
  lobbyBox: { display: 'flex', flexDirection: 'column', gap: 9, alignItems: 'flex-start' },
  lobbyLine: { fontSize: 13, color: '#e2e8f0', fontWeight: 600 },
  primaryBtn: { padding: '9px 16px', borderRadius: 'var(--radius-md)', border: 'none', background: '#22c55e', color: '#052e16', cursor: 'pointer', fontSize: 13.5, fontWeight: 800 },
  setupRow: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
  setupLabel: { fontSize: 12, color: '#9ca3af', fontWeight: 600 },
  select: { padding: '7px 10px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.16)', background: 'rgba(0,0,0,0.3)', color: '#e2e8f0', fontSize: 13 },
  pairList: { display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 8 },
  pairRow: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  pairNo: { fontSize: 12.5, fontWeight: 700, color: '#9ca3af', minWidth: 56 },
  rmBtn: { width: 26, height: 26, borderRadius: 'var(--radius-sm)', border: '1px solid rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.12)', color: '#fca5a5', cursor: 'pointer', fontSize: 13 },
  rmBtn2: { padding: '4px 12px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.12)', color: '#fca5a5', cursor: 'pointer', fontSize: 12.5, fontWeight: 700 },
  free: { fontSize: 12, color: '#fcd34d', marginBottom: 10 },
  startBtn: { padding: '9px 20px', borderRadius: 'var(--radius-md)', border: 'none', background: 'linear-gradient(135deg,#06b6d4,#10b981)', color: '#04211d', fontWeight: 800, fontSize: 14, cursor: 'pointer' },
  endBtn: { padding: '6px 14px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.14)', color: '#fca5a5', cursor: 'pointer', fontSize: 13, fontWeight: 700 },
  newRoundBtn: { padding: '6px 14px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(34,197,94,0.45)', background: 'rgba(34,197,94,0.16)', color: '#6ee7b7', cursor: 'pointer', fontSize: 13, fontWeight: 700 },
  backBtn: { padding: '6px 14px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.16)', background: 'rgba(255,255,255,0.05)', color: '#e2e8f0', cursor: 'pointer', fontSize: 13, fontWeight: 700 },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(240px,1fr))', gap: 12 },
  card: { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 'var(--radius-lg)', padding: 12, display: 'flex', flexDirection: 'column', alignItems: 'center' },
  cardSpot: { border: '2px solid #22c55e', boxShadow: '0 0 0 3px rgba(34,197,94,0.18)' },
  players: { display: 'flex', justifyContent: 'space-between', width: '100%', fontSize: 12.5, fontWeight: 700, color: '#e2e8f0', gap: 8, marginBottom: 6 },
  result: { fontSize: 13, fontWeight: 800, color: '#6ee7b7', marginTop: 6, textAlign: 'center' },
  spotBtn: { marginTop: 6, padding: '6px 14px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.16)', background: 'rgba(255,255,255,0.05)', color: '#e2e8f0', cursor: 'pointer', fontSize: 12.5, fontWeight: 700 },
  spotBtnOn: { border: '1px solid #22c55e', background: 'rgba(34,197,94,0.15)', color: '#6ee7b7' },
  reviewBtn: { padding: '6px 12px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(139,92,246,0.5)', background: 'rgba(139,92,246,0.14)', color: '#c4b5fd', cursor: 'pointer', fontSize: 12.5, fontWeight: 700 },
};

// Just the given name, for addressing a child directly: "Sara, you have the
// board" lands where "Sara Kumar S." reads like a form letter. Falls back to
// "You" so the message still makes sense for an account with no name set.
function firstName(u) {
  const full = String(u?.displayName || u?.username || '').trim();
  return full ? full.split(/\s+/)[0] : tr('You');
}

export default function LiveClassroomPage({ mode = 'host' }) {
  // mode 'host' → :sessionId param (started from MyMeetings).
  // mode 'join' → :joinCode param (student via shareable link).
  const params = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const lk = useLiveKitRoom();

  const [session, setSession] = useState(null);
  const [isHost, setIsHost] = useState(mode === 'host');
  // Mic control: set of studentIds the coach has hard-muted (coach roster shows it);
  // whether I (a student) am coach-muted (locks my mic button); and a pending
  // "coach wants you to unmute" consent popup.
  const [coachMutedIds, setCoachMutedIds] = useState([]);
  const [iAmCoachMuted, setIAmCoachMuted] = useState(false);
  const [unmuteRequest, setUnmuteRequest] = useState(false);
  const [cameraRequest, setCameraRequest] = useState(false);  // coach asked me to turn my camera on
  // Raised hands: set of studentIds currently raising a hand (pins their tile to the
  // top + shows ✋ to the coach). `myHandRaised` tracks my own toggle (student).
  const [raisedHandIds, setRaisedHandIds] = useState([]);
  const [myHandRaised, setMyHandRaised] = useState(false);
  const [phase, setPhase] = useState('loading'); // loading | waiting | live | ended | error
  // Did I leave on purpose (student pressed Leave), as opposed to the coach
  // ending the class? Both land on phase 'ended', but telling a student "Meeting
  // ended" when the class is still running without them is simply untrue.
  const [leftByChoice, setLeftByChoice] = useState(false);
  // Set (host side) when the meeting being taught is a TRIAL. Drives the
  // "keep or close this link?" prompt when the class ends; null for a normal
  // class, which must never see that question.
  const [trialMeetingId, setTrialMeetingId] = useState(null);
  const phaseRef = useRef('loading');
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  const [note, setNote] = useState('');
  // A self-dismissing toast for the student who has just been GIVEN something
  // (board control, screen share). The board already carried a small grey line
  // saying so, but a student watching the coach's face or the position simply
  // did not notice it — so the coach ended up announcing it out loud every
  // time. This is deliberately loud and deliberately temporary.
  const [grantToast, setGrantToast] = useState(null); // { title, body } | null
  const [waiting, setWaiting] = useState([]); // host panel
  // Shared STUDY tree (move tree with variations) + current path. The board
  // position is derived from nodeAtPath(tree, path).fen. Everyone stays in sync.
  const [tree, setTree] = useState(() => buildTreeFromPgn(''));
  const [treePath, setTreePath] = useState([]);
  // Arrows + square highlights drawn by SOMEONE ELSE (coach, or the student with
  // control), received over the socket. Shown on every board — including the
  // coach's and the controller's. Your own drawing lives in your board's local
  // state, so it is never put here (it would render twice).
  const [drawArrows, setDrawArrows] = useState([]);       // [{ from, to, color }]
  const [drawHighlights, setDrawHighlights] = useState({}); // { square: color }
  // JSON of the last drawing this client sent, so the server replaying it back
  // (late join / reconnect sends the stored drawing) isn't shown as a 2nd copy.
  const lastSentDrawRef = useRef('');
  const [wbActive, setWbActive] = useState(false);
  const [wbStrokes, setWbStrokes] = useState([]);
  const [wbTexts, setWbTexts] = useState([]);
  // Side whiteboard panel (blank board beside the chessboard). Live only — not
  // persisted, so a late joiner sees it once the coach next changes it.
  const [wbPanel, setWbPanel] = useState({ open: false, side: 'left', size: 'M' });
  const [pnStrokes, setPnStrokes] = useState([]);
  const [pnTexts, setPnTexts] = useState([]);
  // Latest of all four layers, so whichever one changes can re-send the whole
  // whiteboard without a stale closure dropping the other.
  const wbAllRef = useRef({ bs: [], bt: [], ps: [], pt: [], panel: { open: false, side: 'left', size: 'M' } });
  // Video debug: coach toggles it; students report only while it is on.
  const [debugOn, setDebugOn] = useState(false);
  const [debugReports, setDebugReports] = useState({}); // userId -> { report, name }
  const [debugHost, setDebugHost] = useState(null);     // student side: coach identity while debug is on
  const debugBeatRef = useRef(0);
  const [controllerId, setControllerId] = useState(null);     // board-move control
  const [screenSharerId, setScreenSharerId] = useState(null); // screen-share control
  // Board size — a single state the coach resizes by dragging the corner (like
  // the study/analysis board). No auto-fit fighting it. The INITIAL size scales
  // with the screen so it's not a tiny 440px board on a 32" monitor (was the
  // "nothing fits big screens" complaint); the coach can still drag to override.
  const [boardWidth, setBoardWidth] = useState(() => {
    if (typeof window === 'undefined') return 440;
    // ~40% of viewport width, clamped to a sensible board range. Big screen → big
    // board; laptop → the familiar ~440–520px.
    return Math.round(Math.max(420, Math.min(720, window.innerWidth * 0.4)));
  });
  // Video-first layout (like Zoom): the stage shows the video grid by default;
  // the chessboard is a toggle. Screen share always takes the stage when active.
  const [showBoard, setShowBoard] = useState(false);
  // Zoom-style Participants panel (one-click list with per-person controls).
  const [showParticipants, setShowParticipants] = useState(false);
  const [waitingCollapsed, setWaitingCollapsed] = useState(false); // waiting room collapse
  const [movesCollapsed, setMovesCollapsed] = useState(false);     // collapse Moves → more room for videos
  const [sharePrompt, setSharePrompt] = useState(false);           // dark "share screen" pre-prompt
  // Where the class videos live. HOST chooses — the tracks never unmount, only
  // move: 'dock' (in the right rail), 'float' (draggable box over the board),
  // 'hidden' (off — a "Show video" pill brings them back), 'pop' (own window).
  // Videos are NEVER tied to what's on the stage, so screen-share keeps faces up.
  const [videoMode, setVideoMode] = useState('dock');
  // Zoom-style "Hide Self View": removes MY OWN tile from MY screen only. The camera
  // keeps publishing, so students still see me — this is purely about not watching
  // yourself and freeing a grid slot. Persisted so it survives a rejoin.
  const [hideSelfView, setHideSelfView] = useState(() => {
    try { return localStorage.getItem('cn_hide_self_view') === '1'; } catch { return false; }
  });
  const toggleSelfView = useCallback(() => {
    setHideSelfView(v => {
      const next = !v;
      try { localStorage.setItem('cn_hide_self_view', next ? '1' : '0'); } catch { /* ignore */ }
      return next;
    });
  }, []);
  // Detached-video layout: how many COLUMNS of tiles the coach wants in the floating
  // box / pop-out window — 1, 2, 3, 4, or 0 = Auto (the area-maximising grid). More
  // columns plus a bigger box = bigger pictures; more students just add rows (it
  // scrolls). A per-device preference, remembered between classes. (This replaces the
  // old strip/grid toggle, whose one-column strip could not show more than a narrow
  // sliver of video however big the box was made.)
  const [videoCols, setVideoColsState] = useState(() => readSavedCols(localStorage));
  const [floatPos, setFloatPos] = useState({ x: null, y: 96 });    // floating box position
  const [floatSize, setFloatSize] = useState(() => boxFor(videoCols, window.innerWidth, window.innerHeight));
  const setVideoCols = (cols) => {
    setVideoColsState(cols);
    try { localStorage.setItem('lc_video_cols', String(cols)); } catch { /* ignore */ }
    // Snap the float box to a size that suits this many columns (still resizable).
    setFloatSize(boxFor(cols, window.innerWidth, window.innerHeight));
    setFloatPos(p => ({ ...p, y: 96 }));
  };
  // Drag-to-resize for the floating box: from the corner (both ways) or an edge (one way).
  const startFloatResize = (e, horiz, vert) => {
    e.stopPropagation();
    const sx = e.clientX, sy = e.clientY, sw = floatSize.w, sh = floatSize.h;
    e.currentTarget.setPointerCapture(e.pointerId);
    const move = (ev) => setFloatSize({
      w: horiz ? Math.min(window.innerWidth - 8, Math.max(160, sw + (ev.clientX - sx))) : sw,
      h: vert ? Math.min(window.innerHeight - 8, Math.max(130, sh + (ev.clientY - sy))) : sh,
    });
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  // Layout toggle (the original one): ▯ strip = one column, ▦ grid = auto grid.
  // Shown in the floating box header and in the video settings menu.
  const colsPicker = (compact) => (
    <span style={{ ...s.vmodeGroup, marginLeft: compact ? 0 : 4 }}>
      {[[1, '▯', 'Strip — one column'], [0, '▦', 'Grid — tiles side by side']].map(([c, icon, tip]) => (
        <button
          key={c}
          style={{ ...s.vmodeBtn, width: compact ? 22 : 30, height: compact ? 20 : 28, ...((c === 1 ? videoCols === 1 : videoCols !== 1) ? s.vmodeBtnOn : {}) }}
          title={tr(tip)}
          onClick={() => setVideoCols(c)}
        >{icon}</button>
      ))}
    </span>
  );
  // Which inline device menu is open: 'mic' | 'cam' | null (the ˅ next to each icon).
  const [devMenu, setDevMenu] = useState(null);
  // Video-effects panel (light / touch-up / blur) open state.
  const [fxOpen, setFxOpen] = useState(false);
  const [camInfoOpen, setCamInfoOpen] = useState(false); // host camera diagnostics modal
  // "Activities" as a STAGE VIEW (host-only): like the teaching board, the coach can
  // put the activities list on the stage — create (new tab), watch live leaderboards,
  // open finished results — all inside the class, video keeps running. Not broadcast
  // to students; only the host sees it.
  const [showActivities, setShowActivities] = useState(false);
  const [actRaces, setActRaces] = useState([]);
  const [actTournaments, setActTournaments] = useState([]);
  const [actLoading, setActLoading] = useState(false);
  const loadActivities = async () => {
    setActLoading(true);
    try {
      const [rc, tr] = await Promise.all([
        api.get('/api/coach-arena/races').catch(() => ({ data: { races: [] } })),
        api.get('/api/coach-arena/tournaments').catch(() => ({ data: { tournaments: [] } })),
      ]);
      setActRaces(rc.data?.races || []);
      setActTournaments(tr.data?.tournaments || []);
    } finally { setActLoading(false); }
  };
  // ── Play in class: coach-run student games (multi-board, live). ──
  // classGames = [{ id, white:{userId,name}, black:{userId,name}, fen, lastMove,
  //   clocks:{white,black}, turn, status, result, winnerColor }]. Ephemeral —
  // driven entirely by the classgame:* socket events (see the listener effect).
  const [classGames, setClassGames] = useState([]);
  const [classSpotlightId, setClassSpotlightId] = useState(null);
  const [classHasClock, setClassHasClock] = useState(true);
  const classGamesRef = useRef([]);
  useEffect(() => { classGamesRef.current = classGames; }, [classGames]);
  // ── Simul: coach vs the whole class at once (untimed). ──
  // simul = { status:'lobby'|'active'|'ended', coachColor, activeBoardId,
  //   boards:[{ id, studentId, studentName, fen, lastMove, turn, status, result, winnerColor }],
  //   invited:[], joined:[] }. Driven by the simul:* socket events.
  const [simul, setSimul] = useState(null);
  // ENGINE GAME — the whole class plays one coach-set position vs Stockfish.
  // Same shape as `simul`, but the opponent is the engine in each student's
  // own browser rather than the coach, so the coach only watches.
  const [engineGame, setEngineGame] = useState(null);
  const [simulJoinRequest, setSimulJoinRequest] = useState(false); // student "Join simul?" popup
  const myIdForSimul = user && (user.id || user._id);
  // When a STUDENT's own game/board finishes, show a clear result popup so beginners
  // know their game ended. { outcome:'win'|'loss'|'draw', reason, title }.
  const [gameOverPopup, setGameOverPopup] = useState(null);
  // After a student's own game ends and they tap OK, they LEAVE the game view and
  // rejoin normal class mode (video / coach's teaching board) — WITHOUT the coach
  // having to end everyone's games. Reset when a fresh game session starts.
  const [leftClassGame, setLeftClassGame] = useState(false);
  // Coach hit "End games": play is over but the finished games are KEPT for review
  // until the class ends. Nobody's game board holds the stage any more, so the
  // teaching board (and the coach's review of these games) is visible to everyone.
  const [playEnded, setPlayEnded] = useState(false);
  // A student who finished early can pick WHICH classmate's game to follow. Null =
  // follow the coach's spotlight. Cleared whenever a new round starts.
  const [watchGameId, setWatchGameId] = useState(null);
  // Training puzzles in the classroom (practice, no ratings written).
  const [puzzle, setPuzzle] = useState(null);        // { id, fen, solution:[SAN] } (host only)
  const [puzzleStep, setPuzzleStep] = useState(0);   // index into solution (solver moves at even steps)
  // Pending opponent reply in a puzzle. The reply plays ~half a second AFTER the
  // coach's move (as Healthy Mix does) — played in the same instant, the coach
  // never saw the opponent move, thought the puzzle had stopped, and every move
  // they tried after that was marked wrong. Board moves are ignored while set.
  const puzzleReplyTimerRef = useRef(null);
  const cancelPuzzleReply = () => {
    if (puzzleReplyTimerRef.current) { clearTimeout(puzzleReplyTimerRef.current); puzzleReplyTimerRef.current = null; }
  };
  useEffect(() => cancelPuzzleReply, []);
  const [puzzleStatus, setPuzzleStatus] = useState(''); // '', 'correct', 'wrong', 'solved'
  const [puzzleMode, setPuzzleMode] = useState(null);   // 'healthymix' | 'theme' | 'pieces' | 'rating'
  // The current set of puzzles fetched for the coach's choice:
  // { items: [puzzle…], idx, mode, params } — see loadPuzzle / nextPuzzle.
  const [puzzleSet, setPuzzleSet] = useState(null);
  const [puzzleTheme, setPuzzleTheme] = useState('');
  const [puzzlePieces, setPuzzlePieces] = useState('');
  const [puzzleThemes, setPuzzleThemes] = useState([]);
  const [ratingMin, setRatingMin] = useState(400);
  const [ratingMax, setRatingMax] = useState(800);
  // Board editor (reused PositionEditor pieces) — set up any position by dragging.
  // Host-only in-browser Stockfish (top 3 lines) — private to the host, never
  // broadcast to students, nothing saved. Off by default.
  const [engineOn, setEngineOn] = useState(false);
  // Opening explorer — host-only and OFF by default, same rule as the engine
  // above: a coach asking "what would you play here?" doesn't want the answer
  // already on every student's screen.
  const [explorerOn, setExplorerOn] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorChess, setEditorChess] = useState(() => new Chess());
  const [editorPiece, setEditorPiece] = useState(undefined); // undefined=drag, null=erase, string=place
  // Editor board orientation — independent of the class board, so a coach can
  // set up a black-side position without flipping what students see.
  const [editorFlip, setEditorFlip] = useState(false);
  // Host: load a position/game onto the shared board (paste FEN or PGN, like Quick Analyze).
  const [loadText, setLoadText] = useState('');
  const [loadErr, setLoadErr] = useState('');
  // Host: content source — studies / courses / library / puzzles / games / paste.
  const [contentTab, setContentTab] = useState('studies');
  // Games importer (review a student's recent Lichess / Chess.com games on the board).
  const [gamePlatform, setGamePlatform] = useState('lichess'); // 'lichess' | 'chesscom'
  const [gameUser, setGameUser] = useState('');
  const [gameMax, setGameMax] = useState(5);
  const [fetchedGames, setFetchedGames] = useState([]);
  const [gamesLoading, setGamesLoading] = useState(false);
  const [gamesErr, setGamesErr] = useState('');
  // Studies picker (source → study → chapter → positions list beside the board).
  const [studySource, setStudySource] = useState('mine'); // mine | public | nexus
  const [studies, setStudies] = useState([]);
  const [pickStudy, setPickStudy] = useState('');
  const [pickChapter, setPickChapter] = useState('');
  const [positions, setPositions] = useState([]); // [{ fen, title }]
  const [posLoading, setPosLoading] = useState(false);

  // ── Save the current teaching position into ONE OF THE COACH'S OWN studies, so
  //    the FEN can be reused in a later class. Public/Nexus studies stay read-only;
  //    this panel only ever targets "My studies". ──
  // ── Homework: capture positions WHILE teaching, send at the end ─────────────
  // The coach hits "Add to homework" whenever the board shows something worth
  // practising. Each capture stores the CURRENT fen. At the end they send the
  // whole set as ONE fen_solution assignment (play it out vs Stockfish) to the
  // students who are in the meeting right now.
  const [hwPositions, setHwPositions] = useState([]);  // [{ fen, tag, moves }]
  const [hwOpen, setHwOpen] = useState(false);
  const [hwTitle, setHwTitle] = useState('');
  const [hwBusy, setHwBusy] = useState(false);
  const [hwMsg, setHwMsg] = useState('');

  const [saveOpen, setSaveOpen] = useState(false);
  const [saveStudyId, setSaveStudyId] = useState('');   // '' → new study (newStudyName)
  const [saveNewStudy, setSaveNewStudy] = useState('');
  const [saveChapterId, setSaveChapterId] = useState(''); // '' → new chapter (newChapterName)
  const [saveNewChapter, setSaveNewChapter] = useState('');
  const [saveTitle, setSaveTitle] = useState('');
  const [myStudies, setMyStudies] = useState([]); // coach's own studies for the picker
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');     // success/error feedback
  // Courses + Library
  const [courses, setCourses] = useState([]);
  const [pickCourse, setPickCourse] = useState('');
  const [libraryItems, setLibraryItems] = useState([]);

  // ── Endgames tab ──────────────────────────────────────────────────────────
  // Two sources: the free browse index (static JSON of positions pulled from the
  // master-game collection) and the coach's PREMIUM curated picks. Premium picks
  // are only listed when the coach actually has access — the API already returns
  // `locked` per pick, so we never surface something they can't load.
  const [egFamilies, setEgFamilies] = useState([]);    // [{ family, label, count }]
  const [egFamily, setEgFamily] = useState('');        // chosen family key
  const [egList, setEgList] = useState([]);            // positions in that family
  const [egLoading, setEgLoading] = useState(false);
  // Masters games source inside the Games tab: search the saved master-game
  // collection by player (either side), a "X vs Y" pairing, or opening name.
  const [mgQuery, setMgQuery] = useState('');
  const [mgField, setMgField] = useState('player');    // 'player' | 'opening'
  // OPENING PICKERS. Typing an opening name from memory is the wrong ask: the
  // stored `opening` is matched EXACTLY on the server (routes/masterGames.js
  // buildQuery), so "Sicilian" found nothing unless it happened to be the whole
  // stored string — the coach had to guess the exact wording. These two selects
  // replace the guesswork: family first, then its variations, both read from
  // the data itself so every option is guaranteed to return games.
  const [mgFamilies, setMgFamilies] = useState([]);    // ["Sicilian Defense", …]
  const [mgFamily, setMgFamily] = useState('');        // chosen family
  const [mgVariations, setMgVariations] = useState([]);// variations within it
  const [mgVariation, setMgVariation] = useState('');  // chosen variation
  const [mgList, setMgList] = useState([]);
  const [mgLoading, setMgLoading] = useState(false);
  const [mgErr, setMgErr] = useState('');

  const [egPremium, setEgPremium] = useState({});      // { family: [picks] } — usable only
  const [egPremFamily, setEgPremFamily] = useState(''); // chosen premium family
  const [egSource, setEgSource] = useState('browse');  // 'browse' | 'premium'

  const myId = user && (user.id || user._id);
  const iControl = isHost || (controllerId && String(controllerId) === String(myId));   // can move the board
  const iCanShare = isHost || (screenSharerId && String(screenSharerId) === String(myId)); // can share screen

  // Current position derived from the shared tree + path.
  const curNode = nodeAtPath(tree, treePath);
  const curFen = curNode?.fen || new Chess().fen();

  // WHOSE TURN IT IS, read straight from the position.
  //
  // Beginners cannot work this out from a board — nothing on it says so — and
  // on a puzzle it is the first thing they need. Without it the coach had to
  // announce "it's Black to move" every single time, for every position.
  //
  // Derived from `curFen`, which comes from the SHARED tree, so the coach and
  // every student read the same answer. FEN field 2 is the side to move:
  // "… w KQkq -" / "… b KQkq -".
  const turnToMove = String(curFen).split(/\s+/)[1] === 'b' ? 'black' : 'white';

  // SAN moves from the start of the tree to the current node — the prefix the
  // opening explorer matches on. Walks the same path nodeAtPath does.
  // Only meaningful from the standard start position: a loaded puzzle or a
  // set-up FEN has no move history for a database to match, so the explorer is
  // hidden in those cases rather than showing a misleading "out of book".
  const sanPrefix = React.useMemo(() => {
    const out = [];
    let cur = tree;
    for (const id of treePath) {
      const next = cur.children?.find(c => c.id === id);
      if (!next) break;
      if (next.san) out.push(next.san);
      cur = next;
    }
    return out;
  }, [tree, treePath]);

  // The explorer only makes sense when the tree actually starts from the initial
  // position — otherwise the SAN prefix describes moves the database never saw.
  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const explorerApplies = (tree?.fen || START_FEN) === START_FEN;
  const lastMove = curNode && curNode.from ? { from: curNode.from, to: curNode.to } : null;

  // Board orientation follows the side to move at the ROOT of the loaded position,
  // so a black-to-move puzzle shows Black at the bottom. Derived from the shared
  // tree (not local state) so the host and every student see the same side, and
  // taken from the root rather than the current node so it doesn't flip on each
  // move. `flipOverride` lets anyone flip their own view without affecting others.
  const [flipOverride, setFlipOverride] = useState(null); // null = auto, else 'white'|'black'
  const rootFenRef = useRef(null); // last root FEN seen, to detect a NEW position
  // buildTreeFromPgn returns the ROOT node itself, so `tree.fen` is the start position.
  const autoOrientation = (() => {
    // FEN field 2 is the side to move: "… w KQkq -" / "… b KQkq -".
    const side = String(tree?.fen || '').split(/\s+/)[1];
    return side === 'b' ? 'black' : 'white';
  })();
  const boardOrientation = flipOverride || autoOrientation;

  // Broadcast the current tree + path to the class (host/controller only).
  const broadcastTree = (t, p) => {
    if (session) socket.emit('liveclass:tree', { sessionId: session.id, tree: t, path: p });
  };

  // Flip the board. The coach/controller turns it for the WHOLE CLASS; a student
  // only turns their own view. Teaching from Black's side is a normal thing to
  // want, and a coach-only flip meant they ended up narrating a board the class
  // could not see.
  // `to` lets a caller state the orientation outright instead of toggling.
  // The board's own F-key shortcut has already flipped itself by the time it
  // tells us, so toggling again here would put the class one flip behind — and
  // that is exactly the bug this fixes: F flipped the coach's board locally and
  // broadcast nothing, so students had to flip themselves.
  const flipBoard = (to) => {
    const next = to || (boardOrientation === 'white' ? 'black' : 'white');
    setFlipOverride(next);
    if (iControl && session) {
      socket.emit('liveclass:orientation', { sessionId: session.id, orientation: next });
    }
  };

  // Coach/controller drew arrows or highlighted squares → broadcast to everyone.
  // Not stored in drawArrows: the drawer's board already shows its own drawing.
  const onBoardDrawing = ({ arrows, highlights }) => {
    if (!iControl) return;
    lastSentDrawRef.current = JSON.stringify({ arrows, highlights });
    if (session) socket.emit('liveclass:draw', { sessionId: session.id, arrows, highlights });
  };

  // The server relays only { strokes, texts } for the whiteboard (no backend
  // change for the side panel), so panel marks ride in the same two arrays tagged
  // `layer: 'panel'`, and the panel's open/side/size travels as one tagged
  // 'panel-state' entry in `texts`. Receivers split them apart again.
  const sendWhiteboard = (patch) => {
    const all = Object.assign(wbAllRef.current, patch);
    if (!session) return;
    socket.emit('liveclass:whiteboard', {
      sessionId: session.id,
      strokes: [...all.bs, ...all.ps.map(x => ({ ...x, layer: 'panel' }))],
      texts: [
        ...all.bt,
        ...all.pt.map(x => ({ ...x, layer: 'panel' })),
        { id: '__wbpanel', layer: 'panel-state', text: '', ...all.panel },
      ],
    });
  };

  const onWhiteboardUpdate = (strokes, texts) => {
    setWbStrokes(strokes); setWbTexts(texts);
    sendWhiteboard({ bs: strokes, bt: texts });
  };
  const onPanelUpdate = (strokes, texts) => {
    setPnStrokes(strokes); setPnTexts(texts);
    sendWhiteboard({ ps: strokes, pt: texts });
  };
  const changeWbPanel = (changes) => {
    const panel = { ...wbAllRef.current.panel, ...changes };
    setWbPanel(panel);
    sendWhiteboard({ panel });
  };

  // Keep a stable handle to the LiveKit connect fn so callbacks/effects don't
  // depend on the hook's return object (which is a new reference every render —
  // depending on it caused a re-render loop / screen blinking).
  const lkConnectRef = useRef(lk.connect);
  useEffect(() => { lkConnectRef.current = lk.connect; }, [lk.connect]);

  // ── Video connect with retries + manual "Reconnect video" ───────────────────
  // The class (board/chat/waiting room) runs on the main socket; only A/V needs
  // the video server. A failed video connect used to leave a quiet note and
  // never try again, so a student could sit in class seeing nobody, and nobody
  // seeing them. Now: 3 attempts, then a visible Reconnect button. The SDK's
  // error text goes into the debug report (lk.connectError) so the coach sees why.
  const lkCredsRef = useRef(null);            // { url, token } from the join call
  const [videoFailed, setVideoFailed] = useState(false);
  const [videoRetrying, setVideoRetrying] = useState(false);
  const connectVideo = useCallback(async (attempts = 3) => {
    const creds = lkCredsRef.current; if (!creds) return false;
    setVideoRetrying(true);
    for (let i = 0; i < attempts; i++) {
      if (i > 0) await new Promise(res => setTimeout(res, i === 1 ? 2000 : 5000));
      try {
        await lkConnectRef.current(creds);
        setVideoFailed(false); setVideoRetrying(false);
        return true;
      } catch { /* next attempt */ }
    }
    setVideoFailed(true); setVideoRetrying(false);
    return false;
  }, []);

  // A LIVE handle on the camera state and controls.
  //
  // The socket handlers below are registered inside a useEffect, so anything
  // they read from `lk` directly is captured in a closure and can be stale by
  // the time the coach presses "fix video" — which is exactly what made that
  // button unreliable: it saw an old `camOn` and either bailed out or fought
  // the real state. A ref is always current.
  const lkRef = useRef(lk);
  useEffect(() => { lkRef.current = lk; });

  // ── Enter the LiveKit room with a server-minted token ────────────────────────
  // Stable identity (empty deps) — reads the live connect fn via the ref.
  // The classroom (board + waiting room + countdown) works WITHOUT LiveKit; only
  // audio/video needs the SFU. So a 503 (SFU not configured yet) must NOT drop the
  // user out of the class — it just shows a "no video" note.
  const enterRoom = useCallback(async (joinCode) => {
    let r;
    try {
      // A TRIAL guest gets their token from the trial router: they have no
      // roster link, so the normal endpoint would refuse them, and no
      // attendance may be written for them. Same room, same media, different
      // door — see backend/routes/coachTrialClass.js.
      const tokenUrl = mode === 'trial'
        ? `/api/trial-class/join/${joinCode}/token`
        : `/api/coach-live/join/${joinCode}/token`;
      r = await api.post(tokenUrl);
    } catch (e) {
      const status = e.response?.status;
      if (status === 403) { setPhase('waiting'); setNote(tr('Waiting for the coach to let you in…')); return; }
      if (status === 503) {
        // SFU not set up yet — stay in the class, just no A/V.
        setPhase('live');
        setNote(tr('Video/audio is off — the meeting server isn\'t configured yet. The board and class still work.'));
        return;
      }
      setPhase('error'); setNote(e.response?.data?.message || 'Could not join.');
      return;
    }
    const { token, url, session: sess, isHost: host } = r.data;
    if (sess) { setSession(sess); setIsHost(host); setControllerId(sess.controllerId || null); setScreenSharerId(sess.screenSharerId || null);
      // The current study tree arrives via the socket join (liveclass:tree).
      socket.emit('liveclass:join', { sessionId: sess.id }); }
    setPhase('live');
    setNote('');  // clear any "waiting for the coach…" text now that we're in
    if (url && token) {
      lkCredsRef.current = { url, token };
      await connectVideo(3);
    }
    // `mode` decides which token endpoint is called, so it must be a dependency
    // — with an empty array this closure would keep the mode from first render.
  }, [mode, connectVideo]);

  // Student: announce myself to the waiting room. If the class hasn't started yet
  // (409), stay on the waiting screen — the socket signal + poll retry when it does.
  const tryJoinWaiting = useCallback(async () => {
    try {
      await api.post(`/api/coach-live/join/${params.joinCode}/wait`);
      setPhase('waiting'); setNote(tr('Waiting for the coach to let you in…'));
      return true;
    } catch (e) {
      if (e.response?.status === 409) {
        setPhase('waiting'); setNote(tr('Class hasn\'t started yet — hang tight, you\'ll join automatically.'));
        return false;
      }
      setPhase('error'); setNote(e.response?.data?.message || 'Could not join this class.');
      return false;
    }
  }, [params.joinCode]);

  // ── Bootstrap by mode ────────────────────────────────────────────────────────
  useEffect(() => {
    let alive = true;
    (async () => {
      if (mode === 'host') {
        try {
          const r = await api.get(`/api/coach-live/sessions/${params.sessionId}`);
          if (!alive) return;
          const sess = r.data.session;
          setSession(sess); setIsHost(true); setControllerId(sess.controllerId || null); setScreenSharerId(sess.screenSharerId || null);
          // The current study tree arrives via the socket join (liveclass:tree).
          // Host enters via the meeting's joinCode → need it: derive from token endpoint by roomName? Simpler: host uses a dedicated token call by session.
          setPhase('live');
          socket.emit('liveclass:join', { sessionId: sess.id });
          // Host token: reuse join token via the meeting joinCode is not known here,
          // so the host token is minted through the same endpoint keyed by joinCode.
          // MyMeetings passes us here after /start; fetch the meeting's joinCode:
          const mr = await api.get(`/api/coach-live/meetings`);
          let meeting = (mr.data || []).find(m => String(m.id) === String(sess.meetingId));

          // Not in the normal list? Then this is a TRIAL — /meetings excludes
          // them so one-time links never bury a coach's reusable meetings. Look
          // it up on the trial router instead, and remember that it IS a trial
          // so the end-of-class prompt can offer to close the link.
          if (!meeting) {
            try {
              const tl = await api.get('/api/trial-class/links');
              const t = (tl.data?.links || []).find(l => String(l.id) === String(sess.meetingId));
              if (t) {
                meeting = { joinCode: t.joinCode };
                if (alive) setTrialMeetingId(t.id);
              }
            } catch { /* not a trial either — fall through with no meeting */ }
          }

          if (meeting) await enterRoom(meeting.joinCode);
        } catch (e) {
          if (alive) { setPhase('error'); setNote(e.response?.data?.message || tr('Could not open the classroom.')); }
        }
      } else if (mode === 'trial') {
        // TRIAL GUEST. They arrive here already admitted — TrialJoinPage does the
        // knocking and only navigates once the coach has let them in — so go
        // straight for the token. No coach-live resolve: that endpoint requires a
        // roster link this person deliberately does not have.
        try {
          await enterRoom(params.joinCode);
        } catch (e) {
          if (alive) { setPhase('error'); setNote(e.response?.data?.message || tr('Could not join this class.')); }
        }
      } else {
        // Student via link: resolve. If not started yet, sit on the waiting screen
        // and let the socket signal + poll (below) announce us once it goes live.
        try {
          const r = await api.get(`/api/coach-live/join/${params.joinCode}`);
          if (!alive) return;
          if (r.data.isHost) { await enterRoom(params.joinCode); return; }
          await tryJoinWaiting();
        } catch (e) {
          if (alive) { setPhase('error'); setNote(e.response?.data?.message || tr('Could not join this class.')); }
        }
      }
    })();
    return () => { alive = false; };
  }, [mode, params.sessionId, params.joinCode, enterRoom, tryJoinWaiting]);

  // Student stuck on "not started yet": jump in the instant the coach starts.
  // (a) immediate socket signal for THIS meeting, (b) a slow poll as a safety net.
  useEffect(() => {
    if (mode !== 'join') return;
    const onStarted = ({ joinCode }) => {
      if (String(joinCode) === String(params.joinCode) && phaseRef.current === 'waiting') {
        tryJoinWaiting();
      }
    };
    socket.on('liveclass:started', onStarted);
    const id = setInterval(() => {
      if (phaseRef.current !== 'waiting') return;
      api.get(`/api/coach-live/join/${params.joinCode}`)
        .then(r => {
          if (!r.data?.live) return;
          // If the coach has ALREADY admitted us, go straight in instead of
          // calling /wait again. Re-announcing ourselves here is what used to
          // race with the coach's click and bounce us back to the waiting room.
          if (r.data.admitted) { enterRoom(params.joinCode); return; }
          tryJoinWaiting();
        })
        .catch(() => {});
    }, 5000);
    return () => { socket.off('liveclass:started', onStarted); clearInterval(id); };
  }, [mode, params.joinCode, tryJoinWaiting, enterRoom]);

  // ── Socket wiring: board sync, control, admit/remove, ended ──────────────────
  // Subscribe ONCE (stable deps). Handlers reach live values via refs so this
  // effect never re-runs on state changes (which would thrash socket listeners).
  const lkDisconnectRef = useRef(lk.disconnect);
  useEffect(() => { lkDisconnectRef.current = lk.disconnect; }, [lk.disconnect]);
  const hostStateRef = useRef({ isHost, session });
  useEffect(() => { hostStateRef.current = { isHost, session }; }, [isHost, session]);
  const refreshWaitingRef = useRef(null);
  // Stable refs so the (once-subscribed) socket handlers see live control/id values.
  const controllerRef = useRef(controllerId);
  useEffect(() => { controllerRef.current = controllerId; }, [controllerId]);
  const screenSharerRef = useRef(screenSharerId);
  useEffect(() => { screenSharerRef.current = screenSharerId; }, [screenSharerId]);
  // Auto-dismiss, with two different lifetimes because the two messages ask
  // different things of the reader:
  //
  //   GRANT  (40s) — asks the student to DO something ("make your move"). It
  //                  has to survive a child who was looking at the coach's face
  //                  rather than the screen.
  //   INFO   (5s)  — only tells them control has gone back to the coach. There
  //                  is nothing to act on, so it should say its piece and get
  //                  out of the way.
  //
  // Re-armed on each new toast, and cleared on unmount so a timer never fires
  // into a dead component.
  useEffect(() => {
    if (!grantToast) return;
    const ms = grantToast.tone === 'info' ? 5000 : 40000;
    const t = setTimeout(() => setGrantToast(null), ms);
    return () => clearTimeout(t);
  }, [grantToast]);

  const myIdRef = useRef(myId);
  useEffect(() => { myIdRef.current = myId; }, [myId]);

  useEffect(() => {
    // The shared study tree + current path — everyone follows the host/controller.
    const onTree = ({ tree: t, path: p }) => {
      if (!t) return;
      // A different ROOT position means the coach loaded something new (puzzle, study,
      // game) — drop this viewer's manual flip so the board auto-orients to it again.
      // Merely stepping through moves keeps the same root, so a flip survives that.
      if (rootFenRef.current !== t.fen) { rootFenRef.current = t.fen; setFlipOverride(null); }
      setTree(t);
      setTreePath(Array.isArray(p) ? p : []);
    };
    // Coach flipped the teaching board — the class follows.
    const onOrientation = ({ orientation }) => {
      if (hostStateRef.current.isHost) return;      // host has the source of truth
      if (orientation !== 'white' && orientation !== 'black') return;
      setFlipOverride(orientation);
    };
    // Arrows + highlights someone else drew — everyone follows. The host is NOT
    // skipped any more: when a student has control, the coach must see what that
    // student draws. The server relays with socket.to (never back to the
    // sender); the only echo is the stored drawing replayed on (re)join.
    const onDraw = ({ arrows, highlights }) => {
      const a = Array.isArray(arrows) ? arrows : [];
      const h = highlights && typeof highlights === 'object' ? highlights : {};
      if ((a.length || Object.keys(h).length) && JSON.stringify({ arrows: a, highlights: h }) === lastSentDrawRef.current) return;
      setDrawArrows(a);
      setDrawHighlights(h);
    };
    // Board control — no token change needed (board moves are gated client-side
    // + via the board-sync socket, not the LiveKit token).
    const onControl = ({ controllerId: cid }) => {
      // Tell the student they have been handed the board. Only on the CHANGE to
      // them — re-announcing on every control event would fire on someone
      // else's grant too. The host is skipped: they did the granting.
      const meNow = String(cid || '') === String(myIdRef.current);
      const meWas = String(controllerRef.current || '') === String(myIdRef.current);
      if (!hostStateRef.current.isHost && meNow && !meWas) {
        setGrantToast({
          title: tr("{v0}, you have the board", { v0: firstName(user) }),
          body: tr('Your coach gave you control — make your move on the chessboard.'),
          icon: '♟️',
          tone: 'grant',
        });
      } else if (!hostStateRef.current.isHost && !meNow && meWas) {
        // Control TAKEN BACK. Without this the student keeps trying to move a
        // board that has quietly stopped responding and assumes it is broken —
        // being told you have control matters just as much as being told you
        // no longer do.
        setGrantToast({
          title: tr('Your coach has the board again'),
          body: tr('Control went back to your coach — just follow along for now.'),
          icon: '👀',
          tone: 'info',
        });
      }
      controllerRef.current = cid;
      setControllerId(cid);
    };
    // Screen-share control — this IS in the LiveKit token, so when MY screen-share
    // permission changes, re-fetch the token & reconnect to apply the new grant.
    const onScreenShare = ({ screenSharerId: sid }) => {
      const prev = screenSharerRef.current;
      if (!hostStateRef.current.isHost
          && String(sid || '') === String(myIdRef.current)
          && String(prev || '') !== String(myIdRef.current)) {
        setGrantToast({
          title: tr("{v0}, you can share your screen", { v0: firstName(user) }),
          body: tr('Your coach gave you screen-share permission — press Share screen when you are ready.'),
          icon: '🖥️',
          tone: 'grant',
        });
      }
      setScreenSharerId(sid);
      if (!hostStateRef.current.isHost && mode === 'join') {
        const meNow = String(sid || '') === String(myIdRef.current);
        const meWas = String(prev || '') === String(myIdRef.current);
        if (meNow !== meWas) enterRoom(params.joinCode);
      }
    };
    const onAdmitted = () => { if (mode === 'join') enterRoom(params.joinCode); };
    // ── Mic control ──
    // Coach hard-muted me (student): lock my mic + force it off locally.
    const onMuted = () => {
      if (hostStateRef.current.isHost) return;
      setIAmCoachMuted(true);
      setUnmuteRequest(false);
      if (lk.micOn) lk.toggleMic();   // ensure my mic is actually off
    };
    // Coach asked me to unmute: show the green/red consent popup (student decides).
    const onUnmuteRequest = () => {
      if (hostStateRef.current.isHost) return;
      setIAmCoachMuted(false);        // permission restored; mic stays off until I accept
      setUnmuteRequest(true);
    };
    // Roster mic-state update (for the coach's participant list).
    const onMicState = ({ studentId, coachMuted }) => {
      setCoachMutedIds(prev => {
        const s = new Set(prev.map(String));
        if (coachMuted) s.add(String(studentId)); else s.delete(String(studentId));
        return [...s];
      });
    };
    // A student raised/lowered their hand — pin their tile + show ✋ to the coach.
    // Coach turned MY camera off — stop publishing (mirrors the mic model).
    const onCameraOff = () => {
      if (hostStateRef.current.isHost) return;
      setCameraRequest(false);
      if (lk.camOn) lk.toggleCam();
    };
    // Coach ASKED me to turn my camera on — consent popup, never forced.
    const onCameraRequest = () => {
      if (hostStateRef.current.isHost) return;
      setCameraRequest(true);
    };

    // Coach pressed "Fix video" on my tile.
    //
    // THE PROBLEM THIS SOLVES: when a student's tile goes black the only cure
    // used to be a page reload — and these students are children. They do not
    // know what "reload" means, so they fetch a parent, and the lesson stops.
    //
    // This republishes their camera from scratch (off, then on) without a
    // reload, without a permission prompt, and without the child doing
    // ANYTHING. No consent popup: it is not turning a camera on that was off,
    // it is repairing one that is already meant to be on — so it deliberately
    // does nothing if their camera is genuinely off.
    const onCameraRestart = () => {
      if (hostStateRef.current.isHost) return;

      // Everything below goes through lkRef, never the captured `lk`. This
      // handler is registered once inside an effect, so a direct `lk.camOn`
      // read is a stale closure — the previous version bailed out on it and
      // that is why pressing "fix video" often did nothing at all.
      (async () => {
        const cam = () => lkRef.current;
        try {
          // Republish via an EXPLICIT off→on, never two toggles: toggleCam
          // derives its target from the live published state, so two calls race
          // and can leave the camera OFF — the opposite of a repair.
          await cam().setCam(false);
          await new Promise(r => setTimeout(r, 400));   // let the device settle
          await cam().setCam(true);
        } catch {
          try { await cam().setCam(true); } catch { /* watchdog still running */ }
        }
        // Final guarantee. Whatever happened above, a student must never be
        // left dark by a button labelled "fix video". Checked against the LIVE
        // state, after the dust settles.
        setTimeout(() => {
          const c = lkRef.current;
          if (c && !c.camOn) { try { c.setCam(true); } catch { /* give up quietly */ } }
        }, 1200);
      })();
    };
    const onHand = ({ studentId, raised }) => {
      setRaisedHandIds(prev => {
        const s = new Set(prev.map(String));
        if (raised) s.add(String(studentId)); else s.delete(String(studentId));
        return [...s];
      });
    };
    const onRemoved = () => { setPhase('error'); setNote(tr('The coach didn\'t admit you to this class.')); };
    // Class over → the kept-for-review games go too (server drops them in the same
    // breath via clearSession in routes/coachLive.js). Nothing from the board or the
    // games is persisted.
    const onEnded = () => {
      setClassGames([]); setClassSpotlightId(null); setPlayEnded(false); setLeftClassGame(false);
      setWatchGameId(null);
      setPhase('ended'); lkDisconnectRef.current?.();
    };
    const onWaiting = () => { const { isHost: h, session: se } = hostStateRef.current; if (h && se) refreshWaitingRef.current?.(); };
    // The coach controls the stage — students follow whether the teaching board is shown.
    const onStage = ({ boardShown }) => { if (!hostStateRef.current.isHost) setShowBoard(!!boardShown); };
    // Zoom-style clock start: the first student arrived → the class clock began.
    // Update endsAt so the "Ends in" countdown starts ticking for everyone.
    const onClockStarted = ({ endsAt }) => {
      if (!endsAt) return;
      setSession(prev => prev ? { ...prev, endsAt, clockStarted: true } : prev);
    };
    socket.on('liveclass:clock-started', onClockStarted);
    socket.on('liveclass:tree', onTree);
    socket.on('liveclass:draw', onDraw);
    socket.on('liveclass:orientation', onOrientation);
    socket.on('liveclass:control', onControl);
    socket.on('liveclass:screenshare', onScreenShare);
    socket.on('liveclass:admitted', onAdmitted);
    socket.on('liveclass:removed', onRemoved);
    socket.on('liveclass:ended', onEnded);
    socket.on('liveclass:waiting-updated', onWaiting);
    socket.on('liveclass:stage', onStage);
    const onPuzzleStatus = ({ status }) => { if (!hostStateRef.current.isHost) setPuzzleStatus(status || ''); };
    socket.on('liveclass:puzzleStatus', onPuzzleStatus);
    // Split the relayed arrays back into the on-board layer and the side panel
    // (see sendWhiteboard). Untagged items are the on-board whiteboard.
    const onWhiteboard = ({ strokes, texts }) => {
      if (hostStateRef.current.isHost) return;
      const st = Array.isArray(strokes) ? strokes : [];
      const tx = Array.isArray(texts) ? texts : [];
      setWbStrokes(st.filter(x => !x?.layer));
      setWbTexts(tx.filter(x => !x?.layer));
      setPnStrokes(st.filter(x => x?.layer === 'panel'));
      setPnTexts(tx.filter(x => x?.layer === 'panel'));
      const ps = tx.find(x => x?.layer === 'panel-state');
      if (ps) setWbPanel({ open: !!ps.open, side: ps.side === 'right' ? 'right' : 'left', size: ['S', 'M', 'L'].includes(ps.size) ? ps.size : 'M' });
    };
    socket.on('liveclass:whiteboard', onWhiteboard);
    const onDebug = ({ on, host }) => {
      if (hostStateRef.current.isHost) return;
      if (on) { debugBeatRef.current = Date.now(); setDebugHost(host || null); } else setDebugHost(null);
    };
    const onDebugReport = ({ userId, name, report }) => {
      if (!hostStateRef.current.isHost || !userId) return;
      setDebugReports(prev => ({ ...prev, [userId]: { report, name } }));
    };
    socket.on('liveclass:debug', onDebug);
    socket.on('liveclass:debug-report', onDebugReport);
    socket.on('liveclass:muted', onMuted);
    socket.on('liveclass:unmute-request', onUnmuteRequest);
    socket.on('liveclass:mic-state', onMicState);
    socket.on('liveclass:hand', onHand);
    socket.on('liveclass:camera-off', onCameraOff);
    socket.on('liveclass:camera-request', onCameraRequest);
    socket.on('liveclass:camera-restart', onCameraRestart);
    // ── Play in class (classroom games) ──
    // Full state snapshot (start / join-resync): games + spotlight + clock flag.
    const onCgState = ({ games, spotlightGameId, hasClock }) => {
      const list = Array.isArray(games) ? games : [];
      setClassGames(list);
      setClassSpotlightId(spotlightGameId || null);
      setClassHasClock(!!hasClock);
      setGameOverPopup(null); // fresh game session → clear any stale result popup
      // Re-enter the game view ONLY if I'm a player in an ACTIVE game now (a real new
      // round). A resync that still shows my game finished must NOT drag me back in.
      const meId = String(myIdRef.current);
      const iHaveActiveGame = list.some(g => g.status === 'active' &&
        (String(g.white?.userId) === meId || String(g.black?.userId) === meId));
      if (iHaveActiveGame) setLeftClassGame(false);
      // A genuinely new round (anything active again) re-opens the game stage; a
      // resync of already-finished games must leave `playEnded` alone.
      if (list.some(g => g.status === 'active')) { setPlayEnded(false); setWatchGameId(null); }
    };
    // One game advanced (a move) — patch just that game for a live, no-flash update.
    const onCgGame = ({ gameId, fen, lastMove, clocks, moves, turn }) => {
      setClassGames(prev => prev.map(g => g.id === gameId
        ? { ...g, fen, lastMove, clocks: clocks || g.clocks, moves: moves || g.moves, turn: turn || g.turn }
        : g));
    };
    // Clock tick only (no move) — patch clocks so countdown stays live like lichess.
    const onCgClock = ({ gameId, clocks }) => {
      setClassGames(prev => prev.map(g => g.id === gameId ? { ...g, clocks } : g));
    };
    const onCgSpotlight = ({ gameId }) => setClassSpotlightId(gameId || null);
    const onCgOver = ({ gameId, result, winnerColor }) => {
      setClassGames(prev => prev.map(g => g.id === gameId
        ? { ...g, status: 'finished', result, winnerColor: winnerColor || null } : g));
      // If THIS finished game is one the current student is playing, pop a clear
      // result modal — beginners otherwise miss the tiny inline "game over" line.
      if (hostStateRef.current.isHost) return;
      const g = (classGamesRef.current || []).find(x => x.id === gameId);
      if (!g) return;
      const meId = String(myIdRef.current);
      const myC = String(g.white?.userId) === meId ? 'white'
        : String(g.black?.userId) === meId ? 'black' : null;
      if (!myC) return; // I'm a spectator of this game — no popup
      setGameOverPopup(buildGameOverPopup(myC, result, winnerColor));
    };
    // Play is over, but the games STAY so the coach can review them with the class
    // (and students can watch). `leftClassGame: true` is what moves everyone off
    // their own game board and back onto the shared teaching board — without it the
    // finished games would keep the stage and nobody would see the review.
    // The games are discarded when the CLASS ends (liveclass:ended → onEnded).
    const onCgEnded = ({ games } = {}) => {
      if (Array.isArray(games) && games.length) setClassGames(games);
      else setClassGames(prev => prev.map(g => g.status === 'active'
        ? { ...g, status: 'finished', result: g.result || tr('Stopped by coach') } : g));
      setClassSpotlightId(null);
      setGameOverPopup(null);
      setLeftClassGame(true);
      setPlayEnded(true);
    };
    socket.on('classgame:state', onCgState);
    socket.on('classgame:game', onCgGame);
    socket.on('classgame:clock', onCgClock);
    socket.on('classgame:spotlight', onCgSpotlight);
    socket.on('classgame:over', onCgOver);
    socket.on('classgame:ended', onCgEnded);
    // ── Simul ──
    const myId = myIdRef.current;
    // Lobby update — coach sees roster; a student who is invited but hasn't joined
    // gets the "Join simul?" popup.
    const onEngLobby = (payload) => {
      setEngineGame(payload);
      // Students opt in automatically. The coach already decided the class is
      // doing this, and a child who dismissed a "join?" popup by accident would
      // silently sit out the whole activity.
      if (!hostStateRef.current.isHost && payload?.status === 'lobby') {
        const joined = (payload.joined || []).map(String).includes(String(myIdRef.current));
        if (payload.sessionId && !joined) socket.emit('engine:join', { sessionId: payload.sessionId });
      }
    };
    const onEngState = (payload) => setEngineGame(payload);
    // Patch one board so the grid updates without re-rendering every board.
    const onEngBoard = ({ boardId, fen, lastMove, moves, turn }) => {
      setEngineGame(prev => prev ? { ...prev, boards: prev.boards.map(b => b.id === boardId
        ? { ...b, fen, lastMove, moves: moves || b.moves, turn: turn || b.turn } : b) } : prev);
    };
    const onEngOver = ({ boardId, result, winnerColor }) => {
      setEngineGame(prev => {
        if (!prev) return prev;
        const board = prev.boards.find(b => b.id === boardId);
        // Result popup only for the student whose OWN board finished.
        if (board && !hostStateRef.current.isHost && String(board.studentId) === String(myIdRef.current)) {
          setGameOverPopup(buildGameOverPopup(prev.studentColor, result, winnerColor));
        }
        return { ...prev, boards: prev.boards.map(b => b.id === boardId
          ? { ...b, status: 'finished', result, winnerColor: winnerColor || null } : b) };
      });
    };
    const onEngFocus = ({ boardId }) => setEngineGame(prev => prev ? { ...prev, spotlightBoardId: boardId } : prev);

    const onSimLobby = (payload) => {
      setSimul(payload);
      if (!hostStateRef.current.isHost) {
        const invited = (payload?.invited || []).map(String).includes(String(myIdRef.current));
        const joined = (payload?.joined || []).map(String).includes(String(myIdRef.current));
        setSimulJoinRequest(payload?.status === 'lobby' && invited && !joined);
      }
    };
    const onSimState = (payload) => { setSimul(payload); setSimulJoinRequest(false); };
    // One board advanced — patch just that board (no-flash live update).
    const onSimBoard = ({ boardId, fen, lastMove, moves, turn }) => {
      setSimul(prev => prev ? { ...prev, boards: prev.boards.map(b => b.id === boardId
        ? { ...b, fen, lastMove, moves: moves || b.moves, turn: turn || b.turn } : b) } : prev);
    };
    const onSimOver = ({ boardId, result, winnerColor }) => {
      setSimul(prev => {
        if (!prev) return prev;
        const board = prev.boards.find(b => b.id === boardId);
        // Popup only for the student whose OWN board just finished (not the coach,
        // not spectators). The student plays the opposite of the coach's colour.
        if (board && !hostStateRef.current.isHost && String(board.studentId) === String(myIdRef.current)) {
          const myC = prev.coachColor === 'white' ? 'black' : 'white';
          setGameOverPopup(buildGameOverPopup(myC, result, winnerColor));
        }
        return { ...prev, boards: prev.boards.map(b => b.id === boardId
          ? { ...b, status: 'finished', result, winnerColor: winnerColor || null } : b) };
      });
    };
    const onSimFocus = ({ boardId }) => setSimul(prev => prev ? { ...prev, activeBoardId: boardId } : prev);
    const onSimEnded = () => { setSimul(null); setSimulJoinRequest(false); setGameOverPopup(null); };
    socket.on('engine:lobby', onEngLobby);
    socket.on('engine:state', onEngState);
    socket.on('engine:board', onEngBoard);
    socket.on('engine:over', onEngOver);
    socket.on('engine:focus', onEngFocus);
    socket.on('simul:lobby', onSimLobby);
    socket.on('simul:state', onSimState);
    socket.on('simul:board', onSimBoard);
    socket.on('simul:over', onSimOver);
    socket.on('simul:focus', onSimFocus);
    socket.on('simul:ended', onSimEnded);
    return () => {
      socket.off('liveclass:tree', onTree); socket.off('liveclass:draw', onDraw); socket.off('liveclass:control', onControl);
      socket.off('liveclass:orientation', onOrientation);
      socket.off('liveclass:screenshare', onScreenShare);
      socket.off('liveclass:admitted', onAdmitted); socket.off('liveclass:removed', onRemoved);
      socket.off('liveclass:ended', onEnded); socket.off('liveclass:waiting-updated', onWaiting);
      socket.off('liveclass:stage', onStage);
      socket.off('liveclass:puzzleStatus', onPuzzleStatus);
      socket.off('liveclass:whiteboard', onWhiteboard);
      socket.off('liveclass:debug', onDebug);
      socket.off('liveclass:debug-report', onDebugReport);
      socket.off('liveclass:clock-started', onClockStarted);
      socket.off('liveclass:muted', onMuted); socket.off('liveclass:unmute-request', onUnmuteRequest);
      socket.off('liveclass:mic-state', onMicState); socket.off('liveclass:hand', onHand);
      socket.off('liveclass:camera-off', onCameraOff); socket.off('liveclass:camera-request', onCameraRequest); socket.off('liveclass:camera-restart', onCameraRestart);
      socket.off('classgame:state', onCgState); socket.off('classgame:game', onCgGame);
      socket.off('classgame:clock', onCgClock); socket.off('classgame:spotlight', onCgSpotlight);
      socket.off('classgame:over', onCgOver); socket.off('classgame:ended', onCgEnded);
      socket.off('engine:lobby', onEngLobby); socket.off('engine:state', onEngState);
      socket.off('engine:board', onEngBoard); socket.off('engine:over', onEngOver);
      socket.off('engine:focus', onEngFocus);
      socket.off('simul:lobby', onSimLobby); socket.off('simul:state', onSimState);
      socket.off('simul:board', onSimBoard); socket.off('simul:over', onSimOver);
      socket.off('simul:focus', onSimFocus); socket.off('simul:ended', onSimEnded);
    };
  }, [mode, params.joinCode, enterRoom, lk]);

  // ── Socket reconnect recovery ────────────────────────────────────────────────
  // When the socket drops (e.g. host/student internet blip) it leaves all rooms.
  // On reconnect we must re-join the session's socket room and, for the host,
  // re-fetch the waiting list + participants — otherwise the host rejoins "blind"
  // and can't see students. Admitted students simply re-join their room and stay
  // in the class (they are never bounced to waiting).
  useEffect(() => {
    const onReconnect = () => {
      const { isHost: h, session: se } = hostStateRef.current;
      if (!se) return;
      socket.emit('liveclass:join', { sessionId: se.id });
      if (h) refreshWaitingRef.current?.();
    };
    socket.on('connect', onReconnect);
    socket.io.on('reconnect', onReconnect);
    return () => { socket.off('connect', onReconnect); socket.io.off('reconnect', onReconnect); };
  }, []);

  // ── Host: poll/refresh the waiting list ──────────────────────────────────────
  const refreshWaiting = useCallback(async () => {
    if (!session) return;
    try { const r = await api.get(`/api/coach-live/sessions/${session.id}/waiting`); setWaiting(r.data.participants || []); }
    catch { /* */ }
  }, [session]);
  useEffect(() => { refreshWaitingRef.current = refreshWaiting; }, [refreshWaiting]);
  useEffect(() => {
    if (!isHost || !session) return;
    refreshWaiting();
    const id = setInterval(refreshWaiting, 8000);
    return () => clearInterval(id);
  }, [isHost, session, refreshWaiting]);

  // ── Host: a chime when a student arrives in the waiting room ─────────────────
  // The coach is often on another tab (YouTube, notes…), so this must be audible
  // there. WebAudio keeps playing in a background tab as long as the context was
  // unlocked by a click earlier — the coach has always clicked in the page by the
  // time students arrive, and we also unlock on the first pointer/key press. The
  // waiting list itself still refreshes in the background (the socket event fires
  // it), so the sound is driven by the list gaining a name. While the tab is hidden
  // and someone is still waiting it repeats every 25s, and the tab title flashes.
  const chimeCtxRef = useRef(null);
  const playChime = useCallback(() => {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!chimeCtxRef.current) chimeCtxRef.current = new AC();
      const ctx = chimeCtxRef.current;
      const go = () => {
        const t0 = ctx.currentTime;
        [[880, 0], [1175, 0.16], [1480, 0.32]].forEach(([f, d]) => {   // a bright rising three-note "ding-ding-ding"
          const o = ctx.createOscillator(); const g = ctx.createGain();
          o.type = 'sine'; o.frequency.value = f;
          g.gain.setValueAtTime(0.0001, t0 + d);
          g.gain.exponentialRampToValueAtTime(0.35, t0 + d + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.5);
          o.connect(g); g.connect(ctx.destination);
          o.start(t0 + d); o.stop(t0 + d + 0.55);
        });
      };
      if (ctx.state === 'suspended') ctx.resume().then(go).catch(() => {}); else go();
    } catch { /* no audio available */ }
  }, []);
  useEffect(() => {
    if (!isHost) return;
    const unlock = () => {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!chimeCtxRef.current) chimeCtxRef.current = new AC();
        if (chimeCtxRef.current.state === 'suspended') chimeCtxRef.current.resume();
      } catch { /* */ }
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  }, [isHost]);
  const seenWaitingRef = useRef(new Set());
  useEffect(() => {
    if (!isHost) return;
    const now = waiting.filter(w => w.state === 'waiting');
    const ids = new Set(now.map(w => String(w.studentId)));
    const fresh = now.filter(w => !seenWaitingRef.current.has(String(w.studentId)));
    seenWaitingRef.current = ids;          // someone who leaves and returns chimes again
    if (fresh.length > 0) playChime();
  }, [waiting, isHost, playChime]);
  // Reminder + title flash while the coach is away from this tab.
  const waitingCountForTitle = isHost ? waiting.filter(w => w.state === 'waiting').length : 0;
  useEffect(() => {
    if (!isHost || waitingCountForTitle === 0) return;
    const baseTitle = document.title;
    let flip = false;
    const titleId = setInterval(() => {
      flip = !flip;
      document.title = document.hidden && flip ? `🔔 ${waitingCountForTitle} waiting` : baseTitle;
    }, 1000);
    const remindId = setInterval(() => { if (document.hidden) playChime(); }, 25000);
    return () => { clearInterval(titleId); clearInterval(remindId); document.title = baseTitle; };
  }, [isHost, waitingCountForTitle, playChime]);

  // ── Host: load studies for the chosen source (mine / public / nexus) ─────────
  useEffect(() => {
    // 'endgames' is a pseudo-source handled entirely client-side (static JSON +
    // the premium picks API), so don't ask the studies endpoint for it.
    if (!isHost || studySource === 'endgames') return;
    let alive = true;
    setPickStudy(''); setPickChapter(''); setPositions([]);
    api.get(`/api/coach-live/studies?source=${studySource}`)
      .then(r => { if (alive) setStudies(r.data?.studies || []); })
      .catch(() => { if (alive) setStudies([]); });
    return () => { alive = false; };
  }, [isHost, studySource]);

  // When a study+chapter is chosen, load that chapter's positions.
  useEffect(() => {
    if (!isHost || !pickStudy || !pickChapter) { setPositions([]); return; }
    let alive = true;
    setPosLoading(true);
    api.get(`/api/coach-live/studies/${studySource}/${pickStudy}/${pickChapter}/positions`)
      .then(r => { if (alive) setPositions(r.data?.positions || []); })
      .catch(() => { if (alive) setPositions([]); })
      .finally(() => { if (alive) setPosLoading(false); });
    return () => { alive = false; };
  }, [isHost, studySource, pickStudy, pickChapter]);

  // Load courses / library on demand when their tab opens.
  useEffect(() => {
    if (!isHost || contentTab !== 'courses' || courses.length) return;
    api.get('/api/coach-live/courses').then(r => setCourses(r.data?.courses || [])).catch(() => {});
  }, [isHost, contentTab, courses.length]);
  useEffect(() => {
    if (!isHost || contentTab !== 'library' || libraryItems.length) return;
    api.get('/api/coach-live/library').then(r => setLibraryItems(r.data?.items || [])).catch(() => {});
  }, [isHost, contentTab, libraryItems.length]);
  useEffect(() => {
    if (!isHost || contentTab !== 'puzzles' || puzzleThemes.length) return;
    api.get('/api/coach-live/puzzle/themes').then(r => setPuzzleThemes(r.data?.themes || [])).catch(() => {});
  }, [isHost, contentTab, puzzleThemes.length]);

  // Endgames: load the family index once, plus any premium picks the coach can
  // actually use. A coach without premium simply gets no premium section.
  useEffect(() => {
    if (!isHost || contentTab !== 'studies' || studySource !== 'endgames' || egFamilies.length) return;
    api.get('/api/public/endgames/index.json')
      .then(r => setEgFamilies(r.data?.families || []))
      .catch(() => setEgFamilies([]));
    api.get('/api/endgame-trainer/positions')
      .then(r => {
        // Keep the family GROUPING (the coach picks a type first, same as browse).
        // Only usable picks are kept — the API marks the rest `locked`.
        const fams = r.data?.families || {};
        const grouped = {};
        for (const [fam, picks] of Object.entries(fams)) {
          const usable = (picks || []).filter(p => !p.locked);
          if (usable.length) grouped[fam] = usable;
        }
        setEgPremium(grouped);
      })
      .catch(() => setEgPremium({}));
  }, [isHost, contentTab, studySource, egFamilies.length]);

  // Load one family's positions when the coach picks it.
  useEffect(() => {
    if (!egFamily) { setEgList([]); return; }
    let alive = true;
    setEgLoading(true);
    api.get(`/api/public/endgames/${egFamily}.json`)
      .then(r => { if (alive) setEgList(Array.isArray(r.data) ? r.data.slice(0, 200) : []); })
      .catch(() => { if (alive) setEgList([]); })
      .finally(() => { if (alive) setEgLoading(false); });
    return () => { alive = false; };
  }, [egFamily]);


  // ── Board resize (drag the corner triangle) — same as the study/analysis board ──
  // Track viewport height so we can auto-grow the board in fullscreen for viewers.
  const [vpH, setVpH] = useState(typeof window !== 'undefined' ? window.innerHeight : 800);
  const [vpW, setVpW] = useState(typeof window !== 'undefined' ? window.innerWidth : 1280);
  useEffect(() => {
    const onR = () => { setVpH(window.innerHeight); setVpW(window.innerWidth); };
    window.addEventListener('resize', onR);
    document.addEventListener('fullscreenchange', onR);
    return () => { window.removeEventListener('resize', onR); document.removeEventListener('fullscreenchange', onR); };
  }, []);
  // Top bar collapse (phones / fullscreen): the bar wraps into several rows on a small
  // screen and eats board height. Collapsing it leaves a small ▼ tab and gives that
  // height to the board. barH is the bar's measured height.
  const [barCollapsed, setBarCollapsed] = useState(false);
  const [barH, setBarH] = useState(62);
  const barObsRef = useRef(null);
  const attachBarObserver = useCallback((el) => {
    if (barObsRef.current) { barObsRef.current.disconnect(); barObsRef.current = null; }
    if (el && typeof ResizeObserver !== 'undefined') {
      const read = () => { if (el.offsetHeight > 0) setBarH(el.offsetHeight); };   // 0 = hidden: keep the last real height
      const ro = new ResizeObserver(read);
      ro.observe(el);
      barObsRef.current = ro;
      read();
    }
  }, []);
  // On narrow screens the stage + rail can't sit side by side, so let them stack
  // (wrap) instead of forcing the video rail off-screen.
  const isNarrow = vpW < 1000;
  // PHONE LAYOUT (owner's spec 2026-11-27): stacked, top to bottom —
  //   1. the chessboard, as big as the screen allows (full width, capped by
  //      the screen height),
  //   2. the moves card under it, same width,
  //   3. the class videos in the remaining space: a flexible grid that fills the
  //      width and adds columns as more students join (not a fixed 300px rail,
  //      which used to stack every student one-per-row bigger than the board).
  const isPhone = vpW < 700;
  // Board box adds 34px of padding; page padding 8px each side + a little slack.
  const phoneBoardMax = vpW - (34 + 16 + 6);
  // The host/controller keeps their draggable size. A VIEWER (student) can't drag,
  // so their board AUTO-FITS the available height — and grows big in fullscreen.
  // vpW/vpH (not window.*) so this recomputes on resize and fullscreen changes.
  // Width the OTHER stage columns need, so the board can give way to them instead
  // of overflowing. The positions/lessons list only exists for the host and only on
  // tabs that populate it — when it appears the board must shrink to make room.
  const posListShown = isHost && (
    (contentTab === 'courses' && !!pickCourse) ||
    (contentTab === 'library' && libraryItems.length > 0) ||
    (contentTab === 'studies' && positions.length > 0)
  );
  const posListW = posListShown ? 194 : 0;            // 180 + column gap
  // Videos detached (floating, hidden or popped out) → the right rail is empty, so
  // the Stockfish + Moves cards take that freed width instead of leaving a gap.
  // Only the host can detach; `vMode` further down forces 'dock' for everyone else.
  const videosDetached = isHost && videoMode !== 'dock';
  // The moves/engine cards narrow when the positions list is on screen so the three
  // columns share the width, and widen when the video rail goes away.
  const movesCardW = videosDetached ? (posListShown ? 340 : 400)
                                    : (posListShown ? 250 : 300);
  const movesColW = movesCollapsed ? 60 : movesCardW + 54;   // + card padding
  // On a phone the moves card sits UNDER the board at the full page width
  // (vpW-based; isPhone is computed further down).
  const phoneMovesW = Math.max(200, vpW - (16 + 6));
  // The video rail's own width — zero once the videos are detached, since the rail
  // then has no thumbnails to hold.
  const railW = videosDetached ? 0 : (movesCollapsed ? 380 : 300) + 16;
  // Everything the board is competing with, plus page padding.
  const sideCols = posListW + movesColW + railW + 60;

  // Students don't get the host's positions list or content panel, so their board
  // only competes with the moves card and the video rail — `sideCols` includes the
  // host-only columns and was making their board smaller than it needed to be.
  // The vertical reserve is also smaller for them (no content panel below the
  // board), and the ceiling is raised so a big monitor gets a genuinely big board.
  // Side whiteboard panel: its width + the row gap. On narrow screens the row
  // wraps (panel stacks above/below the board), so it takes no width there.
  const wbPanelW = wbPanel.open && !isNarrow ? wbPanelWidth(wbPanel.size, vpW) + 14 : 0;
  const viewerSideCols = (movesCollapsed ? 60 : 354) + (videosDetached ? 0 : 316) + 60 + wbPanelW;
  // Vertical reserve: ~62px topbar + 28px body padding + ~26px caption row under
  // the board. The old 170 was over-generous and left visible dead space below.
  const barGain = barCollapsed ? Math.max(barH, 62) - 6 : 0;   // height freed by collapsing the bar
  const viewerFit = isPhone
    ? Math.max(220, Math.min(vpH - 118 + barGain, phoneBoardMax))
    : Math.max(320, Math.min(vpH - 118 + barGain, vpW - viewerSideCols, 900));
  // The host/controller's dragged width is CLAMPED to what actually fits on screen.
  // Without this a stored/dragged size larger than the viewport pushed the top rank
  // off the top of the stage, and shrinking the board couldn't recover it.
  // The controller's dragged size is respected. We only stop it running off the
  // VIEWPORT — deliberately not `vpW - sideCols`, because that reserve (positions
  // list + moves card + video rail) is bigger than the slack on a laptop, so the
  // clamp snapped every drag straight back and the board looked un-resizable.
  // The stage scrolls if the coach makes it genuinely huge; that's their choice.
  // The coach's dragged size WINS. Only the viewport bounds it, so the board can
  // grow until it genuinely won't fit the screen.
  //
  // `sideCols` (positions list + moves card + video rail) deliberately does NOT cap
  // this: it's 730–874px, which on a laptop leaves a ceiling at or below the board's
  // own starting size — so the board hit an invisible wall part-way through a drag.
  // The stage scrolls horizontally instead, which is the coach's choice to make.
  // `sideCols` still drives the VIEWER auto-fit below, where the layout decides.
  const controlFit = isPhone
    ? Math.max(220, Math.min(vpH - 120 + barGain, phoneBoardMax))
    : Math.max(280, Math.min(boardWidth, vpH - 120 + barGain, vpW - 120));
  const shownBoardW = iControl ? controlFit : viewerFit;

  // When the positions list first appears, shrink the board ONCE to make room for
  // it. This is a nudge, not a cap: the coach can immediately drag back to any size
  // they like, and re-opening the list won't fight them.
  const shrunkForListRef = useRef(false);
  useEffect(() => {
    if (!iControl) return;
    if (posListShown && !shrunkForListRef.current) {
      shrunkForListRef.current = true;
      const room = Math.max(380, vpW - sideCols);
      setBoardWidth(w => (w > room ? room : w));
    } else if (!posListShown) {
      shrunkForListRef.current = false;   // arm again for the next time it opens
    }
  }, [posListShown, iControl, vpW, sideCols]);
  // Same one-time nudge when the side whiteboard opens or grows: shrink the
  // coach's board only if the panel would otherwise push it onto its own line.
  // The coach can drag the board bigger again straight away.
  useEffect(() => {
    if (!isHost || !wbPanelW) return;
    const room = Math.max(320, vpW - sideCols - wbPanelW);
    setBoardWidth(w => (w > room ? room : w));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, wbPanelW]);
  // Rendered left or right of the board column (see the stage row).
  const wbPanelEl = (
    <WhiteboardPanel
      isHost={isHost} size={wbPanel.size} side={wbPanel.side} vpW={vpW}
      strokes={pnStrokes} texts={pnTexts} onUpdate={onPanelUpdate}
      onSize={size => changeWbPanel({ size })}
      onSide={() => changeWbPanel({ side: wbPanel.side === 'left' ? 'right' : 'left' })}
      onClose={() => changeWbPanel({ open: false })}
    />
  );
  // The Chessboard reserves a coordinate gutter on the labelled sides only
  // (bottom+left), so the on-screen box is the board plus one gutter. Use this for
  // the column width and the Moves-panel height so everything lines up.
  const boardBoxSize = shownBoardW + 34;

  // Apply a new tree+path locally and broadcast to the class.
  // `keepFlip` preserves the coach's manual orientation (e.g. after each move);
  // omit it when loading a brand-new position so the board auto-orients.
  const applyTree = (t, p, keepFlip) => {
    setTree(t); setTreePath(p); broadcastTree(t, p); clearDrawings();
    if (!keepFlip) setFlipOverride(null);
  };
  // Clear drawn arrows/highlights (on a move or navigation) and tell everyone.
  const clearDrawings = () => {
    setDrawArrows([]); setDrawHighlights({});
    if (session) socket.emit('liveclass:draw', { sessionId: session.id, arrows: [], highlights: {} });
  };

  // Normalize SAN for comparison (strip check/mate marks, lowercase).
  const normSan = (s) => String(s || '').replace(/[+#]/g, '').toLowerCase();

  // Put one puzzle on the board: its FEN as a fresh tree, in "puzzle mode" so
  // moves are checked against the solution.
  const showPuzzle = (pz, mode) => {
    setPuzzle(pz); setPuzzleMode(mode); setPuzzleStep(0); broadcastPuzzleStatus('');
    applyTree(buildTreeFromPgn(`[FEN "${pz.fen}"]\n\n*`), []);
    if (!showBoard) toggleBoard();
  };

  // Load a SET of PUZZLE_SET_SIZE puzzles for the coach's current choice (level,
  // theme or piece count) and show the first (host only). The set's filters are
  // frozen in puzzleSet.params, so Next keeps serving the SAME topic even if the
  // dropdowns are changed meanwhile; picking a new choice and pressing its load
  // button starts a new set.
  const loadPuzzle = async (mode, frozenParams) => {
    if (!isHost) return;
    cancelPuzzleReply();
    broadcastPuzzleStatus(''); setPuzzleStep(0);
    let params;
    if (frozenParams) {
      params = new URLSearchParams(frozenParams);
    } else {
      params = new URLSearchParams({ min: String(ratingMin), max: String(ratingMax) });
      if (mode === 'theme' && puzzleTheme) params.set('theme', puzzleTheme);
      if (mode === 'pieces' && puzzlePieces) params.set('pieces', puzzlePieces);
    }
    const base = params.toString();       // the topic, without count/exclude
    params.set('count', String(PUZZLE_SET_SIZE));
    // Never hand back the set just played (or the puzzle on the board).
    const recent = [...(puzzleSet?.items || []).map(p => p.id), puzzle?.id].filter(Boolean);
    if (recent.length) params.set('exclude', [...new Set(recent)].join(','));
    try {
      const r = await api.get(`/api/coach-live/puzzle/next?${params.toString()}`);
      // Older servers return a single `puzzle`; treat it as a set of one.
      const items = (r.data?.puzzles || (r.data?.puzzle ? [r.data.puzzle] : [])).filter(p => p?.fen);
      if (!items.length) { setPuzzleStatus('none'); return; }
      setPuzzleSet({ items, idx: 0, mode, params: base });
      showPuzzle(items[0], mode);
    } catch { broadcastPuzzleStatus('none'); }
  };

  // Next ▶ — the next puzzle in the set; after the last one, a fresh set on
  // the same topic.
  const nextPuzzle = () => {
    if (!isHost || !puzzleSet) return;
    const idx = puzzleSet.idx + 1;
    if (idx < puzzleSet.items.length) {
      cancelPuzzleReply();
      setPuzzleSet({ ...puzzleSet, idx });
      showPuzzle(puzzleSet.items[idx], puzzleSet.mode);
      return;
    }
    loadPuzzle(puzzleSet.mode, puzzleSet.params);
  };

  // Solved = the line ran out, or it ended early in a mate (status is set then too).
  const puzzleDone = !!puzzle && (puzzleStatus === 'solved' || puzzleStep >= (puzzle.solution?.length || 0));

  // Exit puzzle mode back to free study.
  const exitPuzzle = () => { cancelPuzzleReply(); setPuzzle(null); setPuzzleMode(null); setPuzzleSet(null); broadcastPuzzleStatus(''); setPuzzleStep(0); };
  // Loading ANY other content (study position, game, FEN/PGN, reset) ends the
  // puzzle. Previously only the Exit button did: after going back to Studies the
  // old puzzle stayed active, so onDrop checked every coach move against its
  // solution — each move was rejected and "Wrong" was sent to the whole class
  // until a page reload cleared it.
  const endPuzzleIfActive = () => { if (puzzle) exitPuzzle(); };

  const broadcastPuzzleStatus = (s) => {
    setPuzzleStatus(s);
    if (isHost && session) socket.emit('liveclass:puzzleStatus', { sessionId: session.id, status: s });
  };

  // ── Host/controller move ─────────────────────────────────────────────────────
  // In PUZZLE mode: check the move against the solution, auto-play the reply, show
  // right/wrong. Otherwise: free-style move that branches into the shared tree.
  const onDrop = (from, to, promotion) => {
    if (!iControl) return false;
    if (puzzleReplyTimerRef.current) return false; // opponent's reply is on its way
    const c = new Chess(curFen);
    let mv;
    try { mv = c.move({ from, to, promotion: promotion || 'q' }); } catch { return false; }
    if (!mv) return false;

    // Puzzle checking (only while a puzzle is loaded and still unsolved). Once it is
    // solved the board is a free study board, like Healthy Mix: without this the
    // solution was exhausted, every move compared against `undefined`, and the
    // class could not explore the final position at all.
    if (puzzle && puzzle.solution && puzzle.solution.length && !puzzleDone) {
      const expected = puzzle.solution[puzzleStep];
      const isRightMove = normSan(mv.san) === normSan(expected) || c.isCheckmate();
      if (!isRightMove) {
        // Wrong — flash red, don't commit the move (board stays at the puzzle pos).
        broadcastPuzzleStatus('wrong');
        setTimeout(() => broadcastPuzzleStatus(''), 1200);
        return false;
      }
      // Correct solver move — commit it now; the opponent's reply follows after
      // a short pause so everyone sees it as its own move.
      const stepAfter = puzzleStep + 1;
      const cloned = JSON.parse(JSON.stringify(tree));
      const res = addMove(cloned, treePath, { san: mv.san, fen: c.fen(), from: mv.from, to: mv.to });
      applyTree(res.root, res.path, true);
      const finished = stepAfter >= puzzle.solution.length || c.isCheckmate();
      if (finished) {
        setPuzzleStep(puzzle.solution.length);
        broadcastPuzzleStatus('solved');
        return true;
      }
      setPuzzleStep(stepAfter);
      broadcastPuzzleStatus('correct');
      const reply = puzzle.solution[stepAfter];
      const afterFen = c.fen();
      puzzleReplyTimerRef.current = setTimeout(() => {
        puzzleReplyTimerRef.current = null;
        let rmv = null;
        const rc = new Chess(afterFen);
        try { rmv = rc.move(reply); } catch { rmv = null; }
        if (!rmv) {
          // The reply can't be played — end the puzzle instead of leaving the
          // class waiting for a move that will never come.
          setPuzzleStep(puzzle.solution.length);
          broadcastPuzzleStatus('solved');
          return;
        }
        const withReply = addMove(JSON.parse(JSON.stringify(res.root)), res.path,
          { san: rmv.san, fen: rc.fen(), from: rmv.from, to: rmv.to });
        applyTree(withReply.root, withReply.path, true);
        const done = stepAfter + 1 >= puzzle.solution.length || rc.isCheckmate();
        setPuzzleStep(done ? puzzle.solution.length : stepAfter + 1);
        broadcastPuzzleStatus(done ? 'solved' : '');
      }, 550);
      return true;
    }

    // Free-style: branch into the shared study tree.
    const cloned = JSON.parse(JSON.stringify(tree));
    const { root, path } = addMove(cloned, treePath, { san: mv.san, fen: c.fen(), from: mv.from, to: mv.to });
    applyTree(root, path, true);
    return true;
  };

  // Play a move the coach clicked in the opening explorer onto the SHARED board,
  // so the class sees it like any other move. Takes SAN because that is what the
  // explorer returns; chess.js resolves it to from/to for the move tree.
  const playExplorerMove = (san) => {
    if (!iControl) return;
    let c, mv;
    try {
      c = new Chess(curFen);
      mv = c.move(san);
    } catch { return; }
    if (!mv) return;
    const cloned = JSON.parse(JSON.stringify(tree));
    const { root, path } = addMove(cloned, treePath, { san: mv.san, fen: c.fen(), from: mv.from, to: mv.to });
    applyTree(root, path, true);
  };

  // Jump to any node (clicking the SAN notation) — syncs to everyone.
  const goToPath = (p) => { setTreePath(p); broadcastTree(tree, p); clearDrawings(); };
  const stepBack = () => { if (treePath.length) goToPath(treePath.slice(0, -1)); };
  const stepFwd = () => {
    const n = nodeAtPath(tree, treePath);
    if (n && n.children.length) goToPath([...treePath, n.children[0].id]);
  };
  const goStart = () => goToPath([]);
  const goEnd = () => goToPath(getMainlinePath(tree));

  // ── Keyboard move navigation (←/→ step, Home/End jump) ──────────────────────
  // The on-screen ⏮ ◀ ▶ ⏭ buttons were the ONLY way to walk the line, so a coach
  // teaching a game had to keep clicking. These call the same handlers.
  // Only whoever controls the board (host, or a student given control) can move
  // it — the same `iControl` gate the buttons use — so a student pressing an
  // arrow never drags the class off the coach's position.
  // The handlers are re-created every render, so they're read through a ref and
  // the listener itself is attached once.
  const navRef = useRef({});
  navRef.current = { stepBack, stepFwd, goStart, goEnd, iControl };
  useEffect(() => {
    const onKey = (e) => {
      if (!navRef.current.iControl) return;
      // Never hijack typing (chat, FEN/PGN box, study names) or browser shortcuts.
      const t = e.target;
      const tag = t?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'ArrowLeft')       { e.preventDefault(); navRef.current.stepBack(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); navRef.current.stepFwd(); }
      else if (e.key === 'Home')       { e.preventDefault(); navRef.current.goStart(); }
      else if (e.key === 'End')        { e.preventDefault(); navRef.current.goEnd(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Host-only: show/hide the teaching board for EVERYONE (broadcast via socket).
  const toggleBoard = () => {
    const next = !showBoard;
    setShowBoard(next);
    if (session) socket.emit('liveclass:stage', { sessionId: session.id, boardShown: next });
  };

  // ── Play in class: socket emit helpers + derived views ──
  const cgStart = (timeControl, pairings) => {
    if (session) socket.emit('classgame:start', { sessionId: session.id, timeControl, pairings });
  };
  const cgMove = (gameId, from, to, promotion) => {
    if (session) socket.emit('classgame:move', { sessionId: session.id, gameId, from, to, promotion });
  };
  const cgSpotlight = (gameId) => {
    if (session) socket.emit('classgame:spotlight', { sessionId: session.id, gameId });
  };
  const cgResign = (gameId) => {
    if (session) socket.emit('classgame:resign', { sessionId: session.id, gameId });
  };
  const cgEndAll = () => {
    if (session) socket.emit('classgame:end-all', { sessionId: session.id });
  };
  // Games are live when at least one exists; the class is "in a game session".
  const classGamesActive = classGames.length > 0;
  // The game THIS user is a player in (student view). null for coach/spectators.
  // Only an ACTIVE game counts: once my game is over I stop being "a player with a
  // board" and become a spectator, so I fall through to the watch view below and can
  // follow a classmate's game while they finish. Without the status check a student
  // stayed pinned to their own dead board until the coach ended every game.
  const iAmIn = (g) => String(g.white?.userId) === String(myId) || String(g.black?.userId) === String(myId);
  const myGame = !isHost ? classGames.find(g => iAmIn(g) && g.status === 'active') : null;
  const myColor = myGame ? (String(myGame.white?.userId) === String(myId) ? 'white' : 'black') : null;
  // My own game once it's over — used to offer "watch a classmate" after finishing.
  const myFinishedGame = !isHost ? classGames.find(g => iAmIn(g) && g.status !== 'active') : null;
  // The board non-players (and the class at large) watch — the coach's spotlight.
  // Never offer MY OWN finished game as the thing to watch: prefer the coach's
  // spotlight, else any other game that is still running.
  // My own pick (if I chose one and it's still around) wins over the coach's
  // spotlight; otherwise follow the spotlight, then any other live game.
  const spotlightGame = (watchGameId && classGames.find(g => g.id === watchGameId))
    || classGames.find(g => g.id === classSpotlightId)
    || classGames.find(g => g.status === 'active' && !iAmIn(g))
    || classGames.find(g => !iAmIn(g))
    || null;
  // Other people's games I can watch while waiting (live ones first).
  const watchableGames = classGames.filter(g => !iAmIn(g) && g.status === 'active');
  // Are any games still running? Drives the "watch until everyone finishes" view.
  const anyGameActive = classGames.some(g => g.status === 'active');

  // ── Simul: emit helpers + derived views ──
  // ── Engine game (whole class vs Stockfish from one position) ──
  // `startFen` comes from the board editor already on this page.
  const engineCreate = (startFen, studentColor, skill) => {
    if (session) socket.emit('engine:create', { sessionId: session.id, startFen, studentColor, skill });
  };
  const engineJoin  = () => { if (session) socket.emit('engine:join',  { sessionId: session.id }); };
  const engineStart = () => { if (session) socket.emit('engine:start', { sessionId: session.id }); };
  const engineFocus = (boardId) => { if (session) socket.emit('engine:focus', { sessionId: session.id, boardId }); };
  // End play but KEEP the boards on screen for review. Clearing the state here
  // was why a coach could review games while they ran, then had nothing left the
  // moment they ended the activity. The server keeps them too (engine:end no
  // longer deletes the session's games), so a reconnect still gets them.
  const engineEnd   = () => { if (session) socket.emit('engine:end',   { sessionId: session.id }); };
  // Explicitly clear the finished activity once the coach is done reviewing.
  const engineClear = () => setEngineGame(null);

  const simulCreate = (coachColor) => { if (session) socket.emit('simul:create', { sessionId: session.id, coachColor }); };
  const simulJoin = () => { if (session) socket.emit('simul:join', { sessionId: session.id }); setSimulJoinRequest(false); };
  const simulStart = () => { if (session) socket.emit('simul:start', { sessionId: session.id }); };
  const simulMove = (boardId, from, to, promotion) => { if (session) socket.emit('simul:move', { sessionId: session.id, boardId, from, to, promotion }); };
  const simulFocus = (boardId) => { if (session) socket.emit('simul:focus', { sessionId: session.id, boardId }); };
  const simulResign = (boardId) => { if (session) socket.emit('simul:resign', { sessionId: session.id, boardId }); };
  const simulEnd = () => { if (session) socket.emit('simul:end', { sessionId: session.id }); };
  const simulActive = simul?.status === 'active';
  // The student's own board (they joined), or null → they spectate.
  const mySimulBoard = (!isHost && simul?.boards)
    ? simul.boards.find(b => String(b.studentId) === String(myId)) : null;
  // Coach plays coachColor on every board; a joined student plays the other color.
  const myStudentColor = simul?.coachColor === 'white' ? 'black' : 'white';
  // The board on the coach's/spectators' stage — the coach's active board.
  const simulActiveBoard = simul?.boards?.find(b => b.id === simul.activeBoardId) || simul?.boards?.[0] || null;

  // Load a PGN (a game) as a fresh study tree — coach can then free-style/branch.
  const loadPgnIntoTree = (pgn) => {
    endPuzzleIfActive();
    const t = buildTreeFromPgn(pgn || '');
    applyTree(t, []); // start at the initial position; step forward through the game
    if (!showBoard) toggleBoard();
  };
  // Review a finished Play-in-class game on the shared teaching board: turn its SAN
  // move list into PGN movetext, load it onto the synced board (whole class sees it),
  // and close the Activities panel so the board is front and centre.
  // Review a student's engine game on the teaching board — same destination as
  // reviewClassGame below, so both activities behave identically for the coach.
  const reviewEngineBoard = (board) => {
    const pgn = engineBoardToPgn(board, engineGame);
    if (!pgn) return;
    loadPgnIntoTree(pgn);
    setShowActivities(false);
  };

  const reviewClassGame = (game) => {
    const pgn = classGameToPgn(game);
    if (!pgn) return;
    loadPgnIntoTree(pgn);
    setShowActivities(false); // leave the Activities view so the board is the focus
  };
  // Load a single FEN position as a fresh tree rooted at that position.
  const setBoardFen = (fen) => {
    let start;
    try { start = new Chess(fen).fen(); } catch { return false; }
    endPuzzleIfActive();
    // A one-node tree whose root IS the position; moves branch from here.
    const t = buildTreeFromPgn(`[FEN "${start}"]\n\n*`);
    applyTree(t, []);
    if (!showBoard) toggleBoard();
    return true;
  };

  const loadMasterGame = async (id) => {
    try {
      const r = await api.get(`/api/coach-live/master-game/${id}/pgn`);
      if (r.data?.pgn) loadPgnIntoTree(r.data.pgn);
    } catch { /* ignore */ }
  };

  // Fetch a student's recent Lichess / Chess.com games (raw, no analysis).
  const fetchStudentGames = async () => {
    const u = gameUser.trim();
    if (!u) return;
    setGamesLoading(true); setGamesErr(''); setFetchedGames([]);
    try {
      const r = await api.get('/api/coach-live/import-games', {
        params: { platform: gamePlatform, username: u, max: gameMax },
      });
      setFetchedGames(Array.isArray(r.data?.games) ? r.data.games : []);
    } catch (e) {
      setGamesErr(e.response?.data?.message || 'Could not fetch games.');
    } finally { setGamesLoading(false); }
  };

  // Load a fetched game onto the live board (syncs to all students via applyTree).
  const loadFetchedGame = (g) => {
    if (g?.pgn) loadPgnIntoTree(g.pgn);
  };

  // Search the saved master-games collection. Supports a plain player name, a
  // "Fischer vs Spassky" pairing (matched as both players in the same game), or an
  // opening name. The list endpoint returns light rows only — no PGN — so loading
  // a game onto the board goes through loadMasterGame(id).
  // Families, once. Reuses the same /filters endpoint the Master Games pages
  // already call, so the classroom offers exactly the openings that exist.
  useEffect(() => {
    let alive = true;
    api.get('/api/master-games/filters')
      .then(r => { if (alive) setMgFamilies(r.data?.families || []); })
      .catch(() => { /* the free-text box still works without it */ });
    return () => { alive = false; };
  }, []);

  // Variations for the chosen family, from the /variations endpoint that
  // already existed for this exact purpose and was never wired up here.
  useEffect(() => {
    if (!mgFamily) { setMgVariations([]); setMgVariation(''); return; }
    let alive = true;
    setMgVariation('');
    api.get(`/api/master-games/variations?family=${encodeURIComponent(mgFamily)}`)
      .then(r => { if (alive) setMgVariations(r.data?.variations || []); })
      .catch(() => { if (alive) setMgVariations([]); });
    return () => { alive = false; };
  }, [mgFamily]);

  const searchMasterGames = async () => {
    const q = mgQuery.trim();
    // In OPENING mode the dropdowns are the input, so an empty text box is fine
    // — but a search with nothing chosen at all still has nothing to do.
    if (mgField === 'opening' ? !(mgFamily || mgVariation) : !q) return;
    setMgLoading(true); setMgErr(''); setMgList([]);
    try {
      const params = new URLSearchParams({ limit: '30' });
      if (mgField === 'opening') {
        // A variation is the more specific of the two, so it wins when set.
        // Both are values the server itself supplied, so the exact-match filter
        // in buildQuery() is guaranteed to hit.
        if (mgVariation) params.set('opening', mgVariation);
        else params.set('family', mgFamily);
      } else {
        // "A vs B" → filter by A, then keep rows where B is the other player.
        const vs = q.split(/\s+vs\.?\s+/i);
        params.set('player', vs[0].trim());
      }
      const r = await api.get(`/api/master-games?${params.toString()}`);
      let games = r.data?.games || [];
      const vs = q.split(/\s+vs\.?\s+/i);
      if (mgField === 'player' && vs.length === 2) {
        const b = vs[1].trim().toLowerCase();
        games = games.filter(g =>
          String(g.white || '').toLowerCase().includes(b) ||
          String(g.black || '').toLowerCase().includes(b));
      }
      setMgList(games);
      if (!games.length) setMgErr(tr('No master games matched that search.'));
    } catch (e) {
      setMgErr(e.response?.data?.error || 'Could not search master games.');
    } finally { setMgLoading(false); }
  };

  // Smart-load a course lesson / library item by its kind.
  const loadItem = async (item) => {
    if (!item) return;
    if (item.kind === 'position' && item.fen) { setBoardFen(item.fen); return; }
    if (item.kind === 'game' && item.masterGameId) { await loadMasterGame(item.masterGameId); return; }
    if (item.kind === 'study' && item.studyId && item.chapterId) {
      try {
        const r = await api.get(`/api/coach-live/studies/${item.source || 'mine'}/${item.studyId}/${item.chapterId}/positions`);
        setPositions(r.data?.positions || []);
        if (!showBoard) toggleBoard();
      } catch { /* ignore */ }
    }
  };

  // Host loads pasted FEN or PGN.
  const loadPosition = () => {
    setLoadErr('');
    const text = loadText.trim();
    if (!text) return;
    const looksFen = /\//.test(text) && !/\d+\.\s/.test(text) && text.split(/\s+/).length <= 8;
    if (looksFen) {
      if (!setBoardFen(text)) setLoadErr(tr('That doesn’t look like a valid FEN.'));
      return;
    }
    try {
      const c = new Chess(); c.loadPgn(text); // validate
      loadPgnIntoTree(c.pgn());
    } catch {
      setLoadErr(tr('Could not read that FEN/PGN. Check and try again.'));
    }
  };

  const resetBoard = () => { endPuzzleIfActive(); applyTree(buildTreeFromPgn(''), []); };

  // ── Board editor (reused PositionEditor pieces) ──────────────────────────────
  const openEditor = () => {
    // Seed the editor from the current board position.
    try { setEditorChess(new Chess(curFen, { skipValidation: true })); } catch { setEditorChess(new Chess()); }
    setEditorPiece(undefined);
    setEditorOpen(true);
  };
  const editorFenChange = (fen) => {
    try { setEditorChess(new Chess(fen, { skipValidation: true })); } catch { /* */ }
  };
  const editorClear = () => setEditorChess(new Chess('8/8/8/8/8/8/8/8 w - - 0 1', { skipValidation: true }));
  const editorStart = () => setEditorChess(new Chess());
  // Push the edited position to the live board (validate king count first).
  const editorLoad = () => {
    const b = editorChess.board(); let wk = 0, bk = 0;
    for (const row of b) for (const sq of row) { if (sq?.type === 'k') { sq.color === 'w' ? wk++ : bk++; } }
    if (wk !== 1 || bk !== 1) { setLoadErr(tr('Each side needs exactly one king.')); return; }
    setLoadErr('');
    setBoardFen(editorChess.fen());
    setEditorOpen(false);
  };

  // ── Save the current board position into one of the coach's own studies ──────
  // Open the save panel and (re)load the coach's own studies to pick from.
  const openSavePanel = () => {
    setSaveMsg(''); setSaveOpen(true);
    api.get('/api/coach-live/studies?source=mine')
      .then(r => setMyStudies(r.data?.studies || []))
      .catch(() => setMyStudies([]));
  };
  // ── Homework capture ────────────────────────────────────────────────────────
  // Snapshot whatever is on the board right now. Cheap and non-blocking so the
  // coach can keep teaching; nothing is sent until they hit Send.
  const addPositionToHomework = () => {
    const fen = curFen;
    if (!fen) return;
    setHwPositions(prev => (
      prev.some(p => p.fen === fen)                 // don't add the same board twice
        ? prev
        : [...prev, { fen, tag: '', moves: 1 }]
    ));
    setHwMsg('');
  };
  const removeHwPosition = (i) => setHwPositions(prev => prev.filter((_, idx) => idx !== i));
  const updateHwPosition = (i, patch) =>
    setHwPositions(prev => prev.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));

  // Students who are in the meeting RIGHT NOW — the assignment audience. Read
  // from the same roster the waiting-room panel uses (refreshed every 8s), so a
  // student who never joined or was removed is not included.
  const inClassStudents = (waiting || [])
    .filter(p => p.state === 'admitted' && p.studentId)
    .map(p => ({ id: String(p.studentId), name: p.name || p.username || tr('Student') }));

  const sendHomework = async () => {
    if (!hwPositions.length) { setHwMsg(tr('Add at least one position first.')); return; }
    if (!inClassStudents.length) { setHwMsg(tr('No students are in the class right now.')); return; }
    setHwBusy(true); setHwMsg('');
    try {
      await api.post('/api/coach/assignments', {
        title: hwTitle.trim() || 'Class homework — play these positions',
        assignmentType: 'fen_solution',
        studentIds: inClassStudents.map(s => s.id),
        fenTask: {
          positions: hwPositions.map(p => ({
            fen: p.fen,
            tag: (p.tag || '').trim(),
            // 0 is meaningful here (play to the end) — don't clamp it up to 1.
            userMoveCount: Number(p.moves) === 0 ? 0 : Math.max(1, Number(p.moves) || 1),
          })),
        },
      });
      setHwMsg(tr("✓ Sent to {length} student{v1}.", { length: inClassStudents.length, v1: inClassStudents.length === 1 ? '' : 's' }));
      setHwPositions([]);
      setHwTitle('');
    } catch (e) {
      setHwMsg(e?.response?.data?.message || 'Could not send homework.');
    } finally {
      setHwBusy(false);
    }
  };

  const saveCurrentPosition = async () => {
    setSaveMsg(''); setSaveBusy(true);
    try {
      const body = { fen: curFen, title: saveTitle.trim() };
      if (saveStudyId) {
        body.studyId = saveStudyId;
        if (saveChapterId) body.chapterId = saveChapterId;
        else body.newChapterName = saveNewChapter.trim();
      } else {
        body.newStudyName = saveNewStudy.trim();
        body.newChapterName = saveNewChapter.trim();
      }
      if (!body.studyId && !body.newStudyName) { setSaveMsg(tr('Pick a study or name a new one.')); setSaveBusy(false); return; }
      const r = await api.post('/api/coach-live/studies/save-position', body);
      setSaveMsg(tr("✓ Saved to “{studyName} › {chapterName}” ({count})", { studyName: r.data.studyName, chapterName: r.data.chapterName, count: r.data.count }));
      // Refresh my-studies so the new study/chapter shows up, and stick to it for the
      // next save so a run of positions piles into the same chapter.
      const list = await api.get('/api/coach-live/studies?source=mine').then(x => x.data?.studies || []).catch(() => []);
      setMyStudies(list);
      setSaveStudyId(r.data.studyId); setSaveChapterId(r.data.chapterId);
      setSaveNewStudy(''); setSaveNewChapter(''); setSaveTitle('');
      // If the coach is browsing "My studies" for this same chapter, refresh the list.
      if (studySource === 'mine' && pickStudy === r.data.studyId && pickChapter === r.data.chapterId) {
        api.get(`/api/coach-live/studies/mine/${r.data.studyId}/${r.data.chapterId}/positions`)
          .then(x => setPositions(x.data?.positions || [])).catch(() => {});
      }
    } catch (e) {
      setSaveMsg(e.response?.data?.message || 'Could not save the position.');
    } finally { setSaveBusy(false); }
  };

  // Quick-save the current board straight into the CURRENTLY LOADED chapter of the
  // coach's own study — no study/chapter picker needed (that context is already the
  // loaded pickStudy/pickChapter). Mirrors "Create Position" in the study view: set
  // up the board, click, it appends to this chapter and refreshes the left list.
  const [quickSaveBusy, setQuickSaveBusy] = useState(false);
  const [quickSaveMsg, setQuickSaveMsg] = useState('');
  const quickSaveToLoadedChapter = async () => {
    if (!(studySource === 'mine' && pickStudy && pickChapter)) return;
    setQuickSaveBusy(true); setQuickSaveMsg('');
    try {
      const title = window.prompt('Label for this position (optional):', '') ?? '';
      await api.post('/api/coach-live/studies/save-position', {
        fen: curFen, studyId: pickStudy, chapterId: pickChapter, title: title.trim(),
      });
      const r = await api.get(`/api/coach-live/studies/mine/${pickStudy}/${pickChapter}/positions`);
      setPositions(r.data?.positions || []);
      setQuickSaveMsg(tr('✓ Saved'));
      setTimeout(() => setQuickSaveMsg(''), 2500);
    } catch (e) {
      setQuickSaveMsg(e.response?.data?.message || 'Could not save.');
      setTimeout(() => setQuickSaveMsg(''), 4000);
    } finally { setQuickSaveBusy(false); }
  };

  // ── Host actions ─────────────────────────────────────────────────────────────
  // Admitting normally writes attendance and requires the person to be on the
  // coach's roster. A TRIAL guest is neither — so when the roster check refuses
  // (403 "not in your roster"), retry through the trial route, which admits
  // without touching the register. Falling back on the error rather than asking
  // the page to know in advance keeps a normal class on exactly its old path.
  const admit = async (studentId, outcome) => {
    try {
      await api.post(`/api/coach-live/sessions/${session.id}/admit`, { studentId, outcome });
      refreshWaiting();
    } catch (e) {
      if (e.response?.status === 403) {
        try {
          await api.post(`/api/trial-class/sessions/${session.id}/admit`, { guestId: studentId });
          refreshWaiting();
          return;
        } catch (e2) {
          alert(e2.response?.data?.message || 'Could not admit.');
          return;
        }
      }
      alert(e.response?.data?.message || 'Could not admit.');
    }
  };
  const removeStu = async (studentId) => {
    try { await api.post(`/api/coach-live/sessions/${session.id}/remove`, { studentId }); refreshWaiting(); }
    catch { /* */ }
  };
  const grant = async (studentId) => { try { await api.post(`/api/coach-live/sessions/${session.id}/grant-control`, { studentId }); } catch { /* */ } };
  const revoke = async () => { try { await api.post(`/api/coach-live/sessions/${session.id}/revoke-control`); } catch { /* */ } };
  const grantShare = async (studentId) => { try { await api.post(`/api/coach-live/sessions/${session.id}/grant-screenshare`, { studentId }); } catch { /* */ } };
  const revokeShare = async () => { try { await api.post(`/api/coach-live/sessions/${session.id}/revoke-screenshare`); } catch { /* */ } };
  // Coach mic control: hard-mute a student, or ask a muted student to unmute (consent).
  // ── Camera diagnostics ──────────────────────────────────────────────────
  //
  // Report the camera's REAL state to the server, but only while something is
  // wrong. The black tile is invisible everywhere else: LiveKit's own logs show
  // a healthy published track (a frozen camera still sends packets), and the
  // browser console cannot be read over SSH during a real class.
  //
  // One line per client every 10s while broken, nothing at all when healthy.
  useEffect(() => {
    if (!session?.id) return;
    let lastSent = 0;
    let lastRemoteSent = 0;      // remote-tile reports are rate-limited separately
    let lastAudioSent = 0;       // as are remote-audio reports
    const id = setInterval(async () => {
      try {
        const lkNow = lkRef.current;
        const room = lkNow?.room;
        const pub = room?.localParticipant?.getTrackPublication?.('camera');
        const track = pub?.videoTrack || pub?.track;
        const raw = track?.mediaStreamTrack;

        // Healthy or simply switched off — nothing to report.
        if (!lkNow?.camOn) return;

        let fps = null;
        try {
          const stats = await track?.getRTCStatsReport?.();
          stats?.forEach((rep) => {
            if (rep.type === 'outbound-rtp' && rep.kind === 'video'
                && typeof rep.framesPerSecond === 'number') fps = rep.framesPerSecond;
          });
        } catch { /* stats unavailable */ }

        // ── REMOTE AUDIO ──
        //
        // Audio had NO telemetry at all: camera-report carries only video
        // fields, so "I could not hear the student" left nothing in any log and
        // could only ever be guessed at. Reported on the same structural signals
        // the audio watchdog repairs on — never on volume, since a quiet student
        // is normal and would flood this with false alarms.
        try {
          const auds = document.querySelectorAll('audio[data-remoteaudio]');
          const bad = [];
          auds.forEach((a) => {
            const whoA = a.getAttribute('data-remoteaudio') || 'unknown';
            const st = a.srcObject;
            const noStream = !st || (st.getAudioTracks?.().length ?? 0) === 0;
            // `muted` here means the ELEMENT was muted, which should never
            // happen — it would silence a student with everything else healthy.
            if (noStream) bad.push(`${whoA}:nostream`);
            else if (a.paused) bad.push(`${whoA}:paused`);
            else if (a.muted) bad.push(`${whoA}:elmuted`);
          });
          if (bad.length && Date.now() - lastAudioSent > 15000) {
            lastAudioSent = Date.now();
            api.post(`/api/coach-live/sessions/${session.id}/camera-report`, {
              state: { isHost, audioBad: bad.join(','), audioCount: auds.length },
            }).catch(() => {});
          }
        } catch { /* diagnostics must never disturb a class */ }

        // ── REMOTE TILES ──
        //
        // Runs BEFORE the self-view early-return below, which is the point: a
        // healthy local camera used to `return` and skip everything, so the
        // common complaint — "I can see myself fine, but THAT student's tile is
        // black" — produced no telemetry whatsoever. Judged on the same signal
        // the watchdog uses (a media clock that stops advancing), not on
        // videoWidth, which a frozen picture keeps forever.
        try {
          const remotes = document.querySelectorAll('video[data-remotetile]');
          const prev = window.__rtDiag || (window.__rtDiag = {});
          const stalled = [];
          remotes.forEach((rv) => {
            const who = rv.getAttribute('data-remotetile') || 'unknown';
            const t = rv.currentTime;
            const was = prev[who];
            prev[who] = t;
            // No previous sample yet — nothing to compare, wait for the next tick.
            if (was === undefined) return;
            const advancing = t > was;
            if (!advancing || rv.videoWidth === 0) {
              stalled.push(`${who}:${rv.videoWidth === 0 ? 'nosize' : 'frozen'}${rv.dataset.black === '1' ? ':flagged' : ''}`);
            }
          });
          if (stalled.length && Date.now() - lastRemoteSent > 15000) {
            lastRemoteSent = Date.now();
            api.post(`/api/coach-live/sessions/${session.id}/camera-report`, {
              state: {
                isHost, remoteStalled: stalled.join(','), remoteCount: remotes.length,
              },
            }).catch(() => {});
          }
        } catch { /* diagnostics must never disturb a class */ }

        const el = document.querySelector('video[data-selfview="1"]');
        const videoWidth = el?.videoWidth ?? null;
        const d = window.__svDiag || { mounts: 0, attaches: 0, trackIds: [] };
        // Also report when the picture LOOKS fine: a tile that flashes is
        // healthy in most samples, so "only report when broken" hid the very
        // behaviour being chased. A rising mount/attach count between reports
        // is the flashing, whatever videoWidth happens to be at sample time.
        const churning = d.mounts > 2 || d.attaches > 2;
        const broken = raw?.readyState === 'ended' || fps === 0 || videoWidth === 0;
        if (!broken && !churning) return;
        if (Date.now() - lastSent < 10000) return;   // at most one line per 10s
        lastSent = Date.now();
        // SNAPSHOT BEFORE RESETTING. `d` is a REFERENCE to window.__svDiag, not
        // a copy, so zeroing those fields here and reading d.mounts/d.attaches
        // in the payload below reported 0 every time — including when churning
        // was the very condition that triggered the report. The diagnostic was
        // erasing the evidence it exists to capture.
        const snap = {
          mounts: d.mounts,
          attaches: d.attaches,
          trackSwaps: Math.max(0, d.trackIds.length - 1),
        };
        // Reset so the next line reports the delta, not a running total.
        if (window.__svDiag) { window.__svDiag.mounts = 0; window.__svDiag.attaches = 0; window.__svDiag.trackIds = []; }

        api.post(`/api/coach-live/sessions/${session.id}/camera-report`, {
          state: {
            isHost, camOn: lkNow.camOn, pubMuted: pub?.isMuted ?? null,
            readyState: raw?.readyState ?? null, fps, videoWidth,
            black: videoWidth === 0,
            // How many times the self-view remounted / re-attached / swapped
            // camera track since the last report. Steady picture => all ~0.
            // From the snapshot taken BEFORE the reset above — reading the live
            // object here always reported 0.
            svMounts: snap.mounts, svAttaches: snap.attaches,
            svTrackSwaps: snap.trackSwaps,
            deviceLabel: raw?.label || '',
          },
        }).catch(() => {});
      } catch { /* diagnostics must never disturb a class */ }
    }, 5000);
    return () => clearInterval(id);
  }, [session?.id, isHost]);

  // ── Video debug (coach-toggled) ──
  // Coach re-announces every 8s so late joiners start reporting, and students
  // stop by themselves if the announcements stop (coach left / reloaded).
  useEffect(() => {
    if (!isHost || !session?.id) return;
    const send = (on) => socket.emit('liveclass:debug', { sessionId: session.id, on, host: String(myId || '') });
    if (!debugOn) { send(false); setDebugReports({}); return; }
    send(true);
    const id = setInterval(() => send(true), 8000);
    return () => clearInterval(id);
  }, [debugOn, isHost, session?.id, myId]);

  useEffect(() => {
    if (isHost || !debugHost || !session?.id) return;
    const sampler = createSampler();
    const name = user?.displayName || user?.username || '';
    const id = setInterval(async () => {
      if (Date.now() - debugBeatRef.current > 25000) { setDebugHost(null); return; }
      try {
        const report = await collectStudentReport(lkRef.current?.room, sampler, {
          hostIdentity: debugHost, audioBlocked: lkRef.current?.audioBlocked,
          connectError: lkRef.current?.connectError,
        });
        socket.emit('liveclass:debug-report', { sessionId: session.id, report, name });
      } catch { /* debug must never disturb a class */ }
    }, 3000);
    return () => clearInterval(id);
  }, [isHost, debugHost, session?.id, user]);

  const getLkRoom = useCallback(() => lkRef.current?.room || null, []);

  const muteStudent = async (studentId) => { try { await api.post(`/api/coach-live/sessions/${session.id}/mute-student`, { studentId }); } catch { /* */ } };
  const requestUnmute = async (studentId) => { try { await api.post(`/api/coach-live/sessions/${session.id}/request-unmute`, { studentId }); } catch { /* */ } };
  // Camera equivalents — coach can turn a student's camera OFF, but only ASK to turn
  // it on. `camAskedIds` marks students we've asked, so the icon can show it worked.
  const [camAskedIds, setCamAskedIds] = useState([]);
  const cameraOffStudent = async (studentId) => {
    try { await api.post(`/api/coach-live/sessions/${session.id}/camera-off`, { studentId }); } catch { /* */ }
  };
  // Student repairs their OWN stuck video. Same republish the coach can trigger
  // remotely, but self-served — a child who notices their own tile is black can
  // press one button instead of finding a parent to reload the page for them.
  const [fixingVideo, setFixingVideo] = useState(false);
  const fixMyVideo = async () => {
    if (fixingVideo) return;
    setFixingVideo(true);
    try {
      // No `if (camOn)` guard. A black tile is very often a camera that is
      // ALREADY off — a dead track, or a previous repair that failed halfway —
      // and skipping the repair in exactly that case is why the button could
      // appear to do nothing. Turning it off first is harmless when it is
      // already off.
      //
      // Explicit off→on, not two toggles: toggleCam derives its target from the
      // live published state, so two calls race and can leave the camera OFF.
      await lk.setCam(false);
      await new Promise(r => setTimeout(r, 400));   // let the device settle
      await lk.setCam(true);
    } catch {
      try { await lk.setCam(true); } catch { /* watchdog still running */ }
    }
    finally {
      // Last guarantee: never leave the student dark after pressing "fix video".
      setTimeout(async () => {
        try { if (!lk.camOn) await lk.setCam(true); } catch { /* give up quietly */ }
        setFixingVideo(false);
      }, 1500);
    }
  };

  // "Fix video" — repair a black tile without the child touching anything.
  // `camFixedIds` briefly marks the button so the coach can see it registered.
  const [camFixedIds, setCamFixedIds] = useState([]);
  const restartCamera = async (studentId) => {
    const id = String(studentId);
    setCamFixedIds(prev => (prev.includes(id) ? prev : [...prev, id]));
    setTimeout(() => setCamFixedIds(prev => prev.filter(x => x !== id)), 6000);
    try {
      await api.post(`/api/coach-live/sessions/${session.id}/restart-camera`, { studentId: id });
    } catch (e) {
      // This used to swallow every error, so a rejected repair looked identical
      // to a working one — the coach pressed 🔄, nothing happened, and there was
      // no way to tell why. The two real rejections are 403 (the person is not
      // a linked student of this coach: a guest, or a student added by someone
      // else) and 404 (the session is not live any more).
      const code = e.response?.status;
      // alert, not a toast: this page has no transient-message surface, and a
      // silent failure mid-class is exactly what wasted the coach's time.
      window.alert(
        code === 403 ? 'Cannot fix that camera — they are not one of your students. Ask them to turn their camera off and on.'
        : code === 404 ? 'The class session is no longer live.'
        : 'Could not reach that student. Ask them to turn their camera off and on.'
      );
      setCamFixedIds(prev => prev.filter(x => x !== id));
    }
  };
  const requestCamera = async (studentId) => {
    const id = String(studentId);
    setCamAskedIds(prev => (prev.includes(id) ? prev : [...prev, id]));
    setTimeout(() => setCamAskedIds(prev => prev.filter(x => x !== id)), 8000);
    try { await api.post(`/api/coach-live/sessions/${session.id}/request-camera`, { studentId: id }); } catch { /* */ }
  };
  // Student responses to the "coach wants you to unmute" popup.
  const acceptUnmute = () => { setUnmuteRequest(false); if (!lk.micOn) lk.toggleMic(); };
  const declineUnmute = () => { setUnmuteRequest(false); };
  // Student: raise/lower my hand (optimistic; broadcast confirms to everyone).
  const toggleHand = async () => {
    const next = !myHandRaised;
    setMyHandRaised(next);
    try { await api.post(`/api/coach-live/sessions/${session.id}/raise-hand`, { raised: next }); }
    catch { setMyHandRaised(!next); /* revert on failure */ }
  };

  // Host: lower a student's hand. Students often raise and never lower it, leaving
  // the ✋ up for the rest of the class, so the coach needs to be able to clear it.
  const lowerStudentHand = async (studentId) => {
    if (!isHost || !session) return;
    const id = String(studentId);
    setRaisedHandIds(prev => prev.filter(x => String(x) !== id));   // optimistic
    try {
      await api.post(`/api/coach-live/sessions/${session.id}/raise-hand`, { raised: false, studentId: id });
    } catch {
      setRaisedHandIds(prev => (prev.map(String).includes(id) ? prev : [...prev, id]));
    }
  };

  // Host: clear EVERY raised hand at once.
  const lowerAllHands = async () => {
    if (!isHost || !session) return;
    const ids = raisedHandIds.map(String);
    setRaisedHandIds([]);
    try {
      await Promise.all(ids.map(id =>
        api.post(`/api/coach-live/sessions/${session.id}/raise-hand`, { raised: false, studentId: id })));
    } catch { setRaisedHandIds(ids); }
  };
  const endClass = async () => {
    if (!window.confirm(tr('End the class for everyone?'))) return;
    try { await api.post(`/api/coach-live/sessions/${session.id}/end`); } catch { /* */ }

    // TRIAL CLASSES: a trial link is one-time, so once the lesson is over the
    // coach decides its fate rather than the system guessing. "Keep it open" is
    // for a family coming back for a second look; closing is the normal answer
    // and is what makes the link genuinely one-time.
    //
    // Asked only when this really was a trial — `trialMeetingId` is set by the
    // trial bootstrap, so a normal class never sees this prompt.
    if (trialMeetingId) {
      const reopen = window.confirm(
        'Trial finished.\n\n'
        + 'OK = keep this link working, so the same family can join again.\n'
        + 'Cancel = close the link for good (recommended).'
      );
      try { await api.post(`/api/trial-class/links/${trialMeetingId}/finish`, { reopen }); }
      catch { /* the coach can still close it from the Trial classes page */ }
    }

    setPhase('ended'); lk.disconnect();
  };
  // STUDENT: leave the class without ending it for anyone else.
  //
  // Until now the ONLY exit control in the toolbar was the host's "End" button
  // (`isHost && ...`), so a student had no way out at all — they were closing
  // the tab or hitting Back, which leaves the LiveKit room without lowering a
  // raised hand and looks to the coach like a connection drop.
  //
  // This is deliberately client-side only: there is no student-leave endpoint
  // and there should not be one. /sessions/:sid/end is host-guarded, and a
  // student must never be able to touch the session record — the class keeps
  // running for everyone else. Disconnecting from the room is the whole job.
  const leaveClass = async () => {
    if (!window.confirm(tr('Leave this class? Your coach and classmates stay in it, and you can rejoin with the same link.'))) return;
    // Lower a raised hand on the way out, so the coach isn't left looking at a
    // ✋ from someone who is no longer in the room.
    if (myHandRaised && session) {
      setMyHandRaised(false);
      try { await api.post(`/api/coach-live/sessions/${session.id}/raise-hand`, { raised: false }); } catch { /* leaving anyway */ }
    }
    setLeftByChoice(true);
    setPhase('ended');
    lk.disconnect();
  };
  const autoEnd = useCallback(async () => {
    if (isHost && session) { try { await api.post(`/api/coach-live/sessions/${session.id}/end`); } catch { /* */ } }
    setPhase('ended'); lk.disconnect();
  }, [isHost, session, lk]);

  // Am I currently the one screen-sharing? (computed before hooks that need it)
  const iAmSharing = !!lk.participants.find(p => p.screenTrack && p.isLocal);

  // Fullscreen toggle (the whole classroom). Browsers need a user click to enter.
  const [isFs, setIsFs] = useState(false);
  useEffect(() => {
    const onFs = () => setIsFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) { document.exitFullscreen?.(); }
    else { document.documentElement.requestFullscreen?.().catch(() => {}); }
  };

  // In-PAGE fullscreen. Unlike the detached PiP window — where Chromium blocks both
  // real fullscreen AND large resizing — the main tab's Fullscreen API works. When the
  // video grid is on the stage we fullscreen JUST the grid (edge-to-edge faces); when a
  // board/screen is on the stage instead, we fullscreen the whole class page. Either
  // way the ⛶ button always does something useful and is always reachable.
  const videoGridRef = useRef(null);
  // Measured stage size — drives the area-maximizing column choice (bestColumns).
  const [stageSize, setStageSize] = useState({ w: 1000, h: 600 });
  const roRef = useRef(null);
  // Callback ref: (re)observe whenever the grid element mounts/unmounts, without
  // re-running on every render.
  const attachStageObserver = useCallback((el) => {
    videoGridRef.current = el;
    if (roRef.current) { roRef.current.disconnect(); roRef.current = null; }
    if (el && typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => setStageSize({ w: el.clientWidth || 1000, h: el.clientHeight || 600 }));
      ro.observe(el);
      roRef.current = ro;
      setStageSize({ w: el.clientWidth || 1000, h: el.clientHeight || 600 });
    }
  }, []);
  const toggleVideoFullscreen = () => {
    if (document.fullscreenElement) { document.exitFullscreen?.(); return; }
    const el = videoGridRef.current || document.documentElement;
    el.requestFullscreen?.().catch(() => {});
  };

  // ── Floating control bar while sharing (Document Picture-in-Picture) ──────────
  // A website can't draw over other windows, but Chrome/Edge's Document PiP lets us
  // pop a small always-on-top window with the class controls, so the presenter can
  // mute / toggle camera / stop share / open participants without tabbing back —
  // the Zoom-style floating bar. No-ops gracefully where the API isn't supported.
  const pipWinRef = useRef(null);
  // Live handles so the PiP buttons always call the latest functions/state.
  const pipApi = useRef({});
  pipApi.current = {
    micOn: lk.micOn, camOn: lk.camOn,
    toggleMic: lk.toggleMic, toggleCam: lk.toggleCam, toggleScreen: lk.toggleScreen,
    openParticipants: () => setShowParticipants(true),
  };

  useEffect(() => {
    const dpip = window.documentPictureInPicture;
    // Close the PiP as soon as sharing stops (or on unmount).
    const closePip = () => { try { pipWinRef.current?.close(); } catch { /* */ } pipWinRef.current = null; };
    if (!iAmSharing || !dpip) { closePip(); return; }

    let cancelled = false;
    (async () => {
      try {
        const pip = await dpip.requestWindow({ width: 260, height: 92 });
        if (cancelled) { try { pip.close(); } catch { /* */ } return; }
        pipWinRef.current = pip;

        const doc = pip.document;
        doc.body.style.cssText = 'margin:0;background:#0f141c;font-family:Poppins,Segoe UI,sans-serif;color:#e2e8f0;';
        doc.body.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:6px;padding:10px 12px">
            <div style="font-size:12px;color:#a7f3d0;font-weight:700">🔴 You’re sharing — class controls</div>
            <div style="display:flex;gap:8px">
              <button id="p-mic" style="flex:1"></button>
              <button id="p-cam" style="flex:1"></button>
              <button id="p-people" style="flex:1">👥</button>
              <button id="p-stop" style="flex:1;background:#dc2626;color:#fff">Stop</button>
            </div>
          </div>`;
        const btnCss = 'padding:7px 6px;border-radius: var(--radius-md);border:1px solid rgba(255,255,255,0.15);background:rgba(255,255,255,0.06);color:#e2e8f0;font-size:14px;cursor:pointer';
        doc.querySelectorAll('button').forEach(b => { b.style.cssText += btnCss; });

        const mic = doc.getElementById('p-mic');
        const cam = doc.getElementById('p-cam');
        // Zoom-style inline-SVG icons (raw DOM here — can't use the React components).
        const slash = '<line x1="3" y1="3" x2="21" y2="21" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" opacity="0.9"/>';
        const micSvg = (off) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" style="vertical-align:-3px"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M6 11a6 6 0 0 0 12 0" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/><line x1="12" y1="17" x2="12" y2="21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="8" y1="21" x2="16" y2="21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>${off ? slash : ''}</svg>`;
        const camSvg = (off) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" style="vertical-align:-3px"><rect x="2.5" y="6.5" width="12.5" height="11" rx="2.5" fill="currentColor"/><path d="M15 10.5 L21 7.5 V16.5 L15 13.5 Z" fill="currentColor"/>${off ? slash : ''}</svg>`;
        const paint = () => {
          mic.style.color = pipApi.current.micOn ? '#e2e8f0' : '#f87171';
          cam.style.color = pipApi.current.camOn ? '#e2e8f0' : '#f87171';
          mic.innerHTML = `${micSvg(!pipApi.current.micOn)} ${pipApi.current.micOn ? tr('Mic') : tr('Muted')}`;
          cam.innerHTML = `${camSvg(!pipApi.current.camOn)} ${pipApi.current.camOn ? 'Cam' : tr('Off')}`;
        };
        paint();
        mic.onclick = async () => { await pipApi.current.toggleMic(); paint(); };
        cam.onclick = async () => { await pipApi.current.toggleCam(); paint(); };
        doc.getElementById('p-people').onclick = () => pipApi.current.openParticipants();
        doc.getElementById('p-stop').onclick = () => pipApi.current.toggleScreen();
        // Keep icons fresh if state changes elsewhere.
        const iv = setInterval(paint, 1000);
        pip.addEventListener('pagehide', () => clearInterval(iv));
      } catch { /* PiP blocked/unsupported — fall back to the in-page banner */ }
    })();
    return () => { cancelled = true; closePip(); };
  }, [iAmSharing]);

  // ── POP-OUT class video (host chose ⧉ Pop out) ──────────────────────────────
  // Opens a REAL separate window and attaches each participant's live LiveKit video
  // track to a <video> inside it — so the host can drag it to a 2nd monitor while the
  // board fills the main screen. Closing the window pins the videos back into the page.
  // TWO effects, on purpose (fixed 2026-11-27):
  //   (A) OPEN the window once when the coach picks "pop", keep it open, close it
  //       only when the mode changes or the page unmounts.
  //   (B) REFRESH the tiles INSIDE that window whenever people or their camera
  //       tracks change.
  // It used to be ONE effect keyed on every participant's video-track sid, so a
  // student turning their camera on/off (or a black camera restarting) CLOSED the
  // window and called window.open again. That second open has no click behind it,
  // so the browser blocked it, the code treated "blocked" as failure and pinned the
  // videos back into the page — mid screen-share. Never reopen; only re-render.
  const popWinRef = useRef(null);
  const popGridRef = useRef(null);
  const [popReady, setPopReady] = useState(0);   // bumps when a fresh window is ready

  // (A) open / keep / close the window
  useEffect(() => {
    if (!isHost || videoMode !== 'pop') return undefined;
    const dpip = window.documentPictureInPicture;
    let cancelled = false;
    (async () => {
      try {
        // A tall, narrow VERTICAL window (like Zoom's video panel) to park beside the
        // board or on a 2nd monitor — never a wide rectangle. It is a normal popup
        // window first: those can be freely resized AND made fullscreen with the ⛶
        // button below. Where the browser blocks popups we fall back to the Chromium
        // picture-in-picture window (always on top, but the browser won't let it be
        // fullscreened or resized much).
        const availW = window.screen?.availWidth || 1280;
        const availH = window.screen?.availHeight || 800;
        const w = 300;
        const h = Math.round(availH * 0.9);
        let pip = null;
        let isPopup = false;
        try {
          const left = (window.screen?.availLeft || 0) + availW - w - 24;
          pip = window.open('', 'cnx-class-videos', `popup=yes,width=${w},height=${h},left=${left},top=${(window.screen?.availTop || 0) + 24}`);
          isPopup = !!pip && !!pip.document;
        } catch { pip = null; }
        if (!isPopup) {
          pip = null;
          if (dpip) pip = await dpip.requestWindow({ width: w, height: h });
        }
        if (!pip) { setNote(tr('The video window was blocked. Allow pop-ups for this site, or use Chrome/Edge. Videos kept in the page.')); setVideoMode('dock'); return; }
        if (cancelled) { try { pip.close(); } catch { /* */ } return; }
        popWinRef.current = pip;
        const doc = pip.document;
        if (isPopup) { doc.title = 'Class videos'; doc.body.innerHTML = ''; }
        doc.body.style.cssText = 'margin:0;background:#0a0a0a;font-family:Poppins,Segoe UI,sans-serif;color:#e2e8f0;display:flex;flex-direction:column;height:100vh';
        if (isPopup) {
          // Fullscreen toggle — the coach can take the video window edge to edge.
          const fsBtn = doc.createElement('button');
          fsBtn.textContent = '⛶';
          fsBtn.title = 'Fullscreen';
          fsBtn.style.cssText = 'position:fixed;top:6px;right:6px;z-index:5;width:32px;height:30px;border-radius:8px;border:1px solid rgba(255,255,255,0.25);background:rgba(17,24,39,0.85);color:#e2e8f0;font-size:16px;cursor:pointer;padding:0';
          fsBtn.onclick = () => {
            if (doc.fullscreenElement) { doc.exitFullscreen?.(); fsBtn.textContent = '⛶'; }
            else { doc.documentElement.requestFullscreen?.().then(() => { fsBtn.textContent = '🡼'; }).catch(() => {}); }
          };
          doc.addEventListener('fullscreenchange', () => { fsBtn.textContent = doc.fullscreenElement ? '🡼' : '⛶'; });
          doc.body.appendChild(fsBtn);
        }
        // The tile grid. Effect (B) fills it and refills it — this element itself
        // lives as long as the window does.
        const grid = doc.createElement('div');
        doc.body.appendChild(grid);
        popGridRef.current = grid;

        // Closing the pop-out window (by the coach) pins the videos back into the page.
        pip.addEventListener('pagehide', () => {
          if (cancelled) return;
          popWinRef.current = null; popGridRef.current = null;
          setVideoMode('dock');
        });
        setPopReady(n => n + 1);
      } catch { setVideoMode('dock'); }
    })();
    return () => {
      cancelled = true;
      try { popWinRef.current?.close(); } catch { /* */ }
      popWinRef.current = null;
      popGridRef.current = null;
    };
    // ONLY the mode opens/closes the window — never participants or tracks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, videoMode]);

  // (B) (re)render the tiles inside the already-open window
  useEffect(() => {
    const grid = popGridRef.current;
    const pip = popWinRef.current;
    if (!isHost || videoMode !== 'pop' || !grid || !pip) return undefined;
    const doc = pip.document;
    // Derive the people directly from LiveKit here (this hook runs before `tiles` is
    // defined, so we must NOT reference it — that caused a "before initialization" crash).
    const popTiles = (lk.connected && lk.participants.length > 0)
      ? lk.participants
      : [{ identity: '__me__', isLocal: true, name: (user?.displayName || user?.username || tr('You')), videoTrack: null, avatar: user?.profilePhotoUrl || null }];

    // NOTE: a detached PiP window CANNOT be made fullscreen or script-resized to
    // fill the screen — Chromium blocks both. So this pop-out is for dragging to a
    // SECOND MONITOR (its real purpose). A self-adjusting CSS grid: as many ≥220px
    // columns as fit; it re-flows live when the coach resizes the window.
    grid.style.cssText = `flex:1 1 auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(${videoCols === 1 ? 200 : 260}px,1fr));grid-auto-rows:max-content;gap:8px;padding:10px;align-content:start;box-sizing:border-box;overflow-y:auto;overflow-x:hidden;min-height:0`;
    grid.innerHTML = '';
    const attached = []; // [{track, el}] to detach before the next refresh
    popTiles.forEach(p => {
      const cell = doc.createElement('div');
      cell.style.cssText = 'position:relative;width:100%;aspect-ratio:4/3;background:linear-gradient(135deg,#141a24,#0f141c);border-radius:8px;overflow:hidden;display:grid;place-items:center';
      if (p.videoTrack) {
        const v = doc.createElement('video');
        v.autoplay = true; v.playsInline = true; v.muted = true;
        v.style.cssText = 'width:100%;height:100%;object-fit:cover';
        try { p.videoTrack.attach(v); attached.push({ track: p.videoTrack, el: v }); } catch { /* */ }
        cell.appendChild(v);
      } else {
        // Camera-off avatar — scale it to the tile so it's a big readable circle.
        const av = doc.createElement('div');
        av.style.cssText = 'width:min(28vw,28vh);height:min(28vw,28vh);max-width:180px;max-height:180px;border-radius: var(--radius-circle);background:linear-gradient(135deg,#06b6d4,#10b981);color:#04211d;display:grid;place-items:center;font-weight:800;font-size:min(12vw,12vh);line-height:1';
        av.textContent = (p.name || '?').charAt(0).toUpperCase();
        cell.appendChild(av);
      }
      const nm = doc.createElement('span');
      nm.textContent = p.name + (p.isLocal ? ' (you)' : '');
      nm.style.cssText = 'position:absolute;left:10px;bottom:10px;font-size:min(2.4vw,15px);font-weight:600;background:rgba(0,0,0,0.6);padding:4px 11px;border-radius: var(--radius-md);max-width:calc(100% - 40px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
      cell.appendChild(nm);
      grid.appendChild(cell);
    });
    return () => {
      attached.forEach(({ track, el }) => { try { track.detach(el); } catch { /* */ } });
    };
    // Refresh when the window becomes ready, or the SET of people / their video
    // tracks changes — never on every render (that would flicker the window).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, videoMode, popReady, videoCols, lk.connected, lk.participants.map(p => `${p.identity}:${p.videoTrack?.sid || 'none'}`).join('|')]);

  // When the meeting ends, a STUDENT is auto-sent to their own portal after a short
  // beat (they can't stay in the coach's classroom, and must not land on the coach's
  // meetings page). The coach stays on the "ended" screen and returns to meetings.
  //
  // NOT when the student left of their own accord: that screen offers "Rejoin
  // the class", and a 3-second bounce to /my-coach would snatch it away before
  // anyone who mis-clicked could take it. The reason for the auto-redirect —
  // they cannot remain in a class that no longer exists — simply doesn't apply
  // to a class that is still running. They leave via the buttons instead.
  //
  // WHICH portal: My Coach hides the admin coach (its students use the Student
  // Portal, /attendance), so an admin-coached student sent to /my-coach hit
  // "No coach linked yet" + the join-a-coach form. Same rule as the dashboard's
  // Coach button: any private coach → /my-coach; admin coach only → /attendance.
  const [studentHome, setStudentHome] = useState('/my-coach');
  useEffect(() => {
    if (phase !== 'ended' || isHost) return;
    let alive = true;
    api.get('/api/coach-attendance/my/coaches')
      .then(r => {
        const list = Array.isArray(r.data) ? r.data : [];
        if (alive && !list.some(c => !c.isAdmin) && list.some(c => c.isAdmin)) setStudentHome('/attendance');
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [phase, isHost]);
  const studentHomeLabel = studentHome === '/attendance' ? 'My Classes' : 'My Coach';

  useEffect(() => {
    if (phase !== 'ended' || isHost || leftByChoice) return;
    // replace: Back from the portal must not return to the finished classroom.
    const t = setTimeout(() => nav(studentHome, { replace: true }), 3000);
    return () => clearTimeout(t);
  }, [phase, isHost, leftByChoice, nav, studentHome]);

  // ── Render ───────────────────────────────────────────────────────────────────
  if (phase === 'loading') return <div style={s.center}>{tr("Loading classroom…")}</div>;
  if (phase === 'error') return <div style={s.center}><div style={{ textAlign: 'center' }}><div style={{ fontSize: 40 }}>🚫</div><p style={{ fontSize: 15, color: 'rgba(226,232,240,0.85)' }}>{note}</p><button style={s.ghost} onClick={() => nav(-1)}>{tr("Back")}</button></div></div>;
  // Two different events land here: the coach ENDED the class, or a student
  // chose to LEAVE one that is still running. Saying "Meeting ended" to the
  // student who just left is plainly false and makes them think they killed the
  // class, so `leftByChoice` splits the wording — and offers the way back in,
  // since leaving by mistake must not cost them the lesson.
  if (phase === 'ended') return <div style={s.center}><div style={{ textAlign: 'center' }}><div style={{ fontSize: 40 }}>👋</div><h2 style={{ fontSize: 20, fontWeight: 700, margin: '6px 0 14px' }}>{leftByChoice ? 'You left the class' : 'Meeting ended'}</h2>{/* Coach goes back to their meetings; a STUDENT goes to their own portal
      (they have no access to the coach's meetings page) — auto-redirected after a
      moment, with a button to go now. */}
    {isHost
      ? <button style={s.ghost} onClick={() => nav('/coach/live')}>{tr("Back to meetings")}</button>
      : <>
          {leftByChoice && (
            <>
              <p style={{ fontSize: 14, color: 'rgba(226,232,240,0.7)', margin: '0 0 12px' }}>
                {tr("The class is still going without you. Left by mistake?")}
              </p>
              <button style={{ ...s.ghost, marginTop: 0, borderColor: 'rgba(6,182,212,0.5)', color: '#67e8f9' }} onClick={() => window.location.reload()}>
                {tr("↩ Rejoin the class")}
              </button>
              <div style={{ height: 10 }} />
            </>
          )}
          {/* Only the auto-redirect case promises a redirect — see the effect
              above, which skips it entirely when the student left by choice. */}
          {!leftByChoice && (
            <p style={{ fontSize: 14, color: 'rgba(226,232,240,0.7)', margin: '0 0 14px' }}>{tr("Taking you back to")} {studentHomeLabel}…</p>
          )}
          <button style={s.ghost} onClick={() => nav(studentHome, { replace: true })}>{tr("Go to")} {studentHomeLabel} {tr("now")}</button>
        </>}
  </div></div>;
  if (phase === 'waiting') return <WaitingRoom note={note} user={user} joinCode={mode === 'join' ? params.joinCode : null} />;

  // live
  const screenSharer = lk.participants.find(p => p.screenTrack);
  // iAmSharing is computed above (before the hooks that need it). Only show the
  // shared screen big when SOMEONE ELSE shares — I keep my normal view + controls.
  const remoteScreen = screenSharer && !screenSharer.isLocal ? screenSharer : null;

  // The people to show. Before video connects, show ME as an avatar tile so the
  // stage never looks empty or broken.
  const allTiles = (lk.connected && lk.participants.length > 0)
    ? lk.participants
    : [{
        identity: '__me__', isLocal: true, name: (user?.displayName || user?.username || 'You'),
        videoTrack: null, audioTrack: null, avatar: user?.profilePhotoUrl || null,
      }];
  // Hide MY tile when self-view is off — but never end up with an empty grid (if
  // I'm the only one in the room, keep showing me rather than a blank stage).
  const withoutSelf = allTiles.filter(t => !t.isLocal);
  const rawTiles = (hideSelfView && withoutSelf.length > 0) ? withoutSelf : allTiles;
  // Pin raised-hand students to the FRONT of the grid (Zoom-style), preserving the
  // relative order otherwise. A stable sort keeps everyone else where they were.
  const handSet = new Set(raisedHandIds.map(String));
  const tiles = [...rawTiles].sort((a, b) => (handSet.has(String(b.identity)) ? 1 : 0) - (handSet.has(String(a.identity)) ? 1 : 0));

  // Zoom-style grid: choose the column count that maximizes each tile's on-screen AREA
  // for the current stage shape — this both fills continuously (no stray gap) AND makes
  // videos as BIG as possible when there are few people. We measure the stage and, for
  // each candidate column count, compute the resulting tile size and keep the count
  // that yields the largest tile. Re-measured on resize. (bestGrid is module-scoped.)
  const { cols: stageCols, tileW: stageTileW } = bestGrid(tiles.length, stageSize.w, stageSize.h, 16 / 9, 10);
  // SIMUL: an ACTIVE simul takes the stage for EVERYONE — the coach plays the big
  // board + strip; a student plays their own board; a non-joiner spectates the
  // coach's active board. Yields only to a remote screen share.
  const simulOnStage = simulActive && !remoteScreen;
  // ENGINE GAME: an active whole-class-vs-Stockfish activity takes the stage the
  // same way a simul does — the coach watches every board, a student plays their
  // own. Sits beside simul in precedence; both yield to a screen share.
  const engineActive = engineGame?.status === 'active';
  // Once the coach ends the activity the games are FINISHED but still on screen,
  // so the coach can walk through each student's game. Previously `ended` hid
  // the whole grid, which is why only the game that happened to be open could be
  // reviewed. Students drop back to normal class view (see engineOnStage below).
  const engineEnded = engineGame?.status === 'ended' && (engineGame?.boards?.length > 0);
  const engineOnStage = (engineActive || (engineEnded && isHost)) && !remoteScreen && !simulOnStage;
  // My own board, when I am a student in an engine game.
  const myEngineBoard = (engineGame?.boards || []).find(
    b => String(b.studentId) === String(myIdRef.current)) || null;
  // Activities view wins the stage when the host opened it — BUT once a simul is
  // running, the coach's simul boards must take over (the coach can't play a simul
  // while the Activities panel covers the stage). Simul beats Activities for the host.
  const activitiesOnStage = isHost && showActivities && !remoteScreen && !simulOnStage && !engineOnStage;
  // STUDENT: when classroom games are running, their own board (player) or the
  // coach's spotlighted board (spectator) takes the stage — like the teaching board,
  // it wins over the idle video view but yields to a remote screen share.
  // A student who finished their game and tapped OK (leftClassGame) drops back to
  // normal class mode even while other games are still running — so they can watch
  // the coach's review/teaching board without waiting for "End games".
  // `playEnded` (coach hit End games) releases the stage for EVERY student at once,
  // regardless of whether they dismissed their own game-over popup — otherwise a
  // student who never tapped OK stays stuck on their finished board and cannot see
  // the coach's review.
  const classGameOnStage = !isHost && classGamesActive && !remoteScreen && !leftClassGame && !playEnded;
  const boardOnStage = showBoard && !remoteScreen && !activitiesOnStage && !classGameOnStage && !simulOnStage && !engineOnStage;

  // ── Video placement (host only) ─────────────────────────────────────────────
  // videoMode moves the class videos without unmounting the tracks. Students always
  // use 'dock' (they don't get the placement control). Only the host can float/pop/hide.
  const vMode = isHost ? videoMode : 'dock';
  const videosDocked = vMode === 'dock';     // thumbnails live in the right rail
  const videosFloat  = vMode === 'float';    // draggable box over the board
  const videosHidden = vMode === 'hidden';   // off — a pill brings them back
  const videosPopped = vMode === 'pop';      // in their own window
  // When videos are floated/popped/hidden, the big Zoom grid must NOT own the stage —
  // the board (or a placeholder) takes it so faces never eat the whole page.
  const videoOnStage = videosDocked && !boardOnStage && !remoteScreen && !activitiesOnStage && !classGameOnStage && !simulOnStage && !engineOnStage;

  // Does the RIGHT RAIL actually have anything to show? It holds two things: the
  // docked video thumbnails (only when videos are docked AND a board/screen is on
  // stage) and the Participants panel (only when opened). If NEITHER is present, the
  // rail is empty — so we must NOT reserve its 300–380px, otherwise the board can't
  // expand into that blank gutter (the "board won't take the whole page" bug when
  // videos are detached). When videos are re-attached, the rail fills again and the
  // board reflows around it — which is exactly the behaviour that already worked.
  // Also show the video thumbnails during a Play-in-class game or a simul, so
  // students keep seeing the class faces beside their board (Lichess-style: board
  // left, video right). Previously only boardOnStage/remoteScreen kept the rail,
  // so students lost all video the moment a game started.
  // Activities is on the same footing: it takes the STAGE, so the docked videos must
  // keep their home in the rail. Without `activitiesOnStage` here every term went
  // false the moment the coach opened Activities (boardOnStage is itself gated on
  // !activitiesOnStage), so pinned videos vanished — while float/pop kept working
  // only because they render outside the stage tree entirely.
  const railHasThumbs = videosDocked && (boardOnStage || remoteScreen || classGameOnStage || simulOnStage || activitiesOnStage);
  const railHasContent = railHasThumbs || showParticipants;

  const renderTile = (p, { small = false, width = '100%' } = {}) => (
    // minWidth:0 keeps the tile from overflowing. `width` is a fixed px on the main
    // stage (flex layout, for size-maximized centered tiles), else 100% (grid columns).
    // Key includes the TRACK SID for REMOTE tiles only. When a student
    // republishes their camera the identity is unchanged, so React reuses the
    // component and its <video> keeps pointing at the old, dead MediaStream —
    // a black tile that only a page reload cleared. Changing the key forces a
    // fresh element with a fresh attach.
    //
    // NOT for the local tile. The self-view attaches `track.mediaStreamTrack`
    // directly and already re-points itself on unmuted/restarted/ended, so it
    // does not need a remount to recover — and it must not get one: a local
    // publication's sid changes (and is briefly undefined) across restartTrack
    // and mute/unmute, so keying on it destroyed and rebuilt the coach's own
    // <video> repeatedly. That is a guaranteed black frame each time, which is
    // what made the coach's tile blink while every student tile was steady.
    <div
      key={p.isLocal ? `${p.identity}-self` : `${p.identity}-${p.videoTrackRaw?.sid || p.videoTrack?.sid || 'nocam'}`}
      className="lc-tile"
      style={{ minWidth: 0, width, flex: '0 0 auto', position: 'relative' }}
    >
      {raisedHandIds.map(String).includes(String(p.identity)) && (
        // Just the emoji — no pill. A drop-shadow keeps it legible over a bright
        // video frame without boxing it in.
        <span
          onClick={isHost && !p.isLocal ? (e) => { e.stopPropagation(); lowerStudentHand(p.identity); } : undefined}
          title={isHost && !p.isLocal ? tr('Click to lower this hand') : tr('Hand raised')}
          style={{ position: 'absolute', top: 6, left: 8, zIndex: 3, fontSize: small ? 16 : 22, lineHeight: 1,
            filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.7))',
            // Only the host needs to interact — for students it stays a pure badge.
            pointerEvents: isHost && !p.isLocal ? 'auto' : 'none',
            cursor: isHost && !p.isLocal ? 'pointer' : 'default' }}
        >✋</span>
      )}
      <MediaTile
        track={p.videoTrack}
        /* The camera track even while muted. MediaTile listens to ITS mute/unmute
           events so a student toggling their camera recovers without a reload —
           `track` alone goes null on mute and tears the listener down with it. */
        rawTrack={p.videoTrackRaw}
        videoPub={p.videoPub}
        /* Mic state for the badge. `audioTrack` is null while muted — the same
           test the participants list uses, so tile and roster never disagree. */
        micOff={!p.isLocal && !p.audioTrack}
        local={p.isLocal}
        muted={p.isLocal}
        label={p.name + (p.isLocal ? ' (you)' : '')}
        avatarUrl={p.avatar || (p.isLocal ? user?.profilePhotoUrl : null)}
        speaking={p.isSpeaking || String(lk.activeSpeaker) === String(p.identity)}
        ratio={small ? '4/3' : '16/9'}
        /* Their camera is on but the video has not arrived yet. Showing the
           avatar here would claim "camera off", which is wrong and sends the
           coach chasing a student who did nothing. Say "connecting" instead. */
        camConnecting={!p.isLocal && !p.videoTrack && p.camPublished}
        // Own tile only: offered when their camera is meant to be on but no
        // picture has arrived, which is exactly the stuck case.
        onFixVideo={p.isLocal && lk.camOn ? fixMyVideo : undefined}
      />
      {/* HOST-ONLY tile controls, overlaid on the video so they cost no layout space.
          One click each: mute / camera off / give board control. Muted or camera-off
          students get an ASK action instead — we never force a child's mic or camera
          back on. */}
      {isHost && !p.isLocal && (
        <div className="lc-tilectl">
          {coachMutedIds.map(String).includes(String(p.identity))
            ? <button className="lc-tilebtn" style={{ ...s.tileBtn, ...s.tileBtnAsk }} title={tr("Ask this student to unmute")}
                onClick={(e) => { e.stopPropagation(); requestUnmute(p.identity); }}>🎙️</button>
            : <button className="lc-tilebtn" style={s.tileBtn} title={tr("Mute this student")}
                onClick={(e) => { e.stopPropagation(); muteStudent(p.identity); }}>
                <MicIcon off={false} size={15} />
              </button>}

          {/* `camPublished` means their camera IS on even if we have not finished
              subscribing to it yet. Keying this off `videoTrack` alone showed the
              "ask them to turn their camera on" prompt for a child whose camera
              was already on — the coach then nags a student who did nothing wrong. */}
          {(p.videoTrack || p.camPublished)
            ? <>
                <button className="lc-tilebtn" style={s.tileBtn} title={tr("Turn this student's camera off")}
                  onClick={(e) => { e.stopPropagation(); cameraOffStudent(p.identity); }}>
                  <CamIcon off={false} size={15} />
                </button>
                {/* Repairs a black tile remotely. Shown only when their camera is
                    meant to be ON — that is exactly when a black tile is wrong. */}
                <button
                  className="lc-tilebtn" style={{ ...s.tileBtn, ...(camFixedIds.includes(String(p.identity)) ? s.tileBtnAsked : {}) }}
                  title={tr("Fix this student's video (no reload needed)")}
                  onClick={(e) => { e.stopPropagation(); restartCamera(p.identity); }}>
                  🔄
                </button>
              </>
            : <button className="lc-tilebtn" style={{ ...s.tileBtn, ...(camAskedIds.includes(String(p.identity)) ? s.tileBtnAsked : s.tileBtnAsk) }}
                title={tr("Ask this student to turn their camera on")}
                onClick={(e) => { e.stopPropagation(); requestCamera(p.identity); }}>
                <CamIcon off size={15} />
              </button>}

          <button
            className="lc-tilebtn" style={{ ...s.tileBtn, ...(String(controllerId) === String(p.identity) ? s.tileBtnOn : {}) }}
            title={String(controllerId) === String(p.identity)
              ? 'Take back board control'
              : 'Give this student board control'}
            onClick={(e) => {
              e.stopPropagation();
              if (String(controllerId) === String(p.identity)) revoke(); else grant(p.identity);
            }}
          >🖱️</button>
        </div>
      )}
    </div>
  );

  const waitingNow = waiting.filter(w => w.state === 'waiting');

  return (
    <div style={s.wrap}>
      {/* Top bar — collapsible on phones / fullscreen so the board gets the height */}
      {barCollapsed && (
        <button
          style={s.barTab}
          title={tr("Show the top bar")}
          onClick={() => setBarCollapsed(false)}
        >▼</button>
      )}
      <div style={{ ...s.topbar, ...(barCollapsed ? { display: 'none' } : {}) }} ref={attachBarObserver}>
        <span style={{ fontWeight: 700 }}>{tr("🔴 Live class")}</span>
        {session && <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, color: '#9ca3af' }}>
          {session.durationMinutes === 0 ? '' : 'Ends in'}
          <Countdown endsAt={session.endsAt} onExpire={autoEnd} unlimited={session.durationMinutes === 0} />
        </span>}
        {/* Teaching board is HOST-only: the coach decides what everyone sees.
            Toggling it broadcasts to all students so they follow along. */}
        {isHost && (
          <button
            style={{ ...s.iconBtn, ...(boardOnStage ? { borderColor: 'rgba(6,182,212,0.5)', color: '#67e8f9' } : {}) }}
            title={showBoard ? tr('Back to video for everyone') : tr('Show the teaching board to everyone')}
            onClick={toggleBoard}
          >♟ {showBoard ? tr('Video') : tr('Teach on board')}</button>
        )}
        {/* HOST: "Activities" stage view — like the teaching board, puts the coach's
            activities (live leaderboards, finished results) on the stage IN class.
            Only CREATE opens a new tab; watching/results all show here. */}
        {isHost && (
          <button
            style={{ ...s.iconBtn, ...(showActivities ? { borderColor: 'rgba(6,182,212,0.5)', color: '#67e8f9' } : {}) }}
            title={showActivities ? tr('Back to the class') : tr('Show class activities & leaderboards')}
            onClick={() => { const next = !showActivities; setShowActivities(next); if (next) loadActivities(); }}
          >🎯 {showActivities ? tr('Close') : tr('Activities')}</button>
        )}
        {iCanShare && (
          <button
            style={{ ...s.screenBtn, ...(lk.connected ? {} : s.btnOff) }}
            disabled={!lk.connected}
            title={lk.connected ? tr('Share your screen') : tr('Available once the video server is connected')}
            onClick={() => lk.screenOn ? lk.toggleScreen() : setSharePrompt(true)}
          >{lk.screenOn ? tr('🛑 Stop share') : tr('🖥️ Share screen')}</button>
        )}
        {/* Mic button + inline device picker (the ˅ opens a mic chooser, Zoom-style). */}
        <div style={s.mediaWrap}>
          <button
            style={{ ...s.mediaBtn, ...(lk.micOn ? s.mediaOn : s.mediaOff), ...((lk.connected && !iAmCoachMuted) ? {} : s.btnOff) }}
            disabled={!lk.connected || iAmCoachMuted}
            title={iAmCoachMuted ? tr('Muted by coach — the coach can let you unmute') : (lk.connected ? (lk.micOn ? tr('Mute microphone') : tr('Unmute microphone')) : tr('Available once the video server is connected'))}
            onClick={lk.toggleMic}
          ><MicIcon off={!lk.micOn || iAmCoachMuted} size={18} /><span>{iAmCoachMuted ? tr('🔒 Muted') : (lk.micOn ? tr('Mic') : tr('Muted'))}</span></button>
          {lk.connected && (
            <button
              style={{ ...s.devCaret, ...(devMenu === 'mic' ? s.devCaretOn : {}) }}
              title={tr("Choose microphone")}
              onClick={() => setDevMenu(m => m === 'mic' ? null : 'mic')}
            >⌄</button>
          )}
          {devMenu === 'mic' && (
            <>
              <div style={s.devBackdrop} onClick={() => setDevMenu(null)} />
              <div style={s.devMenu}>
                <div style={s.devMenuHead}>{tr("Select a microphone")}</div>
                {lk.mics.length === 0 && <div style={s.devMenuEmpty}>{tr("No microphones found")}</div>}
                {lk.mics.map(d => (
                  <button
                    key={d.deviceId}
                    style={{ ...s.devItem, ...(d.deviceId === lk.activeMicId ? s.devItemOn : {}) }}
                    onClick={() => { lk.switchMic(d.deviceId); setDevMenu(null); }}
                  >
                    <span style={s.devCheck}>{d.deviceId === lk.activeMicId ? '✓' : ''}</span>
                    <span style={s.devLabel}>{d.label || 'Microphone'}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Camera button + inline device picker (the ˅ opens a camera chooser). */}
        <div style={s.mediaWrap}>
          <button
            style={{ ...s.mediaBtn, ...(lk.camOn ? s.mediaOn : s.mediaOff), ...(lk.connected ? {} : s.btnOff) }}
            disabled={!lk.connected}
            title={lk.connected ? (lk.camOn ? tr('Turn camera off') : tr('Turn camera on')) : tr('Available once the video server is connected')}
            onClick={lk.toggleCam}
          ><CamIcon off={!lk.camOn} size={18} /><span>{lk.camOn ? tr('Camera') : tr('Off')}</span></button>
          {/* Self-view is hidden — show a one-click way back, since an invisible
              setting is otherwise hard to undo without hunting through the menu. */}
          {hideSelfView && lk.connected && (
            <button
              style={{ ...s.devCaret, width: 'auto', padding: '0 8px', fontSize: 12, color: '#fcd34d', borderColor: 'rgba(245,158,11,0.5)' }}
              title={tr("Your tile is hidden from your own screen (students still see you)")}
              onClick={toggleSelfView}
            >🙈</button>
          )}
          {lk.connected && (
            <button
              style={{ ...s.devCaret, ...(devMenu === 'cam' ? s.devCaretOn : {}) }}
              title={tr("Choose camera")}
              onClick={() => setDevMenu(m => m === 'cam' ? null : 'cam')}
            >⌄</button>
          )}
          {devMenu === 'cam' && (
            <>
              <div style={s.devBackdrop} onClick={() => setDevMenu(null)} />
              <div style={s.devMenu}>
                {/* Hide Self View — removes MY tile from MY screen only. The camera
                    keeps publishing, so students still see me. Same place Zoom puts it. */}
                <button
                  style={{ ...s.devItem, fontWeight: 700 }}
                  onClick={() => { toggleSelfView(); setDevMenu(null); }}
                  title={tr("Your camera stays on — this only changes what you see")}
                >
                  <span style={s.devCheck}>{hideSelfView ? '👁️' : '🙈'}</span>
                  <span style={s.devLabel}>{hideSelfView ? 'Show self view' : 'Hide self view'}</span>
                </button>
                {/* Video effects launcher — light adjustment, touch-up, blur. */}
                <button
                  style={{ ...s.devItem, fontWeight: 700, color: '#67e8f9' }}
                  onClick={() => { setFxOpen(true); setDevMenu(null); }}
                >
                  <span style={s.devCheck}>✨</span>
                  <span style={s.devLabel}>{tr("Video effects…")}</span>
                </button>
                {/* Host-only camera diagnostics: what the sensor supports & is publishing. */}
                {isHost && (
                  <button
                    style={{ ...s.devItem, color: '#9ca3af' }}
                    onClick={() => { setCamInfoOpen(true); setDevMenu(null); }}
                  >
                    <span style={s.devCheck}>ℹ️</span>
                    <span style={s.devLabel}>{tr("Video info (diagnostics)…")}</span>
                  </button>
                )}
                {isHost && (
                  <button
                    style={{ ...s.devItem, color: debugOn ? '#f87171' : '#9ca3af' }}
                    onClick={() => { setDebugOn(v => !v); setDevMenu(null); }}
                  >
                    <span style={s.devCheck}>🐞</span>
                    <span style={s.devLabel}>{debugOn ? 'Turn video debug OFF' : 'Video debug (live)…'}</span>
                  </button>
                )}
                <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '4px 0' }} />
                {/* HOST video placement — where the class videos live (moved here from the
                    top bar, which was crowded). The tracks never unmount; only their
                    container changes, so students' faces stay up even during screen share. */}
                {isHost && (
                  <>
                    <div style={s.devMenuHead}>{tr("Class videos")}</div>
                    {[['dock', '📌', 'Pin videos in the panel'],
                      ['float', '🗗', 'Float videos over the board (drag/resize)'],
                      ['pop', '⧉', 'Pop videos out to their own window (drag to a 2nd monitor)'],
                      ['hidden', '🚫', 'Hide videos (board gets full space)']].map(([m, icon, tip]) => (
                      <button
                        key={m}
                        style={{ ...s.devItem, ...(videoMode === m ? s.devItemOn : {}) }}
                        onClick={() => { setVideoMode(m); setDevMenu(null); }}
                      >
                        <span style={s.devCheck}>{icon}</span>
                        <span style={s.devLabel}>{tr(tip)}</span>
                      </button>
                    ))}
                    {(videoMode === 'float' || videoMode === 'pop') && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 8px' }}>
                        <span style={{ ...s.devLabel, flex: 'none' }}>{tr("Layout")}</span>
                        {colsPicker(false)}
                      </div>
                    )}
                    <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '4px 0' }} />
                  </>
                )}
                <div style={s.devMenuHead}>{tr("Select a camera")}</div>
                {lk.cameras.length === 0 && <div style={s.devMenuEmpty}>{tr("No cameras found")}</div>}
                {lk.cameras.map(d => (
                  <button
                    key={d.deviceId}
                    style={{ ...s.devItem, ...(d.deviceId === lk.activeCameraId ? s.devItemOn : {}) }}
                    onClick={() => { lk.switchCamera(d.deviceId); setDevMenu(null); }}
                  >
                    <span style={s.devCheck}>{d.deviceId === lk.activeCameraId ? '✓' : ''}</span>
                    <span style={s.devLabel}>{d.label || 'Camera'}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        {/* STUDENT: raise / lower hand (Zoom-style — pins your tile to the top). */}
        {!isHost && lk.connected && (
          <button
            style={{ ...s.iconBtn, ...(myHandRaised ? { borderColor: 'rgba(245,158,11,0.6)', color: '#fcd34d', background: 'rgba(245,158,11,0.14)' } : {}) }}
            title={myHandRaised ? tr('Lower your hand') : tr('Raise your hand')}
            onClick={toggleHand}
          >✋ {myHandRaised ? tr('Lower') : tr('Raise')}</button>
        )}
        {/* One-click Participants panel (Zoom-style). Shows a count badge + raised hands. */}
        <button
          style={{ ...s.iconBtn, ...(showParticipants ? { borderColor: 'rgba(6,182,212,0.5)', color: '#67e8f9' } : {}), position: 'relative' }}
          title={tr("Participants")}
          onClick={() => setShowParticipants(v => !v)}
        >
          👥 {allTiles.length}
          {isHost && waitingNow.length > 0 && (
            <span style={{ position: 'absolute', top: -6, right: -6, background: '#f59e0b', color: '#241a05', borderRadius: 'var(--radius-pill)', fontSize: 10, fontWeight: 800, minWidth: 16, height: 16, display: 'grid', placeItems: 'center', padding: '0 4px' }}>{waitingNow.length}</span>
          )}
          {/* ✋ badge when students have hands up (coach sees it at a glance). */}
          {isHost && raisedHandIds.length > 0 && (
            <span style={{ position: 'absolute', bottom: -6, right: -6, background: '#f59e0b', color: '#241a05', borderRadius: 'var(--radius-pill)', fontSize: 10, fontWeight: 800, minWidth: 16, height: 16, display: 'grid', placeItems: 'center', padding: '0 4px' }} title={tr("{length} hand(s) up", { length: raisedHandIds.length })}>✋{raisedHandIds.length}</span>
          )}
        </button>
        {/* Host: clear every raised hand in one click. Students frequently raise and
            never lower, so without this the ✋s accumulate for the whole class. */}
        {isHost && raisedHandIds.length > 0 && (
          <button
            style={{ ...s.iconBtn, borderColor: 'rgba(245,158,11,0.6)', color: '#fcd34d', background: 'rgba(245,158,11,0.14)' }}
            title={tr("Lower all raised hands")}
            onClick={lowerAllHands}
          >✋ Lower all ({raisedHandIds.length})</button>
        )}
        <button style={s.iconBtn} title={isFs ? 'Exit fullscreen' : 'Fullscreen (video if shown, else the class)'} onClick={toggleVideoFullscreen}>
          {isFs ? '🡼' : '⛶'}
        </button>
        {isHost && <button style={s.endBtn} onClick={endClass}>{tr("End")}</button>}
        {/* STUDENT: the way out. Students reported there was no "leave" control
            at all — because there wasn't one: the toolbar's only exit was the
            host-gated "End" above, so students resorted to closing the tab.
            Labelled "Leave" (never "End") so it is obvious this affects only
            them, and kept in red like the host's End so the eye finds it in the
            same place. */}
        {!isHost && (
          <button style={s.leaveBtn} title={tr("Leave this class (it keeps running for everyone else)")} onClick={leaveClass}>
            {tr("🚪 Leave")}
          </button>
        )}
        {/* Collapse the bar so the board gets its height (phones and fullscreen). */}
        {(isNarrow || isFs) && (
          <button style={s.iconBtn} title={tr("Hide the top bar")} onClick={() => setBarCollapsed(true)}>▲</button>
        )}
      </div>
      {/* Video couldn't connect after retries — say so plainly, with a way to try
          again. (Board + chat keep working on the main connection.) */}
      {(videoFailed || lk.connectError) && !lk.connected && lkCredsRef.current && (
        <div style={s.noteBar}>
          <span style={{ flex: 1 }}>
            {tr("⚠️ Video couldn’t connect, so you can’t see or hear the class. The board and chat still work. If this keeps happening, your network may be blocking video — try a mobile hotspot.")}
          </span>
          <button style={s.shareGo} disabled={videoRetrying} onClick={() => connectVideo(1)}>
            {videoRetrying ? tr('Connecting…') : tr('Reconnect video')}
          </button>
        </div>
      )}
      {note && (
        <div style={s.noteBar}>
          <span style={{ flex: 1 }}>{note}</span>
          <button style={s.noteClose} title={tr("Dismiss")} aria-label={tr("Dismiss")} onClick={() => setNote('')}>✕</button>
        </div>
      )}

      {/* ── "YOU HAVE THE BOARD" TOAST ──────────────────────────────────────
          A student had no way of knowing the coach had handed them control:
          the only sign was a small grey line under the board, which nobody
          reading the position ever noticed — so the coach announced it aloud
          every time.

          A TOAST, not a modal: control is granted mid-lesson and a full-screen
          dialog would cover the very board the student is being asked to play
          on. It names them directly, says what to do, and clears itself after
          40 seconds. Dismissable early, because a child who has understood
          should not have to wait it out. */}
      {grantToast && (
        <div style={{
          ...s.grantToast,
          borderColor: grantToast.tone === 'info'
            ? 'rgba(148,163,184,0.5)' : 'rgba(34,197,94,0.55)',
        }} role="status" aria-live="polite">
          <span style={s.grantToastIcon} aria-hidden="true">{grantToast.icon}</span>
          <span style={{ minWidth: 0, flex: 1 }}>
            <span style={{
              ...s.grantToastTitle,
              color: grantToast.tone === 'info' ? '#cbd5e1' : '#86efac',
            }}>{grantToast.title}</span>
            <span style={s.grantToastBody}>{grantToast.body}</span>
          </span>
          {/* An explicit OK, not just a small ×. A child who has read the
              message wants to make it go away, and a 12px close cross is not a
              target a nine-year-old reliably hits on a phone. */}
          <button style={s.grantToastOk} onClick={() => setGrantToast(null)}>{"OK"}</button>
        </div>
      )}

      {/* Student consent popup: "Coach wants you to unmute" — green/red choice. */}
      {unmuteRequest && !isHost && (
        <div style={s.unmuteOverlay}>
          <div style={s.unmuteCard}>
            <div style={{ fontSize: 40 }}>🎙️</div>
            <h3 style={{ margin: '8px 0 4px', fontSize: 18, fontWeight: 800 }}>{tr("Coach wants you to unmute")}</h3>
            <p style={{ fontSize: 13.5, color: 'rgba(226,232,240,0.75)', margin: '0 0 16px' }}>
              {tr("Your coach is asking you to turn your microphone on. You can unmute, or stay muted.")}
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button style={s.unmuteYes} onClick={acceptUnmute}>{tr("🔊 Unmute")}</button>
              <button style={s.unmuteNo} onClick={declineUnmute}>{tr("🔇 Stay muted")}</button>
            </div>
          </div>
        </div>
      )}

      {/* Coach asked me to turn my camera on — consent, never forced (same model as
          the unmute request above). */}
      {cameraRequest && !isHost && (
        <div style={s.unmuteOverlay}>
          <div style={s.unmuteCard}>
            <div style={{ fontSize: 40 }}>📹</div>
            <h3 style={{ margin: '8px 0 4px', fontSize: 18, fontWeight: 800 }}>{tr("Coach wants you to turn your camera on")}</h3>
            <p style={{ fontSize: 13.5, color: 'rgba(226,232,240,0.75)', margin: '0 0 16px' }}>
              {tr("Your coach is asking you to switch your camera on. You can turn it on, or keep it off.")}
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button style={s.unmuteYes}
                onClick={() => { setCameraRequest(false); if (!lk.camOn) lk.toggleCam(); }}>{tr("📹 Turn on")}</button>
              <button style={s.unmuteNo} onClick={() => setCameraRequest(false)}>{tr("Keep it off")}</button>
            </div>
          </div>
        </div>
      )}

      {/* Coach started a simul — student decides whether to join (same consent model). */}
      {simulJoinRequest && !isHost && (
        <div style={s.unmuteOverlay}>
          <div style={s.unmuteCard}>
            <div style={{ fontSize: 40 }}>♟</div>
            <h3 style={{ margin: '8px 0 4px', fontSize: 18, fontWeight: 800 }}>{tr("Your coach started a simul")}</h3>
            <p style={{ fontSize: 13.5, color: 'rgba(226,232,240,0.75)', margin: '0 0 16px' }}>
              {tr("Play a game against your coach along with the rest of the class. Join?")}
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button style={s.unmuteYes} onClick={simulJoin}>{tr("♟ Join simul")}</button>
              <button style={s.unmuteNo} onClick={() => setSimulJoinRequest(false)}>{tr("Not now")}</button>
            </div>
          </div>
        </div>
      )}

      {/* Student's own game finished → clear win/loss/draw popup, so beginners don't
          miss the tiny inline "game over" line on the board. */}
      {gameOverPopup && !isHost && (() => {
        // Two ways out. If classmates are still playing, the DEFAULT is to keep
        // watching (kids who finish first would otherwise sit on a dead board or be
        // dumped out of the games entirely). Staying just closes the popup —
        // `myGame` is now null (my game isn't active), so the stage falls through to
        // the spectator view of a live game.
        const watchOthers = () => { setGameOverPopup(null); setLeftClassGame(false); };
        const backToClass = () => { setGameOverPopup(null); setLeftClassGame(true); };
        // Only offer "watch" when there is actually another live game to watch.
        const canWatch = anyGameActive && !!spotlightGame;
        return (
        <div style={s.unmuteOverlay} onClick={canWatch ? watchOthers : backToClass}>
          <div style={{ ...s.unmuteCard, borderTop: `4px solid ${
            gameOverPopup.outcome === 'win' ? '#22c55e' : gameOverPopup.outcome === 'loss' ? '#ef4444' : '#eab308'
          }` }} onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: 52 }}>{gameOverPopup.emoji}</div>
            <h3 style={{ margin: '8px 0 4px', fontSize: 22, fontWeight: 800, color:
              gameOverPopup.outcome === 'win' ? '#6ee7b7' : gameOverPopup.outcome === 'loss' ? '#fca5a5' : '#fde047' }}>
              {gameOverPopup.title}
            </h3>
            <p style={{ fontSize: 14, color: 'rgba(226,232,240,0.75)', margin: '0 0 16px' }}>
              {tr("Your game has ended ·")} <b>{gameOverPopup.reason}</b>
            </p>
            {canWatch ? (
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                <button style={s.unmuteYes} onClick={watchOthers}>{tr("👀 Watch the other games")}</button>
                <button style={s.unmuteNo} onClick={backToClass}>{tr("Back to class")}</button>
              </div>
            ) : (
              <button style={s.unmuteYes} onClick={backToClass}>{tr("OK — back to class")}</button>
            )}
          </div>
        </div>
        );
      })()}

      {/* Remote voices. Mounted here, at page level, so playback NEVER depends on
          whether a participant's tile happens to be rendered. */}
      <RemoteAudio participants={lk.participants || []} />

      {/* Browsers block audio until the page gets a real user gesture. When that
          happens every remote voice is silent with no error, so offer one tap to
          turn sound on rather than leaving the coach wondering. */}
      {/* CAMERA / MIC PROBLEM BANNER.
          The hook has classified device failures into blocked / missing / busy /
          failed since day one, and exposes `retryDevices` — but NOTHING ever
          rendered either. So when a camera would not turn on, the user pressed
          the button repeatedly and got no feedback at all, which is exactly what
          happened in a real class. Silence is the worst possible response: it
          reads as "the app is broken" when the actual cause is usually another
          program holding the camera. */}
      {lk.deviceIssue && (
        <div style={{
          position: 'fixed', bottom: 150, left: '50%', transform: 'translateX(-50%)',
          zIndex: 100003, padding: '12px 18px', borderRadius: 'var(--radius-lg)', maxWidth: 460,
          border: '1px solid rgba(248,113,113,0.5)', background: 'rgba(30,10,10,0.97)',
          color: '#fecaca', fontSize: 13, lineHeight: 1.5, textAlign: 'center',
          boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
        }}>
          <div style={{ fontWeight: 800, marginBottom: 4 }}>
            {lk.deviceIssue.kind === 'blocked' ? (lk.deviceIssue.cam && lk.deviceIssue.mic ? '🚫 Camera and mic are blocked' : lk.deviceIssue.cam ? '🚫 Camera is blocked' : '🚫 Microphone is blocked')
              : lk.deviceIssue.kind === 'missing' ? '🔌 No camera or mic found'
              : lk.deviceIssue.kind === 'busy' ? '📷 Camera is in use by another app'
              : '⚠️ Could not start camera or mic'}
          </div>
          <div style={{ opacity: 0.9 }}>
            {lk.deviceIssue.kind === 'blocked' ? 'Click the 🔒 icon in the address bar, allow camera and microphone, then press Try again.'
              : lk.deviceIssue.kind === 'missing' ? 'Check that your camera is plugged in, then try again.'
              : lk.deviceIssue.kind === 'busy' ? 'Close Zoom, Teams or any other app using the camera, then try again.'
              : 'Something stopped the camera starting. Try again.'}
          </div>
          <button
            type="button"
            onClick={() => lk.retryDevices?.()}
            style={{
              marginTop: 9, padding: '7px 16px', borderRadius: 'var(--radius-pill)', border: 'none',
              background: '#f87171', color: '#180a0a', fontWeight: 800,
              fontSize: 13, cursor: 'pointer',
            }}
          >
            {tr("🔄 Try again")}
          </button>
        </div>
      )}

      {lk.audioBlocked && (
        <button
          type="button"
          onClick={() => lk.enableAudio?.()}
          style={{
            position: 'fixed', bottom: 90, left: '50%', transform: 'translateX(-50%)',
            zIndex: 100003, padding: '10px 18px', borderRadius: 'var(--radius-pill)',
            border: '1px solid rgba(6,182,212,0.5)', background: 'rgba(10,15,30,0.96)',
            color: '#67e8f9', fontWeight: 700, fontSize: 14, cursor: 'pointer',
            boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
          }}
        >
          {tr("🔊 Tap to enable sound")}
        </button>
      )}

      {/* When I'm the presenter, a slim banner confirms I'm sharing — my controls
          stay right above it (Zoom-style), instead of my screen taking over. */}
      {iAmSharing && (
        <div style={s.shareBanner}>
          {tr("🖥️ You’re sharing your screen — students can see it.")}
          <button style={s.shareStop} onClick={lk.toggleScreen}>{tr("Stop sharing")}</button>
        </div>
      )}

      <div style={{ ...s.body, flexWrap: isNarrow ? 'wrap' : 'nowrap',
        ...(isPhone ? { gap: 8, padding: '8px 8px 12px' } : {}) }}>
        {/* ── STAGE: a REMOTE screen wins; else board (if toggled); else big Zoom grid ── */}
        <div style={s.stage}>
          {activitiesOnStage ? (
            <ActivitiesStage
              races={actRaces}
              tournaments={actTournaments}
              loading={actLoading}
              onReload={loadActivities}
              onClose={() => setShowActivities(false)}
              sessionId={session?.id || null}
              // Play in class (coach): the admitted roster + live game state + emit helpers.
              participants={waiting}
              classGames={classGames}
              classSpotlightId={classSpotlightId}
              classHasClock={classHasClock}
              onStartGames={cgStart}
              onSpotlight={cgSpotlight}
              onEndGames={cgEndAll}
              playEnded={playEnded}
              onReview={reviewClassGame}
              // Simul (coach): create + lobby, below the tournaments.
              simul={simul}
              onSimulCreate={simulCreate}
              onSimulStart={simulStart}
              onSimulEnd={simulEnd}
              // Vs Computer: the coach sends the CURRENT teaching-board position,
              // so there is no second editor to learn.
              engineGame={engineGame}
              onEngineCreate={engineCreate}
              onEngineStart={engineStart}
              onEngineEnd={engineEnd}
              boardFen={curFen}
            />
          ) : engineOnStage && isHost ? (
            // COACH: watch every student's board; click one to spotlight it.
            <EngineCoachStage
              game={engineGame}
              onReview={reviewEngineBoard}
              onClear={engineClear}
              // The engine grid owns the whole stage, so size it from the STAGE,
              // not from `boardWidth`. That is the teaching board's own
              // (user-resizable, 420-720) width, and clamping to it kept every
              // student board small no matter how big the monitor was.
              boardWidth={Math.max(360, (stageSize.w || 520) - 40)}
              onFocus={engineFocus}
              onEnd={engineEnd}
            />
          ) : engineOnStage ? (
            // STUDENT: play your own board against Stockfish in YOUR browser.
            <EngineStudentStage
              game={engineGame}
              myBoard={myEngineBoard}
              socket={socket}
              sessionId={session?.id}
              // The student is PLAYING this one, so give it real room: the stage
              // width, capped so it still fits a laptop's height alongside the
              // move list. Previously clamped to the teaching board's width,
              // which made it needlessly small on a big screen.
              boardWidth={Math.max(360, Math.min(560, (stageSize.w || 520) - 40, (stageSize.h || 600) - 150))}
            />
          ) : simulOnStage && isHost ? (
            // COACH simul: one big active board + a strip of small boards to swap.
            <SimulCoachStage
              simul={simul}
              activeBoard={simulActiveBoard}
              boardWidth={Math.min(boardWidth, Math.max(360, (stageSize.w || 520) - 40))}
              onMove={simulMove}
              onFocus={simulFocus}
              onEnd={simulEnd}
            />
          ) : simulOnStage ? (
            // STUDENT simul: play your own board, or (didn't join) watch the coach's active board.
            <SimulStudentStage
              myBoard={mySimulBoard}
              myColor={myStudentColor}
              activeBoard={simulActiveBoard}
              boards={simul?.boards || []}
              boardWidth={Math.min(boardWidth, Math.max(360, (stageSize.w || 520) - 40))}
              onMove={simulMove}
              onResign={simulResign}
            />
          ) : classGameOnStage ? (
            // STUDENT stage: play your own board, or watch the spotlighted board.
            <ClassGameStudentStage
              myGame={myGame}
              myColor={myColor}
              spotlightGame={spotlightGame}
              hasClock={classHasClock}
              boardWidth={Math.min(boardWidth, Math.max(360, (stageSize.w || 520) - 40))}
              onMove={cgMove}
              onResign={cgResign}
              finishedMyGame={!!myFinishedGame}
              watchableGames={watchableGames}
              onWatch={setWatchGameId}
            />
          ) : remoteScreen ? (
            <MediaTile track={remoteScreen.screenTrack} muted label={tr("{name}'s screen", { name: remoteScreen.name })} isScreen />
          ) : boardOnStage ? (
            // nowrap on wide screens keeps [positions | board | moves+engine] as three
            // fixed columns so collapsing Moves never drops the card to the bottom of the
            // page. On narrow screens we still allow wrap so it stacks gracefully.
            // `justifyContent: center` overflows EQUALLY on both sides once the
            // columns exceed the stage, which pushed the positions card off the left
            // edge. `flex-start` keeps the row anchored so nothing is ever clipped;
            // `margin: 0 auto` on the row still centres it when there IS spare room.
            // `wrap` is required (not nowrap) so the host's content panel — which has
            // flexBasis 100% — can break onto its own line below the columns. The
            // columns themselves are flexShrink: 0, so they still stay side by side.
            <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flexWrap: 'wrap', maxWidth: '100%', margin: '0 auto', justifyContent: 'flex-start', minWidth: 0 }}>
              {/* LEFT of the board (host-only): the clickable list — course lessons,
                  library items, or study positions depending on the active tab. */}
              {isHost && (() => {
                // Course tab with a course chosen → its lessons.
                const course = contentTab === 'courses' ? courses.find(c => c.id === pickCourse) : null;
                if (course) {
                  return (
                    <div style={s.posList}>
                      <div style={s.posListTitle}>{tr("Lessons (")}{course.lessons.length})</div>
                      {course.lessons.map((l, i) => (
                        <button key={i} style={s.posItem} title={l.name} onClick={() => loadItem(l)}>
                          <b>{i + 1}.</b> {l.name}{l.kind === 'game' ? ' ♟' : l.kind === 'study' ? ' 📖' : ''}
                        </button>
                      ))}
                    </div>
                  );
                }
                // Library tab → saved items.
                if (contentTab === 'library' && libraryItems.length > 0) {
                  return (
                    <div style={s.posList}>
                      <div style={s.posListTitle}>{tr("Saved (")}{libraryItems.length})</div>
                      {libraryItems.map((it, i) => (
                        <button key={i} style={s.posItem} title={it.name} onClick={() => loadItem(it)}>
                          <b>{i + 1}.</b> {it.name}{it.kind === 'game' ? ' ♟' : ''}
                        </button>
                      ))}
                    </div>
                  );
                }
                // Study positions — ONLY on the Studies tab. Guarding on contentTab
                // means switching to Puzzles/Courses/Library/Games hides this list
                // (the positions state is kept, so returning to Studies restores it).
                // The coach owns the loaded chapter when browsing "My studies" with a
                // study+chapter chosen → they get a "Save current position here" button
                // AND the list shows even when the chapter is still empty.
                const ownLoadedChapter = studySource === 'mine' && !!pickStudy && !!pickChapter;
                if (contentTab === 'studies' && (positions.length > 0 || ownLoadedChapter)) {
                  return (
                    <div style={s.posList}>
                      <div style={s.posListTitle}>{tr("Positions (")}{positions.length})</div>
                      {posLoading ? <div style={{ color: '#9ca3af', fontSize: 12 }}>{tr("Loading…")}</div> : (<>
                        {positions.map((p, i) => (
                          <button key={i} style={s.posItem} title={p.title} onClick={() => setBoardFen(p.fen)}>
                            <b>{i + 1}.</b> {p.title || tr("Position {v0}", { v0: i + 1 })}
                          </button>
                        ))}
                        {positions.length === 0 && ownLoadedChapter && (
                          <div style={{ fontSize: 12, color: '#9ca3af', padding: '2px 0' }}>
                            {tr("No positions yet — set up the board and save it here.")}
                          </div>
                        )}
                        {/* Author-in-place: only for the coach's OWN loaded chapter.
                            Public/Nexus studies never show this — they can't be edited. */}
                        {ownLoadedChapter && (
                          <>
                            <button style={s.createPosBtn} onClick={quickSaveToLoadedChapter} disabled={quickSaveBusy}>
                              {quickSaveBusy ? tr('Saving…') : tr('➕ Save current position here')}
                            </button>
                            {quickSaveMsg && (
                              <div style={{ fontSize: 11.5, color: quickSaveMsg.startsWith('✓') ? '#6ee7b7' : '#fca5a5', textAlign: 'center' }}>{quickSaveMsg}</div>
                            )}
                          </>
                        )}
                      </>)}
                    </div>
                  );
                }
                return null;
              })()}

              {wbPanel.open && wbPanel.side === 'left' && wbPanelEl}

              {/* Board column — hugs the board. The old flat 560px host minimum left
                  a wide empty gap beside a smaller board (the board is centred in the
                  column). The panel below needs ~460px to keep its tabs readable, so
                  only fall back to that when the board is genuinely narrower. */}
              <div style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 0,
                width: isHost ? Math.max(boardBoxSize, 460) : boardBoxSize,
                minWidth: 0,
              }}>
                {/* Relative wrapper (inline-block so it hugs the board) for the resize
                    handle. The board component now reserves its coordinate gutter only on
                    the sides that actually render labels (bottom+left), so there is no
                    empty top/right gutter to crop — negative margins here would clip the
                    board's own top rank. */}
                {/* Board + who-to-move, side by side. The badge sits to the RIGHT
                    of the board rather than under it: beside the position it is
                    read at a glance, whereas below it competed with the controls
                    and got skipped. `alignItems: flex-start` keeps it level with
                    the top of the board instead of floating at the middle. */}
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14, flexWrap: 'wrap', justifyContent: 'center' }}>
                {/* The whiteboard toolbar floats just ABOVE the board; the stage is
                    overflow:auto and the board sits at its top edge, so without this
                    room the toolbar was clipped and the whiteboard looked dead. */}
                <div style={{ position: 'relative', display: 'inline-block', lineHeight: 0, marginTop: isHost && wbActive ? wbToolbarSpace(shownBoardW) : 0 }}>
                  <Chessboard position={curFen} lastMove={lastMove} boardWidth={shownBoardW} draggable={!!iControl && !wbActive} onDrop={onDrop}
                    orientation={boardOrientation}
                    onFlip={flipBoard}
                    arrows={drawArrows}
                    syncedHighlights={drawHighlights}
                    clearDrawingsKey={curFen}
                    onDrawingChange={iControl && !wbActive ? onBoardDrawing : undefined}
                    resizable={!!iControl}
                    onResize={iControl ? setBoardWidth : undefined}
                  />
                  <WhiteboardOverlay
                    width={shownBoardW} height={shownBoardW}
                    isHost={isHost} orientation={boardOrientation} active={wbActive} strokes={wbStrokes} texts={wbTexts}
                    onUpdate={onWhiteboardUpdate}
                  />
                </div>

                </div>

                {!isHost && (
                <div
                  role="status"
                  aria-label={tr("{v0} to move", { v0: turnToMove === 'white' ? 'White' : 'Black' })}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                    marginTop: 6, padding: '6px 14px', borderRadius: 10,
                    background: turnToMove === 'white' ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.42)',
                    border: `1px solid ${turnToMove === 'white' ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.24)'}`,
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 20, height: 20, borderRadius: '50%',
                      background: turnToMove === 'white' ? '#f8fafc' : '#0b0f14',
                      border: '2px solid rgba(255,255,255,0.7)',
                      flex: 'none',
                    }}
                  />
                  <span style={{ fontSize: 13, fontWeight: 800, color: '#f1f5f9' }}>
                    {turnToMove === 'white' ? 'White' : 'Black'} {tr("to move")}
                  </span>
                </div>
                )}

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                  {/* "Your coach is teaching" is gone: a student sitting in the
                      classroom already knows that, so it was a line of text
                      earning nothing beside the board. The two remaining
                      messages both say something the reader cannot otherwise
                      tell — that the coach is driving, or that control has been
                      handed to THIS student and a move is expected of them. */}
                  {(isHost || iControl) && (
                    <span style={{ color: '#9ca3af', fontSize: 12 }}>
                      {isHost ? tr('You’re teaching — everyone follows')
                        : 'Your coach gave you control — make your move'}
                    </span>
                  )}
                  {/* Move navigation (host/controller drives; syncs to all). */}
                  {iControl && (
                    <span style={{ display: 'flex', gap: 4 }}>
                      <button style={s.zoomBtn} title={tr("Start")} onClick={goStart}>⏮</button>
                      <button style={s.zoomBtn} title={tr("Back")} onClick={stepBack}>◀</button>
                      <button style={s.zoomBtn} title={tr("Forward")} onClick={stepFwd}>▶</button>
                      <button style={s.zoomBtn} title={tr("End")} onClick={goEnd}>⏭</button>
                    </span>
                  )}
                  {/* Flip. For the COACH this turns the whole class's board, so
                      "let's look at this from Black's side" actually works —
                      before, the coach flipped alone and then described a board
                      nobody else was looking at. For a student it stays a local
                      preference, so one child flipping never moves the class. */}
                  <button style={s.zoomBtn} title={iControl ? 'Flip board for everyone' : 'Flip board (only you)'}
                    onClick={() => flipBoard()}>
                    ⇅
                  </button>
                  {isHost && (
                    <button
                      style={{ ...s.zoomBtn, ...(wbActive ? { border: '1.5px solid #06b6d4', background: 'rgba(6,182,212,0.2)', color: '#67e8f9' } : {}) }}
                      title={wbActive ? tr('Close whiteboard') : tr('Whiteboard — draw & type on the board')}
                      onClick={() => setWbActive(v => !v)}
                    >
                      🖊
                    </button>
                  )}
                  {isHost && (
                    <button
                      style={{ ...s.zoomBtn, ...(wbPanel.open ? { border: '1.5px solid #06b6d4', background: 'rgba(6,182,212,0.2)', color: '#67e8f9' } : {}) }}
                      title={wbPanel.open ? tr('Close side whiteboard') : tr('Side whiteboard — a blank board beside the chessboard')}
                      onClick={() => changeWbPanel({ open: !wbPanel.open })}
                    >
                      📋
                    </button>
                  )}
                </div>
              </div>
              {/* ── board column ends ── */}

              {wbPanel.open && wbPanel.side === 'right' && wbPanelEl}

              {/* Host content panel. Rendered as the LAST child of the stage row with
                  `order: 1` + a full-width flex-basis, so it drops onto its own line
                  BELOW the row and spans the board AND the Stockfish/Moves column. */}
                {isHost && (
                  <div style={{ ...s.loadPanel, ...s.loadPanelSpan }}>
                    {/* Top-level content tabs */}
                    <div style={s.srcTabs}>
                      {[['studies', '📚 Studies'], ['courses', '🎓 Courses'], ['library', '📁 Library'], ['puzzles', '🧩 Puzzles'], ['games', '♟ Games']].map(([v, label]) => (
                        <button key={v}
                          style={{ ...s.srcTab, ...(contentTab === v ? s.srcTabOn : {}) }}
                          onClick={() => setContentTab(v)}>{label}</button>
                      ))}
                    </div>

                    {/* STUDIES: source → study → chapter */}
                    {contentTab === 'studies' && (
                      <>
                        <div style={s.srcTabs}>
                          {/* Endgames is a study source too — same row as Nexus. */}
                          {[['mine', 'My studies'], ['public', 'Public'], ['nexus', 'Nexus'], ['endgames', '♔ Endgames']].map(([v, label]) => (
                            <button key={v}
                              style={{ ...s.srcTab, ...(studySource === v ? s.srcTabOn : {}) }}
                              onClick={() => setStudySource(v)}>{label}</button>
                          ))}
                        </div>

                        {studySource === 'endgames' ? (
                          <>
                            {/* Free browse vs the coach's premium picks. The premium row
                                only appears when they actually have usable picks. */}
                            {Object.keys(egPremium).length > 0 && (
                              <div style={s.srcTabs}>
                                <button style={{ ...s.srcTab, ...(egSource === 'browse' ? s.srcTabOn : {}) }}
                                  onClick={() => setEgSource('browse')}>{tr("All endgames")}</button>
                                <button style={{ ...s.srcTab, ...(egSource === 'premium' ? s.srcTabOn : {}) }}
                                  onClick={() => setEgSource('premium')}>{tr("👑 Premium")}</button>
                              </div>
                            )}

                            {egSource === 'premium' && Object.keys(egPremium).length > 0 ? (
                              <>
                                {/* Premium: pick a TYPE first, same flow as browse. */}
                                <select style={{ ...s.loadInput, fontFamily: 'inherit' }} value={egPremFamily}
                                  onChange={e => setEgPremFamily(e.target.value)}>
                                  <option value="">{tr("Choose an endgame type…")}</option>
                                  {Object.entries(egPremium).map(([fam, picks]) => (
                                    <option key={fam} value={fam}>
                                      {EG_LABEL[fam] || fam} ({picks.length})
                                    </option>
                                  ))}
                                </select>
                                {egPremFamily && (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 260, overflowY: 'auto' }}>
                                    {(egPremium[egPremFamily] || []).map(p => (
                                      <button key={p._id} style={s.posItem} title={p.idea || p.title}
                                        onClick={() => setBoardFen(p.fen)}>
                                        <b>👑</b> {p.title || tr('Endgame')}
                                        {p.goal ? ` · ${String(p.goal).replace(/_/g, ' ')}` : ''}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </>
                            ) : (
                              <>
                                <select style={{ ...s.loadInput, fontFamily: 'inherit' }} value={egFamily}
                                  onChange={e => setEgFamily(e.target.value)}>
                                  <option value="">{tr("Choose an endgame type…")}</option>
                                  {egFamilies.map(f => (
                                    <option key={f.family} value={f.family} disabled={!f.count}>
                                      {f.label} ({f.count})
                                    </option>
                                  ))}
                                </select>
                                {egLoading && <div style={{ fontSize: 12, color: '#9ca3af' }}>{tr("Loading positions…")}</div>}
                                {!egLoading && egFamily && (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 260, overflowY: 'auto' }}>
                                    {egList.length === 0 && <div style={{ fontSize: 12, color: '#9ca3af' }}>{tr("No positions found.")}</div>}
                                    {egList.map((g, i) => (
                                      <button key={g.id || i} style={s.posItem}
                                        title={`${g.white} vs ${g.black}${g.year ? ` (${g.year})` : ''}`}
                                        onClick={() => setBoardFen(g.fen)}>
                                        <b>{i + 1}.</b> {g.white} {tr("vs")} {g.black}
                                        {g.year ? ` · ${g.year}` : ''}
                                        {g.pieceCount ? ` · ${g.pieceCount}p` : ''}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </>
                            )}
                          </>
                        ) : (
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <select style={{ ...s.loadInput, flex: 1, fontFamily: 'inherit' }} value={pickStudy}
                              onChange={e => { setPickStudy(e.target.value); setPickChapter(''); }}>
                              <option value="">{tr("Choose a study…")}</option>
                              {studies.map(st => <option key={st.id} value={st.id}>{st.name}</option>)}
                            </select>
                            <select style={{ ...s.loadInput, flex: 1, fontFamily: 'inherit' }} value={pickChapter}
                              disabled={!pickStudy}
                              onChange={e => setPickChapter(e.target.value)}>
                              <option value="">{tr("Choose a chapter…")}</option>
                              {(studies.find(st => st.id === pickStudy)?.chapters || []).map(ch => (
                                <option key={ch.id} value={ch.id}>{ch.name}{ch.count != null ? ` (${ch.count})` : ''}</option>
                              ))}
                            </select>
                          </div>
                        )}
                      </>
                    )}

                    {/* COURSES: pick a course → its lessons become the left list */}
                    {contentTab === 'courses' && (
                      <select style={{ ...s.loadInput, fontFamily: 'inherit' }} value={pickCourse}
                        onChange={e => setPickCourse(e.target.value)}>
                        <option value="">{courses.length ? tr('Choose a course…') : tr('No courses yet')}</option>
                        {courses.map(c => <option key={c.id} value={c.id}>{c.title} ({c.lessons.length})</option>)}
                      </select>
                    )}

                    {/* LIBRARY: saved positions/games become the left list */}
                    {contentTab === 'library' && (
                      <div style={{ fontSize: 12, color: '#9ca3af' }}>
                        {libraryItems.length ? tr("{length} saved item(s) — click one on the left to load.", { length: libraryItems.length }) : tr('No saved positions/games yet.')}
                      </div>
                    )}

                    {/* PUZZLES: 4 mode cards + rating-range picker (practice, no ratings) */}
                    {contentTab === 'puzzles' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {/* Row 1 — Puzzle level and Healthy Mix side by side: pick the
                            difficulty, then start straight away. */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 12, color: '#9ca3af' }}>{tr("Puzzle level:")}</span>
                          <select style={{ ...s.loadInput, width: 'auto', fontFamily: 'inherit' }}
                            value={`${ratingMin}-${ratingMax}`}
                            onChange={e => { const [a, b] = e.target.value.split('-').map(Number); setRatingMin(a); setRatingMax(b); }}>
                            {[[400,800],[801,1000],[1001,1200],[1201,1400],[1401,1600],[1601,1800],[1801,2000],[2001,2400],[2401,3000]].map(([a,b]) => (
                              <option key={a} value={`${a}-${b}`}>{a}–{b}</option>
                            ))}
                          </select>
                          <button style={{ ...s.puzCard, flex: 1, minWidth: 140 }}
                            onClick={() => loadPuzzle('healthymix')}>{tr("🥗 Healthy Mix")}</button>
                        </div>

                        {/* Row 2 — Theme picker + its own Load button. */}
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                          <select style={{ ...s.loadInput, flex: 1, minWidth: 150, fontFamily: 'inherit' }} value={puzzleTheme}
                            onChange={e => setPuzzleTheme(e.target.value)}>
                            <option value="">{tr("🎯 Themes — pick one…")}</option>
                            {puzzleThemes.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
                          </select>
                          <button style={s.loadBtn} disabled={!puzzleTheme} onClick={() => loadPuzzle('theme')}>{tr("Load theme")}</button>
                        </div>

                        {/* Row 3 — Pieces: the mode button, the count, then Load. */}
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                          <button style={{ ...s.puzCard, width: 'auto', ...(puzzleMode === 'pieces' ? s.srcTabOn : {}) }}
                            onClick={() => { setContentTab('puzzles'); loadPuzzle('pieces'); }}
                            disabled={!puzzlePieces} title={!puzzlePieces ? tr('Pick a piece count first') : ''}>{tr("♟ Pieces")}</button>
                          <span style={{ fontSize: 12, color: '#9ca3af' }}>{tr("Pieces on board:")}</span>
                          <select style={{ ...s.loadInput, width: 'auto', fontFamily: 'inherit' }} value={puzzlePieces}
                            onChange={e => setPuzzlePieces(e.target.value)}>
                            <option value="">{tr("any")}</option>
                            {[3,4,5,6,7,8,10,12,16,20,24,32].map(n => <option key={n} value={n}>{n}</option>)}
                          </select>
                          <button style={s.ghostSm} disabled={!puzzlePieces} onClick={() => loadPuzzle('pieces')}>{tr("Load pieces")}</button>
                        </div>
                        {/* Active-puzzle status + Next/Exit now live in a compact bar
                            directly below the Moves card (no scrolling). */}
                        {puzzle && (
                          <div style={{ fontSize: 12, color: '#9ca3af' }}>
                            {tr("Puzzle loaded — use")} <b>{tr("Next ▶")}</b> / <b>{tr("Exit")}</b> {tr("below the Moves card.")}
                          </div>
                        )}
                        {puzzleStatus === 'none' && <div style={{ color: '#fca5a5', fontSize: 12 }}>{tr("No puzzle found for that level/topic — try a wider range.")}</div>}
                      </div>
                    )}

                    {/* GAMES: fetch a student's recent Lichess / Chess.com games and
                        load one onto the board to review (raw game, no analysis). */}
                    {contentTab === 'games' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={s.srcTabs}>
                          {[['lichess', 'Lichess'], ['chesscom', 'Chess.com'], ['masters', '♛ Masters']].map(([v, label]) => (
                            <button key={v}
                              style={{ ...s.srcTab, ...(gamePlatform === v ? s.srcTabOn : {}) }}
                              onClick={() => setGamePlatform(v)}>{label}</button>
                          ))}
                        </div>
                        {gamePlatform === 'masters' ? (
                          <>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <select style={{ ...s.loadInput, width: 'auto', fontFamily: 'inherit' }}
                                value={mgField} onChange={e => { setMgField(e.target.value); setMgList([]); setMgErr(''); }}>
                                <option value="player">{tr("Player")}</option>
                                <option value="opening">{tr("Opening")}</option>
                              </select>
                              {/* OPENING: two dropdowns, family then variation.
                                  A free-text box was the wrong control here —
                                  the server matches `opening` EXACTLY, so a
                                  coach typing "Sicilian" got nothing back
                                  unless they guessed the stored wording
                                  letter-for-letter. Every option below comes
                                  from the data, so each one returns games. */}
                              {mgField === 'opening' ? (
                                <>
                                  <select
                                    style={{ ...s.loadInput, flex: 1, fontFamily: 'inherit', minWidth: 150 }}
                                    value={mgFamily}
                                    onChange={e => { setMgFamily(e.target.value); setMgList([]); setMgErr(''); }}
                                  >
                                    <option value="">{tr("Choose an opening…")}</option>
                                    {mgFamilies.map(f => <option key={f} value={f}>{f}</option>)}
                                  </select>
                                  {/* Only once a family is chosen, and only if it
                                      actually has named variations. */}
                                  {mgFamily && mgVariations.length > 0 && (
                                    <select
                                      style={{ ...s.loadInput, flex: 1, fontFamily: 'inherit', minWidth: 150 }}
                                      value={mgVariation}
                                      onChange={e => { setMgVariation(e.target.value); setMgList([]); setMgErr(''); }}
                                    >
                                      <option value="">{tr("All variations (")}{mgVariations.length})</option>
                                      {mgVariations.map(v => <option key={v} value={v}>{v}</option>)}
                                    </select>
                                  )}
                                </>
                              ) : (
                                <input
                                  style={{ ...s.loadInput, flex: 1, fontFamily: 'inherit', minWidth: 140 }}
                                  placeholder={tr("e.g. Fischer  ·  or  Fischer vs Spassky")}
                                  value={mgQuery}
                                  onChange={e => setMgQuery(e.target.value)}
                                  onKeyDown={e => { if (e.key === 'Enter') searchMasterGames(); }}
                                />
                              )}
                              <button
                                style={s.loadBtn}
                                onClick={searchMasterGames}
                                disabled={mgLoading || (mgField === 'opening' ? !mgFamily : !mgQuery.trim())}
                              >
                                {mgLoading ? tr('Searching…') : tr('Search')}
                              </button>
                            </div>
                            {mgErr && <div style={{ color: '#fca5a5', fontSize: 12 }}>{mgErr}</div>}
                            {mgList.length > 0 && (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 300, overflowY: 'auto' }}>
                                {mgList.map(g => (
                                  <div key={g._id} style={{ ...s.gameRow, alignItems: 'flex-start' }}>
                                    <span style={{ flex: 1, minWidth: 0, fontSize: 12.5, lineHeight: 1.45 }}>
                                      <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#e2e8f0' }}>
                                        {g.white}{g.whiteElo ? ` (${g.whiteElo})` : ''}
                                        <span style={{ color: '#64748b' }}> {tr("vs")} </span>
                                        {g.black}{g.blackElo ? ` (${g.blackElo})` : ''}
                                      </span>
                                      <span style={{ display: 'block', color: '#94a3b8', fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {g.result || '*'}
                                        {g.opening ? ` · ${g.opening}` : ''}
                                        {g.year ? ` · ${g.year}` : ''}
                                      </span>
                                    </span>
                                    <button style={s.tiny} onClick={() => loadMasterGame(g._id)}>{tr("Load")}</button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </>
                        ) : (
                        <>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <input
                            style={{ ...s.loadInput, flex: 1, fontFamily: 'inherit', minWidth: 120 }}
                            placeholder={gamePlatform === 'lichess' ? 'Lichess username' : 'Chess.com username'}
                            value={gameUser}
                            onChange={e => setGameUser(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') fetchStudentGames(); }}
                          />
                          <select style={{ ...s.loadInput, width: 'auto', fontFamily: 'inherit' }}
                            value={gameMax} onChange={e => setGameMax(Number(e.target.value))}>
                            <option value={5}>{"Last 5"}</option>
                            <option value={10}>{"Last 10"}</option>
                          </select>
                          <button style={s.loadBtn} onClick={fetchStudentGames} disabled={gamesLoading || !gameUser.trim()}>
                            {gamesLoading ? tr('Fetching…') : tr('Fetch')}
                          </button>
                        </div>
                        {gamesErr && <div style={{ color: '#fca5a5', fontSize: 12 }}>{gamesErr}</div>}
                        {fetchedGames.length > 0 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 300, overflowY: 'auto' }}>
                            {fetchedGames.map((g, i) => {
                              const rc = g.result === 'win' ? '#34d399' : g.result === 'loss' ? '#f87171' : '#fbbf24';
                              const rl = g.result === 'win' ? 'Won' : g.result === 'loss' ? 'Lost' : 'Draw';
                              // Show the pairing as it sat on the board — White first —
                              // so "who vs who" reads naturally, with both ratings.
                              const isWhite = g.playerSide === 'white';
                              const me = { name: g.playerName || gameUser || tr('Student'), rating: g.playerRating };
                              const opp = { name: g.opponentName || tr('Opponent'), rating: g.opponentRating };
                              const white = isWhite ? me : opp;
                              const black = isWhite ? opp : me;
                              const withRating = (p) => `${p.name}${p.rating ? ` (${p.rating})` : ''}`;
                              return (
                                <div key={i} style={{ ...s.gameRow, alignItems: 'flex-start' }}>
                                  <span style={{ ...s.gameResult, color: rc, borderColor: rc, marginTop: 1 }}>{rl}</span>
                                  <span style={{ flex: 1, minWidth: 0, fontSize: 12.5, lineHeight: 1.45 }}>
                                    <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#e2e8f0' }}>
                                      ⚪ {withRating(white)}
                                      <span style={{ color: '#64748b' }}> {tr("vs")} </span>
                                      ⚫ {withRating(black)}
                                    </span>
                                    <span style={{ display: 'block', color: '#94a3b8', fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                      {g.opening}
                                      {g.timeClass && g.timeClass !== 'unknown' ? ` · ${g.timeClass}` : ''}
                                    </span>
                                  </span>
                                  <button style={s.tiny} onClick={() => loadFetchedGame(g)}>{tr("Load")}</button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                        </>
                        )}
                      </div>
                    )}

                    {contentTab !== 'puzzles' && contentTab !== 'games'
                      && !(contentTab === 'studies' && studySource === 'endgames') && (<>
                      <textarea
                        style={s.loadInput}
                        rows={2}
                        placeholder={tr("…or paste a FEN (a position) or PGN (a game)")}
                        value={loadText}
                        onChange={e => setLoadText(e.target.value)}
                      />
                      {loadErr && <div style={{ color: '#fca5a5', fontSize: 12 }}>{loadErr}</div>}
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button style={s.loadBtn} onClick={loadPosition}>{tr("Load onto board")}</button>
                        <button style={s.ghostSm} onClick={resetBoard}>{tr("Reset board")}</button>
                        <button style={s.ghostSm} onClick={openEditor}>{tr("🎨 Edit position")}</button>
                        {/* Author-while-you-teach: save the current position into one of
                            the coach's OWN studies for reuse next class. */}
                        <button style={s.ghostSm} onClick={() => (saveOpen ? setSaveOpen(false) : openSavePanel())}>
                          {tr("💾 Save to my study")}
                        </button>
                        {/* Capture-as-you-teach: grab the board into the homework set.
                            One click, no dialog, so it doesn't interrupt the lesson.
                            HIDDEN in a TRIAL class (trialMeetingId set): the guest is
                            not a student on the coach's roster, so homework could
                            never reach them. */}
                        {!trialMeetingId && (<>
                        <button style={s.ghostSm} onClick={addPositionToHomework}
                          title={tr("Add the position on the board to this class's homework")}>
                          {tr("📌 Add to homework")}
                        </button>
                        <button
                          style={{ ...s.ghostSm, ...(hwPositions.length ? { borderColor: 'rgba(6,182,212,0.5)', color: '#67e8f9' } : {}) }}
                          onClick={() => setHwOpen(v => !v)}
                          title={tr("Review and send the homework you've collected")}>
                          📚 Homework{hwPositions.length ? ` (${hwPositions.length})` : ''}
                        </button>
                        </>)}
                      </div>

                      {hwOpen && !trialMeetingId && (
                        <div style={s.savePanel}>
                          <div style={{ fontSize: 12.5, fontWeight: 800, color: '#67e8f9' }}>
                            {tr("Homework — play vs Stockfish")}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#9ca3af' }}>
                            Students play each position out against the engine. Add positions
                            {tr("with")} <b>{tr("📌 Add to homework")}</b> {tr("while you teach.")}
                          </div>

                          {hwPositions.length === 0 ? (
                            <div style={{ fontSize: 12, color: '#9ca3af', padding: '6px 0' }}>
                              {tr("No positions yet.")}
                            </div>
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
                              {hwPositions.map((p, i) => (
                                <div key={p.fen + i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                  <span style={{ fontSize: 11, color: '#9ca3af', width: 18 }}>{i + 1}.</span>
                                  <input
                                    style={{ ...s.loadInput, flex: 1, minWidth: 0 }}
                                    placeholder={tr("Label (optional) — e.g. Win the rook")}
                                    value={p.tag}
                                    onChange={e => updateHwPosition(i, { tag: e.target.value })}
                                  />
                                  <select
                                    style={{ ...s.loadInput, width: 'auto', fontFamily: 'inherit' }}
                                    value={p.moves}
                                    onChange={e => updateHwPosition(i, { moves: Number(e.target.value) })}
                                    title={tr("How many good moves the student must find — or play the position out to the end (endgames)")}
                                  >
                                    {/* 0 = play to the end: for endgames, where a fixed
                                        move count is meaningless ("play out this rook
                                        endgame" isn't 3 moves, it's a conversion). */}
                                    <option value={0}>{tr("♚ Play to the end")}</option>
                                    {[1, 2, 3, 4, 5, 6, 8, 10, 12].map(n => (
                                      <option key={n} value={n}>{n} {tr("move")}{n === 1 ? '' : 's'}</option>
                                    ))}
                                  </select>
                                  <button style={s.ghostSm} onClick={() => removeHwPosition(i)} title={tr("Remove")}>✕</button>
                                </div>
                              ))}
                            </div>
                          )}

                          <input style={s.loadInput} placeholder={tr("Homework title (optional)")}
                            value={hwTitle} onChange={e => setHwTitle(e.target.value)} />

                          <div style={{ fontSize: 11.5, color: '#9ca3af' }}>
                            {inClassStudents.length
                              ? tr("Will be sent to {length} student{v1} in this class: {v2}", { length: inClassStudents.length, v1: inClassStudents.length === 1 ? '' : 's', v2: inClassStudents.map(s2 => s2.name).join(', ') })
                              : 'No students are in the class right now.'}
                          </div>

                          {hwMsg && (
                            <div style={{ fontSize: 12, color: hwMsg.startsWith('✓') ? '#6ee7b7' : '#fca5a5' }}>{hwMsg}</div>
                          )}
                          <div style={{ display: 'flex', gap: 8 }}>
                            <button style={s.loadBtn} onClick={sendHomework}
                              disabled={hwBusy || !hwPositions.length || !inClassStudents.length}>
                              {hwBusy ? tr('Sending…') : `📤 Send homework${hwPositions.length ? ` (${hwPositions.length})` : ''}`}
                            </button>
                            <button style={s.ghostSm} onClick={() => setHwOpen(false)}>{tr("Close")}</button>
                          </div>
                        </div>
                      )}

                      {saveOpen && (
                        <div style={s.savePanel}>
                          <div style={{ fontSize: 12.5, fontWeight: 800, color: '#67e8f9' }}>
                            {tr("Save this position to your study")}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#9ca3af' }}>
                            {tr("Saved into")} <b>{tr("your own studies")}</b> {tr("only — reuse it in your next class from the “My studies” tab.")}
                          </div>

                          <label style={s.saveLbl}>{tr("Study")}
                            <select style={{ ...s.loadInput, fontFamily: 'inherit' }} value={saveStudyId}
                              onChange={e => { setSaveStudyId(e.target.value); setSaveChapterId(''); }}>
                              <option value="">{tr("➕ New study…")}</option>
                              {myStudies.map(st => <option key={st.id} value={st.id}>{st.name}</option>)}
                            </select>
                          </label>
                          {!saveStudyId && (
                            <input style={s.loadInput} placeholder={tr("New study name")} value={saveNewStudy}
                              onChange={e => setSaveNewStudy(e.target.value)} />
                          )}

                          <label style={s.saveLbl}>{tr("Chapter")}
                            {saveStudyId ? (
                              <select style={{ ...s.loadInput, fontFamily: 'inherit' }} value={saveChapterId}
                                onChange={e => setSaveChapterId(e.target.value)}>
                                <option value="">{tr("➕ New chapter…")}</option>
                                {(myStudies.find(st => st.id === saveStudyId)?.chapters || [])
                                  .map(ch => <option key={ch.id} value={ch.id}>{ch.name}{ch.count != null ? ` (${ch.count})` : ''}</option>)}
                              </select>
                            ) : null}
                          </label>
                          {!saveChapterId && (
                            <input style={s.loadInput} placeholder={tr("New chapter name (default: Class positions)")}
                              value={saveNewChapter} onChange={e => setSaveNewChapter(e.target.value)} />
                          )}

                          <input style={s.loadInput} placeholder={tr("Position label (optional)")}
                            value={saveTitle} onChange={e => setSaveTitle(e.target.value)} />

                          {saveMsg && (
                            <div style={{ fontSize: 12, color: saveMsg.startsWith('✓') ? '#6ee7b7' : '#fca5a5' }}>{saveMsg}</div>
                          )}
                          <div style={{ display: 'flex', gap: 8 }}>
                            <button style={s.loadBtn} onClick={saveCurrentPosition} disabled={saveBusy}>
                              {saveBusy ? tr('Saving…') : tr('💾 Save position')}
                            </button>
                            <button style={s.ghostSm} onClick={() => setSaveOpen(false)}>{tr("Close")}</button>
                          </div>
                        </div>
                      )}

                    </>)}
                  </div>
                )}

              {/* SAN notation (right of the board) — shared study tree with variations.
                  The host-only Stockfish card sits ABOVE the Moves card and keeps its
                  own fixed width even when Moves is collapsed. A puzzle's Next/Exit bar
                  sits right below the Moves card so the host needn't scroll. */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {/* Host-only Stockfish (browser WASM) — top 3 lines, on/off.
                    Private to the host; not shared with students, not saved. */}
                {isHost && (
                  // Same width as the Moves card below — they were mismatched by 40px,
                  // so the two stacked cards had visibly different edges.
                  <div style={{ width: isPhone ? phoneMovesW : movesCardW }}>
                    <EnginePanel fen={curFen} numLines={3} enabled={engineOn} onToggle={() => setEngineOn(v => !v)} />
                    {/* Opening explorer: host-only, off by default. Hidden when the
                        tree doesn't start from the initial position, since the SAN
                        prefix would then describe moves no database can match. */}
                    {explorerApplies && (
                      <ClassOpeningExplorer
                        sanPrefix={sanPrefix}
                        enabled={explorerOn}
                        onToggle={() => setExplorerOn(v => !v)}
                        canPlay={iControl}
                        onPlayMove={playExplorerMove}
                      />
                    )}
                  </div>
                )}
                <MoveTreeNotation tree={tree} path={treePath} onJump={goToPath} canNavigate={iControl}
                  height={!isHost && puzzleStatus ? boardBoxSize - 52 : boardBoxSize}
                  width={isPhone ? phoneMovesW : movesCardW}
                  collapsed={movesCollapsed} onToggle={() => setMovesCollapsed(c => !c)} />
                {!isHost && (puzzleStatus === 'wrong' || puzzleStatus === 'correct' || puzzleStatus === 'solved') && (
                  <div style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
                    padding: '10px 16px', borderRadius: 10,
                    background: puzzleStatus === 'wrong' ? 'rgba(239,68,68,0.18)' : 'rgba(34,197,94,0.18)',
                    border: `1.5px solid ${puzzleStatus === 'wrong' ? 'rgba(239,68,68,0.5)' : 'rgba(34,197,94,0.5)'}`,
                    width: isPhone ? phoneMovesW : movesCardW,
                  }}>
                    <span style={{
                      width: 28, height: 28, borderRadius: '50%', display: 'grid', placeItems: 'center',
                      background: puzzleStatus === 'wrong' ? '#ef4444' : '#22c55e',
                      color: '#fff', fontSize: 16, fontWeight: 900, flex: 'none',
                    }}>
                      {puzzleStatus === 'wrong' ? '✗' : '✓'}
                    </span>
                    <span style={{
                      fontSize: 15, fontWeight: 800,
                      color: puzzleStatus === 'wrong' ? '#fca5a5' : '#86efac',
                    }}>
                      {puzzleStatus === 'wrong' ? 'Wrong' : puzzleStatus === 'solved' ? 'Correct!' : 'Correct — keep going'}
                    </span>
                  </div>
                )}
                {/* Shown on EVERY tab while a puzzle is active — it was Puzzles-tab
                    only, so after switching tabs the coach couldn't see why moves
                    were rejected, nor reach Exit. */}
                {/* Coach-only: the loaded puzzle's rating, on its own line above
                    the Next/Exit bar (inside the bar it squeezed the status text
                    at the narrow card widths). Students never receive it. */}
                {isHost && puzzle && puzzle.rating != null && (
                  <div title={tr("Puzzle rating")} style={{
                    alignSelf: 'flex-start', fontSize: 13, fontWeight: 800, color: '#fcd34d',
                    background: 'rgba(252,211,77,0.12)', border: '1px solid rgba(252,211,77,0.35)',
                    borderRadius: 999, padding: '3px 11px',
                  }}>★ {puzzle.rating}</div>
                )}
                {isHost && puzzle && (
                  <div style={s.puzBar}>
                    <span style={{ fontSize: 12.5, fontWeight: 700,
                      color: puzzleStatus === 'wrong' ? '#fca5a5' : puzzleStatus === 'solved' ? '#6ee7b7' : puzzleStatus === 'correct' ? '#67e8f9' : '#9ca3af' }}>
                      {puzzleStatus === 'wrong' ? '✗ Try again' : puzzleDone ? '✓ Solved! Board is free — explore any move' : puzzleStatus === 'correct' ? '✓ Keep going' : '🧩 Best move?'}
                    </span>
                    {puzzleSet && puzzleSet.items.length > 1 && (
                      <span style={{ fontSize: 12, fontWeight: 700, color: '#9ca3af', marginLeft: 'auto' }}>
                        {puzzleSet.idx + 1}/{puzzleSet.items.length}
                      </span>
                    )}
                    <button style={{ ...s.loadBtn, flex: '0 0 auto', marginLeft: puzzleSet && puzzleSet.items.length > 1 ? 0 : 'auto' }} onClick={nextPuzzle}>{tr("Next ▶")}</button>
                    <button style={s.ghostSm} onClick={exitPuzzle}>{tr("Exit")}</button>
                  </div>
                )}
              </div>
            </div>
          ) : videoOnStage ? (
            <div ref={attachStageObserver} style={{ ...s.videoGrid, ...(isFs ? s.videoGridFs : {}) }}>
              {tiles.map(p => renderTile(p, { width: Math.floor(stageTileW) }))}
            </div>
          ) : (
            // Host moved the videos out (float / pop / hidden) and there's no board up —
            // the stage invites teaching instead of sitting empty.
            <div style={s.stagePlaceholder}>
              <div style={{ fontSize: 42 }}>♟</div>
              <div style={{ fontWeight: 700, marginTop: 8 }}>{tr("Ready to teach")}</div>
              <div style={{ fontSize: 13, color: '#9ca3af', marginTop: 4, maxWidth: 320, textAlign: 'center' }}>
                {tr("Tap")} <b style={{ color: '#67e8f9' }}>{tr("♟ Teach on board")}</b> {tr("above, or load a study / puzzle from below.")}
                {tr("Your students’ videos are")} {videosHidden ? 'hidden' : videosPopped ? tr('in their own window') : 'floating'} {tr("— bring them back any time with the video buttons.")}
              </div>
            </div>
          )}
        </div>

        {/* ── RIGHT RAIL: participants panel + video thumbnails + waiting room ──
            When Moves is collapsed, the rail widens so the coach sees kids bigger.
            Rendered ONLY when it has content (docked thumbnails or an open Participants
            panel). When videos are detached AND the panel is closed the rail is omitted
            entirely, so the board + moves flex to the FULL page width. */}
        {railHasContent && (
        <div style={{ ...s.side, flexShrink: 0, ...(isPhone
          ? { flexBasis: '100%', width: '100%', minWidth: 0 }   // phone → full width under the board + moves
          : movesCollapsed
            ? { flexBasis: 380, width: 380 }   // collapsed → wider rail, videos get bigger (2 per row)
            : { flexBasis: 300, width: 300 }) }}>
          {/* Zoom-style single panel: WAITING ROOM (top) + IN THE CLASS (below),
              in ONE card. Shown ONLY when the coach opens Participants — it does NOT
              sit permanently beside the shared board. New arrivals are still flagged by
              the amber badge on the Participants toolbar button, so nothing is missed. */}
          {showParticipants && (
            <div style={{ ...s.waitCard, ...(isHost && waitingNow.length > 0 ? s.waitCardHot : {}) }}>

              {/* ── Waiting-room section (host only) — sits at the TOP like Zoom ── */}
              {isHost && (
                <div style={{ marginBottom: 12 }}>
                  <div
                    onClick={() => setWaitingCollapsed(c => !c)}
                    style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', marginBottom: waitingCollapsed ? 0 : 8 }}
                  >
                    <span style={{ fontSize: 12, color: '#9ca3af' }}>{waitingCollapsed ? '▸' : '▾'}</span>
                    {tr("⏳ Waiting room")}
                    {waitingNow.length > 0 && <span style={s.waitBadge}>{waitingNow.length}</span>}
                  </div>

                  {!waitingCollapsed && (<>
                    {waitingNow.length === 0
                      ? <div style={{ color: '#6b7280', fontSize: 13 }}>{tr("No one waiting.")}</div>
                      : waitingNow.map(w => (
                        <div key={w.studentId} style={s.waitRow}>
                          <span style={{ flex: 1, fontSize: 14 }}>{w.name || w.username || 'Student'}<StarMark stars={w.stars} /></span>
                          <button style={s.present} onClick={() => admit(w.studentId, 'Present')}>{tr("Present")}</button>
                          <button style={s.catchup} onClick={() => admit(w.studentId, 'Catch-up')}>{tr("Catch up")}</button>
                          <button style={s.remove} onClick={() => removeStu(w.studentId)}>{tr("Remove")}</button>
                        </div>
                      ))
                    }
                  </>)}

                  {/* Collapsed but someone is waiting → show up to 2 names so the coach
                      notices and can admit without expanding. */}
                  {waitingCollapsed && waitingNow.length > 0 && (
                    <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {waitingNow.slice(0, 2).map(w => (
                        <div key={w.studentId} style={s.waitRow}>
                          <span style={{ flex: 1, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w.name || w.username || 'Student'}<StarMark stars={w.stars} /></span>
                          <button style={s.present} onClick={() => admit(w.studentId, 'Present')}>{tr("Present")}</button>
                          <button style={s.catchup} onClick={() => admit(w.studentId, 'Catch-up')}>{tr("Catch up")}</button>
                        </div>
                      ))}
                      {waitingNow.length > 2 && (
                        <div style={{ fontSize: 12, color: '#9ca3af', cursor: 'pointer' }} onClick={() => setWaitingCollapsed(false)}>
                          +{waitingNow.length - 2} {tr("more — expand")}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Divider between the two sections (host sees both; student sees only this). */}
              {isHost && <div style={s.panelDivider} />}

              {/* ── In-the-class section (the admitted participants) ── */}
              {(
                <div>
                  <div style={{ fontWeight: 700, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
                    {tr("👥 In the class")} <span style={s.waitBadge}>{allTiles.length}</span>
                  </div>

                  {/* Column headings for the icon buttons below. Without these the
                      three emoji are a guessing game; with them the row reads like
                      a small table. Host-only, since students have no controls. */}
                  {isHost && allTiles.some(p => !p.isLocal) && (
                    <div style={s.partHead}>
                      <span style={{ flex: 1, minWidth: 0 }} />
                      <span style={s.partHeadIcons}>Mic&nbsp;·&nbsp;Cam</span>
                      <span style={s.ctrlCell}>
                        <span style={s.ctrlHead}>{tr("Mute")}</span>
                        <span style={s.ctrlHead}>{tr("Board")}</span>
                        <span style={s.ctrlHead}>{tr("Screen")}</span>
                      </span>
                    </div>
                  )}
                  {/* The ROSTER always lists everyone, including me — hiding my own
                      video tile shouldn't remove me from the participant list. */}
                  {allTiles.map(p => {
                    const controlling = String(controllerId) === String(p.identity);
                    const sharing = String(screenSharerId) === String(p.identity);
                    return (
                      <div key={p.identity} style={s.partRow}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 }}>
                          {p.avatar
                            ? <img src={p.avatar} alt="" style={{ width: 24, height: 24, borderRadius: 'var(--radius-circle)', objectFit: 'cover' }} />
                            : <span style={{ width: 24, height: 24, borderRadius: 'var(--radius-circle)', background: 'linear-gradient(135deg,#06b6d4,#10b981)', color: '#04211d', display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 800 }}>{(p.name || '?').charAt(0).toUpperCase()}</span>}
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 13 }}>
                            {raisedHandIds.map(String).includes(String(p.identity)) && (
                              // Host can click to lower it; for everyone else it's
                              // just an indicator.
                              isHost && !p.isLocal
                                ? <button
                                    title={tr("Click to lower this hand")}
                                    onClick={(e) => { e.stopPropagation(); lowerStudentHand(p.identity); }}
                                    style={{ marginRight: 3, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: 14, lineHeight: 1 }}
                                  >✋</button>
                                : <span title={tr("Hand raised")} style={{ marginRight: 3 }}>✋</span>
                            )}
                            {p.name}{p.isLocal ? ' (you)' : ''}{controlling ? tr(' • presenting') : ''}
                          </span>
                        </span>
                        {/* mic / cam status icons */}
                        <span title={p.audioTrack ? 'Mic on' : 'Muted'} style={{ display: 'inline-flex', color: p.audioTrack ? '#9ca3af' : '#f87171' }}>
                          <MicIcon off={!p.audioTrack} size={16} />
                        </span>
                        <span title={p.videoTrack ? 'Camera on' : 'Camera off'} style={{ display: 'inline-flex', color: p.videoTrack ? '#9ca3af' : '#f87171' }}>
                          <CamIcon off={!p.videoTrack} size={16} />
                        </span>
                        {/* Host controls: mic / board / screen.
                            ICON-ONLY and fixed-width, in the same order as the
                            column headings above. The old text buttons ("🔇 Mute",
                            "🎯 Give board", "🖥️ Give share") wrapped onto two lines
                            and squeezed the name column down to the avatar circle,
                            so a coach couldn't read who was who — the one thing
                            this list exists for. Colour carries the state: amber =
                            currently granted, grey = available to grant. */}
                        {isHost && !p.isLocal && (
                          <span style={s.ctrlCell}>
                            {coachMutedIds.map(String).includes(String(p.identity))
                              ? <button style={{ ...s.ctrlBtn, ...s.ctrlBtnOn }} onClick={() => requestUnmute(p.identity)} title={tr("Ask {name} to unmute", { name: p.name })}>🎙️</button>
                              : <button style={s.ctrlBtn} onClick={() => muteStudent(p.identity)} title={tr("Mute {name} (they can't unmute until you ask)", { name: p.name })}>🔇</button>}
                            {controlling
                              ? <button style={{ ...s.ctrlBtn, ...s.ctrlBtnOn }} onClick={revoke} title={tr("Take board control back from {name}", { name: p.name })}>🎯</button>
                              : <button style={s.ctrlBtn} onClick={() => grant(p.identity)} title={tr("Let {name} move the board", { name: p.name })}>🎯</button>}
                            {sharing
                              ? <button style={{ ...s.ctrlBtn, ...s.ctrlBtnOn }} onClick={revokeShare} title={tr("Stop {name} sharing", { name: p.name })}>🖥️</button>
                              : <button style={s.ctrlBtn} onClick={() => grantShare(p.identity)} title={tr("Let {name} share their screen", { name: p.name })}>🖥️</button>}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Docked video thumbnails — only when the host keeps videos docked AND the
              stage is showing the board/screen (so faces sit beside the teaching view).
              Floated / popped / hidden videos render elsewhere, not here. */}
          {railHasThumbs && (isPhone ? (
            // Phone: the videos fill the remaining space under the board and
            // moves card — a grid that stretches tiles to the full width and adds
            // columns as students join (1 → 1 col, 2–4 → 2, 5+ → 3).
            <div style={{ ...s.thumbPhoneGrid, gridTemplateColumns: `repeat(${tiles.length <= 1 ? 1 : tiles.length <= 4 ? 2 : 3}, 1fr)` }}>
              {tiles.map(p => renderTile(p, { small: true, width: '100%' }))}
            </div>
          ) : (
            // Wider rail (Moves collapsed) OR >5 people → 2 per line; else 1 (bigger).
            <div style={{ ...s.thumbCol, gridTemplateColumns: (movesCollapsed || tiles.length > 5) ? '1fr 1fr' : '1fr' }}>
              {tiles.map(p => renderTile(p, { small: true }))}
            </div>
          ))}
        </div>
        )}
      </div>

      {/* Floating class chat (transient — not saved, gone when the class ends). */}
      {session && <LiveClassChat sessionId={session.id} isHost={isHost} />}

      {/* Dark "Share your screen" pre-prompt (Zoom-style framing). The browser's
          own picker (which window/screen/tab) opens after — that native chooser
          can't be restyled by a web page for security reasons. */}
      {sharePrompt && (
        <div style={s.shareOverlay} onMouseDown={(e) => { if (e.target === e.currentTarget) setSharePrompt(false); }}>
          <div style={s.shareModal}>
            <div style={{ fontSize: 40, marginBottom: 6 }}>🖥️</div>
            <h2 style={{ margin: '0 0 6px', fontSize: 20, fontWeight: 800 }}>{tr("Share your screen")}</h2>
            {/* iPad / iPhone / most phones: browsers there have no screen sharing
                at all (getDisplayMedia), so explain instead of a picker that never opens. */}
            {!lk.canScreenShare ? (<>
            <p style={{ margin: '0 0 18px', color: '#9fb4c4', fontSize: 14, lineHeight: 1.5 }}>
              {tr("This device can’t share its screen. iPad, iPhone and phone browsers don’t allow websites to share the screen.")}
              <br /><br />
              {tr("To share, join the class from a laptop or desktop computer (Chrome, Edge or Firefox).")}
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button style={s.shareGo} onClick={() => setSharePrompt(false)}>{tr("OK")}</button>
            </div>
            </>) : (<>
            <p style={{ margin: '0 0 18px', color: '#9fb4c4', fontSize: 14, lineHeight: 1.5 }}>
              {tr("You’ll be asked to pick a")} <b>{tr("window")}</b>, a <b>{tr("tab")}</b>{tr(", or your")} <b>{tr("whole screen")}</b>.
              Everyone in the class will see it.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button style={s.shareCancel} onClick={() => setSharePrompt(false)}>{tr("Cancel")}</button>
              <button style={s.shareGo} onClick={() => { setSharePrompt(false); lk.toggleScreen(); }}>{tr("Choose what to share")}</button>
            </div>
            </>)}
          </div>
        </div>
      )}

      {/* Board editor — pop-up modal (host-only). Drag pieces to set up any
          position, then load it onto the shared class board. */}
      {editorOpen && (
        <div style={s.editorOverlay} onMouseDown={(e) => { if (e.target === e.currentTarget) setEditorOpen(false); }}>
          <div style={s.editorModal}>
            <div style={s.editorHead}>
              <span>{tr("🎨 Set up a position — drag pieces, then load it onto the class board.")}</span>
              <button style={s.editorX} onClick={() => setEditorOpen(false)} title={tr("Close")}>✕</button>
            </div>
            <div style={s.editorBody}>
              <div style={{ flexShrink: 0 }}>
                <EditableBoard
                  chess={editorChess}
                  selectedPiece={editorPiece}
                  onFenChange={editorFenChange}
                  orientation={editorFlip ? 'black' : 'white'}
                  boardWidth={320}
                />
              </div>
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <PieceSelector selectedPiece={editorPiece} onSelectPiece={setEditorPiece} />
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button style={s.ghostSm} onClick={editorStart}>{tr("Start position")}</button>
                  <button style={s.ghostSm} onClick={editorClear}>{tr("Clear board")}</button>
                  <button style={s.ghostSm} onClick={() => setEditorFlip(v => !v)} title={tr("Flip the editor board")}>
                    {tr("⇅ Flip board")}
                  </button>
                </div>

                {/* Side to move / castling / en passant. These are FEN fields the
                    drag-and-drop board can't express, so without them a coach
                    could only ever set up "white to move, all castling intact".
                    Reused from PositionEditor so behaviour matches the study
                    editor exactly. */}
                <SideToMoveControl chess={editorChess} onFenChange={editorFenChange} />
                <CastlingControl chess={editorChess} onFenChange={editorFenChange} />
                <EnPassantControl chess={editorChess} onFenChange={editorFenChange} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
              <button style={s.loadBtn} onClick={editorLoad}>{tr("Load onto board")}</button>
              <button style={s.ghostSm} onClick={() => setEditorOpen(false)}>{tr("Cancel")}</button>
            </div>
          </div>
        </div>
      )}

      {/* ── FLOATING video box (host chose 🗗 Float) — drag by the header, resize
          from the corner. Sits OVER the board so faces stay up during screen share. */}
      {isHost && videosFloat && (
        <div
          style={{
            ...s.vFloat,
            width: floatSize.w, height: floatSize.h,
            top: floatPos.y,
            ...(floatPos.x == null ? { right: 24 } : { left: floatPos.x }),
          }}
        >
          <div
            style={s.vFloatHead}
            onPointerDown={(e) => {
              if (e.target.closest('button')) return;
              const startX = e.clientX, startY = e.clientY;
              const box = e.currentTarget.parentElement.getBoundingClientRect();
              const ox = box.left, oy = box.top;
              e.currentTarget.setPointerCapture(e.pointerId);
              const move = (ev) => setFloatPos({
                x: Math.max(4, Math.min(window.innerWidth - floatSize.w - 4, ox + (ev.clientX - startX))),
                y: Math.max(56, Math.min(window.innerHeight - 60, oy + (ev.clientY - startY))),
              });
              const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
              window.addEventListener('pointermove', move);
              window.addEventListener('pointerup', up);
            }}
          >
            {/* The header never wraps: as the box narrows the words drop out first
                (just "📹 3" is left), then the layout toggle, so it stays one slim row. */}
            <span style={s.vFloatTitle}>
              {floatSize.w >= 300 ? tr("📹 Class video") : '📹'} <span style={{ color: '#6b7280', fontWeight: 600 }}>{floatSize.w >= 300 ? '· ' : ''}{allTiles.length}</span>
            </span>
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 4, flexShrink: 0 }}>
              {floatSize.w >= 230 && colsPicker(true)}
              <button style={s.vfBtn} title={tr("Pin videos back into the panel")} onClick={() => setVideoMode('dock')}>📌</button>
              <button style={s.vfBtn} title={tr("Pop out to its own window")} onClick={() => setVideoMode('pop')}>⧉</button>
              <button style={s.vfBtn} title={tr("Hide videos")} onClick={() => setVideoMode('hidden')}>✕</button>
            </span>
          </div>
          <div style={videoCols === 1 ? s.vFloatStrip : videoCols >= 2 ? s.vFloatCols : s.vFloatBody}>
            {(() => {
              // Fixed columns: the tiles share the box's width, so a bigger box means
              // bigger pictures, and extra students flow onto new rows (it scrolls).
              if (videoCols >= 1) return tiles.map(p => renderTile(p, { small: true, width: videoCols === 1 ? '100%' : floatTileWidth(videoCols, floatSize.w) }));
              // Auto: same area-maximizing + centered-last-row layout as the main stage, sized
              // to the float box so its tiles also flow continuously (no trailing gap).
              const innerW = floatSize.w - 16, innerH = floatSize.h - 46; // minus padding + header
              const bg = bestGrid(tiles.length, innerW, innerH, 4 / 3, 6);
              return tiles.map(p => renderTile(p, { small: true, width: Math.max(70, Math.floor(bg.tileW)) }));
            })()}
          </div>
          <div
            style={s.vFloatResize}
            title={tr("Drag to resize")}
            onPointerDown={(e) => startFloatResize(e, true, true)}
          >⤡</div>
          {/* Edge handles: drag the right or bottom edge to resize one way. */}
          <div style={s.vFloatEdgeR} onPointerDown={(e) => startFloatResize(e, true, false)} />
          <div style={s.vFloatEdgeB} onPointerDown={(e) => startFloatResize(e, false, true)} />
        </div>
      )}

      {/* "Show video" pill — appears when the host hid the videos, one tap restores. */}
      {isHost && videosHidden && (
        <button style={s.showVideoPill} title={tr("Bring the class videos back")} onClick={() => setVideoMode('dock')}>
          {tr("📹 Show video (")}{tiles.length})
        </button>
      )}

      {isHost && debugOn && (
        <VideoDebugPanel
          getRoom={getLkRoom}
          coachName={user?.displayName || user?.username || ''}
          reports={debugReports}
          onClose={() => setDebugOn(false)}
        />
      )}

      {/* ── Video effects panel (free, Zoom-style: light / touch-up / blur) ── */}
      {camInfoOpen && (() => {
        const ci = lk.camInfo;
        const st = ci?.settings || {};
        const supported = (arr) => Array.isArray(arr) && arr.includes('continuous');
        const Row = ({ label, ok, detail }) => (
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.06)', fontSize: 13 }}>
            <span style={{ color: '#9ca3af' }}>{label}</span>
            <span style={{ color: ok ? '#34d399' : '#f87171', fontWeight: 600 }}>{detail}</span>
          </div>
        );
        return (
          <div style={s.fxOverlay} onMouseDown={(e) => { if (e.target === e.currentTarget) setCamInfoOpen(false); }}>
            <div style={s.fxPanel}>
              <div style={s.fxHead}>
                <span>{tr("ℹ️ Video info (diagnostics)")}</span>
                <button style={s.editorX} onClick={() => setCamInfoOpen(false)} title={tr("Close")}>✕</button>
              </div>
              <p style={s.fxNote}>
                What your camera reports it supports, and what it's publishing now. The
                “continuous” auto modes are what keep the picture clear and well-lit —
                if a row shows “not supported”, this camera lacks that hardware control.
              </p>
              {!ci ? (
                <div style={{ color: '#9ca3af', fontSize: 13, padding: '10px 0' }}>{tr("Turn the camera on to read its capabilities…")}</div>
              ) : (
                <div>
                  <Row label={tr("Resolution")} ok={(st.width || 0) >= 1280} detail={st.width ? tr("{width}×{height} @ {v2}fps", { width: st.width, height: st.height, v2: Math.round(st.frameRate || 0) }) : '—'} />
                  <Row label={tr("Auto exposure (continuous)")}      ok={supported(ci.supports?.exposureMode)}     detail={supported(ci.supports?.exposureMode) ? tr('supported ✓') : tr('not supported')} />
                  <Row label={tr("Auto white balance (continuous)")} ok={supported(ci.supports?.whiteBalanceMode)} detail={supported(ci.supports?.whiteBalanceMode) ? tr('supported ✓') : tr('not supported')} />
                  <Row label={tr("Auto focus (continuous)")}         ok={supported(ci.supports?.focusMode)}        detail={supported(ci.supports?.focusMode) ? tr('supported ✓') : tr('not supported')} />
                  <Row label={tr("Auto modes applied")} ok={(ci.autoApplied || []).length > 0} detail={(ci.autoApplied || []).length ? ci.autoApplied.join(', ') : 'none'} />
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {fxOpen && (
        <div style={s.fxOverlay} onMouseDown={(e) => { if (e.target === e.currentTarget) setFxOpen(false); }}>
          <div style={s.fxPanel}>
            <div style={s.fxHead}>
              <span>{tr("✨ Video effects")}</span>
              <button style={s.editorX} onClick={() => setFxOpen(false)} title={tr("Close")}>✕</button>
            </div>
            <p style={s.fxNote}>{tr("Adjust while watching the live preview — changes save and apply every class. Everyone sees your adjusted video.")}</p>

            {/* Live self-preview — see the effect as you drag the sliders (Zoom-style). */}
            <FxPreview effects={lk.effects} blurOn={lk.blurOn} deviceId={lk.activeCameraId} />

            {/* Master enhance on/off. OFF by default now — the raw camera is sharpest
                (Zoom-crisp). This is an opt-in for anyone who wants extra brightness/
                colour or skin touch-up; it re-processes the frame so it's slightly softer. */}
            <label style={s.fxRow}>
              <span style={s.fxLabel}>💡 Natural enhance (light &amp; colour) — optional</span>
              <input
                type="checkbox"
                checked={lk.effects.enabled}
                onChange={e => lk.updateEffects({ enabled: e.target.checked })}
              />
            </label>

            {lk.effects.enabled && (
              <div style={s.fxSliders}>
                <div style={s.fxSlider}>
                  <span>{tr("Brightness (low-light boost)")}</span>
                  <input type="range" min="0.6" max="1.8" step="0.02"
                    value={lk.effects.brightness}
                    onChange={e => lk.updateEffects({ brightness: parseFloat(e.target.value) })} />
                </div>
                <div style={s.fxSlider}>
                  <span>{tr("☀️ White light (bright clean look)")}</span>
                  <input type="range" min="0" max="0.4" step="0.02"
                    value={lk.effects.whiten ?? 0}
                    onChange={e => lk.updateEffects({ whiten: parseFloat(e.target.value) })} />
                </div>
                <div style={s.fxSlider}>
                  <span>{tr("Contrast")}</span>
                  <input type="range" min="0.8" max="1.3" step="0.02"
                    value={lk.effects.contrast}
                    onChange={e => lk.updateEffects({ contrast: parseFloat(e.target.value) })} />
                </div>
                <div style={s.fxSlider}>
                  <span>{tr("Colour richness")}</span>
                  <input type="range" min="0.8" max="1.4" step="0.02"
                    value={lk.effects.saturation ?? 1}
                    onChange={e => lk.updateEffects({ saturation: parseFloat(e.target.value) })} />
                </div>
                <div style={s.fxSlider}>
                  <span>{tr("Warmth")}</span>
                  <input type="range" min="-20" max="20" step="1"
                    value={lk.effects.warmth}
                    onChange={e => lk.updateEffects({ warmth: parseInt(e.target.value, 10) })} />
                </div>
                <div style={s.fxSlider}>
                  <span>{tr("✨ Touch up my appearance (smooth skin)")}</span>
                  <input type="range" min="0" max="1" step="0.05"
                    value={lk.effects.touchUp}
                    onChange={e => lk.updateEffects({ touchUp: parseFloat(e.target.value) })} />
                  <span style={{ fontSize: 11, color: '#6b7280' }}>{tr("Evens out skin — watch the preview above as you drag.")}</span>
                </div>
                <button
                  style={{ ...s.ghostSm, alignSelf: 'flex-start', marginTop: 2 }}
                  onClick={() => lk.updateEffects({ brightness: 1.16, contrast: 1.0, saturation: 0.94, whiten: 0.18, warmth: 0, touchUp: 0.25 })}
                >{tr("↺ Reset to recommended")}</button>
              </div>
            )}

            <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '14px 0' }} />

            {/* Background blur — mutually exclusive with light/appearance (one processor per track). */}
            <label style={s.fxRow}>
              <span style={s.fxLabel}>{tr("🌫️ Blur background")}</span>
              <input
                type="checkbox"
                checked={lk.blurOn}
                onChange={e => {
                  const on = e.target.checked;
                  lk.toggleBlur(on);
                  if (on && lk.effects.enabled) lk.updateEffects({ enabled: false }); // blur wins
                }}
              />
            </label>
            <p style={s.fxHint}>
              Blur uses your device’s AI — great on a laptop, but if your video gets choppy or your device
              heats up (older phones), turn it off. Light adjustment and blur can’t run at the same time.
            </p>

            <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', margin: '14px 0' }} />

            {/* Noise cleanup is AUTOMATIC (no switch): RNNoise + the closest-voice
                gate always run — see lib/noiseSuppression.js. */}
            <p style={{ ...s.fxHint, marginTop: 0, color: '#9ca3af' }}>
              {tr("🎙️ Background noise and far-away voices are removed from your mic automatically.")}
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
              <button style={s.loadBtn} onClick={() => setFxOpen(false)}>{tr("Done")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


const s = {
  // Root: match the rest of the coach app — #0b0f14 bg, #e2e8f0 text, 15px base font
  // (so any untagged text inherits the app scale instead of the browser's 16px default).
  wrap: { minHeight: '100vh', background: '#0b0f14', color: '#e2e8f0', fontFamily: "'Poppins',sans-serif", fontSize: 15 },
  center: { minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#0b0f14', color: '#e2e8f0', fontFamily: "'Poppins',sans-serif", fontSize: 15 },
  barTab: { position: 'fixed', top: 0, right: 12, zIndex: 60, width: 44, height: 22, borderRadius: '0 0 10px 10px', border: '1px solid rgba(255,255,255,0.18)', borderTop: 'none', background: 'rgba(17,24,39,0.92)', color: '#67e8f9', fontSize: 12, lineHeight: 1, cursor: 'pointer', padding: 0 },
  topbar: { display: 'flex', alignItems: 'center', gap: 10, padding: '6px 16px', borderBottom: '1px solid rgba(255,255,255,0.08)', flexWrap: 'wrap' },
  noteBar: { display: 'flex', alignItems: 'center', gap: 10, padding: '8px 16px', background: 'rgba(245,158,11,0.12)', color: '#fcd34d', fontSize: 13 },
  noteClose: { flex: '0 0 auto', width: 24, height: 24, borderRadius: 'var(--radius-sm)', border: '1px solid rgba(245,158,11,0.35)', background: 'rgba(245,158,11,0.12)', color: '#fcd34d', cursor: 'pointer', fontSize: 12, lineHeight: 1, display: 'grid', placeItems: 'center' },
  body: { display: 'flex', gap: 16, padding: '12px 16px 16px', flexWrap: 'nowrap', alignItems: 'flex-start', justifyContent: 'flex-start', minHeight: 'calc(100vh - 62px)' },
  // Positions list beside the board (from a chosen study/chapter).
  // Host controls overlaid on a student's video tile — bottom-right, fading in on
  // hover so they don't clutter the grid while still being one click away.
  tileCtl: {
    position: 'absolute', bottom: 8, right: 8, zIndex: 4,
    display: 'flex', gap: 4, padding: 3, borderRadius: 'var(--radius-md)',
    background: 'rgba(10,12,18,0.72)', backdropFilter: 'blur(6px)',
  },
  // Size (width/height/font) lives in LiveClassroomTiles.css (.lc-tilebtn) so it
  // can follow the tile's width — inline sizes would override it.
  tileBtn: {
    borderRadius: 'var(--radius-sm)', border: '1px solid rgba(255,255,255,0.14)',
    background: 'rgba(255,255,255,0.06)', color: '#e2e8f0', cursor: 'pointer',
  },
  tileBtnOn: { background: 'rgba(6,182,212,0.22)', borderColor: 'rgba(6,182,212,0.55)', color: '#67e8f9' },
  tileBtnAsk: { background: 'rgba(245,158,11,0.18)', borderColor: 'rgba(245,158,11,0.5)', color: '#fcd34d' },
  tileBtnAsked: { background: 'rgba(52,211,153,0.20)', borderColor: 'rgba(52,211,153,0.55)', color: '#6ee7b7' },
  posList: { width: 180, flexShrink: 0, maxHeight: '70vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5,
    background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 'var(--radius-lg)', padding: 10 },
  posListTitle: { flexShrink: 0, fontSize: 12, fontWeight: 800, color: '#67e8f9', marginBottom: 2 },
  // flexShrink:0 is REQUIRED: without it, a long list (e.g. 23 positions) in the
  // flex-column posList gets vertically SQUISHED to fit maxHeight, smearing the text.
  // With it, each row keeps its height and the container scrolls instead.
  posItem: { flexShrink: 0, textAlign: 'left', padding: '7px 9px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.08)',
    background: 'rgba(255,255,255,0.04)', color: '#e2e8f0', cursor: 'pointer', fontSize: 12.5, lineHeight: 1.3,
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  srcTabs: { display: 'flex', gap: 6 },
  srcTab: { flex: 1, padding: '6px 8px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.12)',
    background: 'rgba(255,255,255,0.04)', color: '#9ca3af', cursor: 'pointer', fontSize: 12.5, fontWeight: 600 },
  srcTabOn: { background: 'rgba(6,182,212,0.15)', color: '#67e8f9', borderColor: 'rgba(6,182,212,0.4)' },
  // Host load-position panel under the board.
  loadPanel: { marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8,
    background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 'var(--radius-lg)', padding: 10 },
  // Spans the FULL stage row (board + Stockfish/Moves column) rather than sitting
  // inside the board column. `flexBasis: 100%` forces a line break in the wrapping
  // row, and `order: 1` puts it after both columns regardless of source position.
  loadPanelSpan: { flexBasis: '100%', width: '100%', minWidth: 0, order: 1, boxSizing: 'border-box' },
  stepRow: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, flexWrap: 'wrap' },
  stepBtn: { padding: '5px 10px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.06)', color: '#e2e8f0', cursor: 'pointer', fontSize: 12.5 },
  loadInput: { width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#e2e8f0', fontSize: 12.5, resize: 'vertical', fontFamily: 'monospace' },
  loadBtn: { flex: 1, padding: '7px 12px', borderRadius: 'var(--radius-md)', border: 'none', background: 'linear-gradient(135deg,#06b6d4,#10b981)', color: '#04211d', fontWeight: 700, cursor: 'pointer', fontSize: 13 },
  ghostSm: { padding: '7px 12px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.05)', color: '#e2e8f0', cursor: 'pointer', fontSize: 13 },
  // "Save to my study" inline panel on the teaching board.
  savePanel: { display: 'flex', flexDirection: 'column', gap: 7, marginTop: 8, padding: 12, borderRadius: 'var(--radius-md)',
    border: '1px solid rgba(45,212,191,0.3)', background: 'rgba(45,212,191,0.06)' },
  saveLbl: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: '#cbd5e1', fontWeight: 600 },
  // "Save current position here" — pinned under the loaded chapter's positions list.
  createPosBtn: { flexShrink: 0, marginTop: 6, padding: '9px', borderRadius: 'var(--radius-md)',
    border: '1px solid rgba(45,212,191,0.4)', background: 'rgba(45,212,191,0.12)',
    color: '#5eead4', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' },
  editorOverlay: { position: 'fixed', inset: 0, background: 'rgba(3,7,12,0.72)', backdropFilter: 'blur(3px)',
    display: 'grid', placeItems: 'center', zIndex: 9500, padding: 16 },
  // Student "coach wants you to unmute" consent popup.
  // Grant toast — bottom-centre, above the board but clear of the toolbar.
  // TOP of the screen, not the bottom.
  //
  // At `bottom: 88` a 460px box sat directly over the board on a phone — the
  // student was told to make a move while the thing they had to move was
  // hidden underneath the message, for 40 seconds. The toolbar and the board
  // both live in the lower half, so the top strip is the only area that is
  // reliably free.
  grantToast: {
    position: 'fixed', left: '50%', top: 12, transform: 'translateX(-50%)',
    zIndex: 9500, display: 'flex', alignItems: 'center', gap: 12,
    width: 'min(94vw, 460px)', padding: '12px 12px 12px 16px',
    background: 'rgba(12,18,26,0.98)',
    border: '1px solid rgba(34,197,94,0.55)',
    borderRadius: 'var(--radius-xl)',
    boxShadow: '0 18px 50px rgba(0,0,0,0.65)',
  },
  grantToastIcon: { fontSize: 26, lineHeight: 1.1, flex: 'none' },
  grantToastTitle: { display: 'block', fontSize: 15, fontWeight: 800, color: '#86efac', marginBottom: 3 },
  grantToastBody: { display: 'block', fontSize: 13, lineHeight: 1.5, color: '#e2e8f0' },
  grantToastOk: {
    flex: 'none', padding: '8px 16px', borderRadius: 'var(--radius-md)',
    border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.1)',
    color: '#f1f5f9', fontSize: 13.5, fontWeight: 800, cursor: 'pointer',
    fontFamily: 'inherit',
  },
  unmuteOverlay: { position: 'fixed', inset: 0, background: 'rgba(3,7,12,0.78)', backdropFilter: 'blur(4px)',
    display: 'grid', placeItems: 'center', zIndex: 9600, padding: 16 },
  unmuteCard: { background: 'rgba(15,20,28,0.98)', border: '1px solid rgba(6,182,212,0.4)', borderRadius: 'var(--radius-xl)',
    padding: '28px 26px', width: 'min(92vw, 380px)', textAlign: 'center', boxShadow: '0 24px 70px rgba(0,0,0,0.7)' },
  unmuteYes: { padding: '11px 20px', borderRadius: 'var(--radius-md)', border: 'none', background: 'linear-gradient(135deg,#10b981,#059669)',
    color: '#fff', fontWeight: 800, fontSize: 14.5, cursor: 'pointer' },
  unmuteNo: { padding: '11px 20px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.14)',
    color: '#fca5a5', fontWeight: 700, fontSize: 14.5, cursor: 'pointer' },
  editorModal: { background: 'rgba(15,20,28,0.98)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 'var(--radius-xl)',
    padding: 18, width: 'min(94vw, 720px)', maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 24px 70px rgba(0,0,0,0.6)' },
  editorHead: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 14, lineHeight: 1.4 },
  editorX: { flex: '0 0 auto', width: 24, height: 24, borderRadius: 'var(--radius-sm)', border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.05)', color: '#e2e8f0', cursor: 'pointer', fontSize: 12, lineHeight: 1 },
  editorBody: { display: 'flex', gap: 16, alignItems: 'flex-start' },
  puzBar: { display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 'var(--radius-md)',
    border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.03)' },
  puzCard: { padding: '10px 8px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(6,182,212,0.3)', background: 'rgba(6,182,212,0.1)', color: '#a5f3fc', fontWeight: 700, fontSize: 13, cursor: 'pointer' },
  // Banner shown to the presenter while they share (keeps their controls usable).
  shareBanner: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12,
    padding: '8px 16px', background: 'rgba(16,185,129,0.14)', color: '#a7f3d0',
    borderBottom: '1px solid rgba(16,185,129,0.3)', fontSize: 13.5, fontWeight: 600 },
  shareStop: { padding: '5px 12px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(239,68,68,0.4)',
    background: 'rgba(239,68,68,0.15)', color: '#fca5a5', fontWeight: 700, cursor: 'pointer', fontSize: 12.5 },
  // Main stage — fills the width; the right rail sits beside it.
  // Stage takes the remaining width and may shrink; its wide inner row (positions +
  // board + moves) scrolls horizontally if cramped so the video rail beside it is
  // NEVER pushed off-screen / to the page bottom.
  // overflowY: auto so a tall board (or a small viewport) can still be scrolled to
  // instead of being clipped off the top/bottom of the stage with no way to reach it.
  stage: { flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'stretch', overflowX: 'auto', overflowY: 'auto' },
  // Zoom-style grid of BIG tiles (1 = full stage, 2 = split, 4 = 2×2, more = 3-wide).
  // Flexbox (wrap + center) so a partial last row is CENTERED, not left-aligned with a
  // trailing hole — the continuous Zoom-style arrangement. Tiles get a fixed px width
  // (computed to maximize size for the count), so few people → big tiles.
  videoGrid: { position: 'relative', display: 'flex', flexWrap: 'wrap', gap: 10, alignContent: 'center', justifyContent: 'center', width: '100%', height: '100%', minWidth: 0 },
  // When the grid itself is fullscreened, fill the screen with a solid backdrop.
  videoGridFs: { background: '#0a0a0a', padding: 16, boxSizing: 'border-box', height: '100%', alignContent: 'center' },
  // Empty-stage prompt shown when the host moved videos out and no board is up.
  stagePlaceholder: { flex: 1, minHeight: 320, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', borderRadius: 'var(--radius-lg)', border: '1px dashed rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.02)' },
  // Right rail: thumbnails (when the stage shows board/screen) + waiting room.
  // Right rail. On a laptop this is ~320px; on a big monitor it GROWS (clamp scales
  // it with viewport width) so the docked coach video isn't an ant on a 32" screen.
  side: { flex: '0 1 clamp(320px, 24vw, 560px)', minWidth: 260, display: 'flex', flexDirection: 'column', gap: 12 },
  thumbCol: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, width: '100%', minWidth: 0 },
  // Phone video grid under the board + moves card (see isPhone).
  thumbPhoneGrid: { display: 'grid', gap: 6, width: '100%', minWidth: 0 },
  camSelect: { padding: '6px 8px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.12)', background: '#151a22', color: '#e2e8f0', fontSize: 12, maxWidth: 170, cursor: 'pointer' },
  waitCard: { background: 'rgba(23,23,23,0.72)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 'var(--radius-lg)', padding: 12 },
  waitCardHot: { border: '1px solid rgba(245,158,11,0.45)', boxShadow: '0 0 14px rgba(245,158,11,0.15)' },
  panelDivider: { height: 1, background: 'rgba(255,255,255,0.08)', margin: '2px 0 12px' },
  gameRow: { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)' },
  gameResult: { flex: 'none', width: 42, textAlign: 'center', fontSize: 11, fontWeight: 800, padding: '2px 0', borderRadius: 'var(--radius-sm)', border: '1px solid' },
  waitBadge: { background: '#f59e0b', color: '#241a05', borderRadius: 'var(--radius-pill)', fontSize: 12, fontWeight: 800, padding: '1px 8px' },
  waitRow: { display: 'flex', alignItems: 'center', gap: 6, padding: '6px 0', borderTop: '1px solid rgba(255,255,255,0.05)' },
  partRow: { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderTop: '1px solid rgba(255,255,255,0.05)' },
  present: { padding: '5px 10px', borderRadius: 'var(--radius-sm)', border: 'none', background: 'linear-gradient(135deg,#10b981,#059669)', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: 12 },
  catchup: { padding: '5px 10px', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(245,158,11,0.4)', background: 'rgba(245,158,11,0.14)', color: '#fcd34d', fontWeight: 700, cursor: 'pointer', fontSize: 12 },
  remove: { padding: '5px 10px', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.12)', color: '#fca5a5', fontWeight: 600, cursor: 'pointer', fontSize: 12 },
  tiny: { padding: '3px 8px', borderRadius: 'var(--radius-sm)', border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.05)', color: '#e2e8f0', cursor: 'pointer', fontSize: 11 },
  // ── Participants list: table-style header + icon-only host controls ────────
  // Each control column is a FIXED 30px so the heading above lines up with the
  // button below, and the name column keeps every remaining pixel.
  partHead: {
    display: 'flex', alignItems: 'center', gap: 8, padding: '0 0 4px',
    fontSize: 9.5, fontWeight: 700, letterSpacing: '.3px',
    textTransform: 'uppercase', color: 'rgba(226,232,240,0.42)',
  },
  partHeadIcons: { width: 40, textAlign: 'center', flex: '0 0 auto' },
  ctrlCell: { display: 'flex', gap: 4, flex: '0 0 auto' },
  ctrlHead: { width: 30, textAlign: 'center', display: 'inline-block' },
  ctrlBtn: {
    width: 30, height: 26, padding: 0, borderRadius: 'var(--radius-md)', cursor: 'pointer',
    border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.05)',
    fontSize: 13, lineHeight: 1, display: 'grid', placeItems: 'center', flex: '0 0 auto',
  },
  // Amber = this student currently HAS the grant (or is hard-muted), so the
  // button now takes it away. Matches the "on" styling used elsewhere.
  ctrlBtnOn: {
    border: '1px solid rgba(245,158,11,0.55)', background: 'rgba(245,158,11,0.16)',
  },
  iconBtn: { padding: '6px 10px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.05)', cursor: 'pointer', fontSize: 15 },
  // Host video-placement segmented control (dock / float / pop / hide).
  vmodeGroup: { display: 'inline-flex', gap: 2, padding: 2, borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)' },
  vmodeBtn: { width: 30, height: 28, borderRadius: 'var(--radius-md)', border: 'none', background: 'transparent', color: '#9ca3af', cursor: 'pointer', fontSize: 14, display: 'grid', placeItems: 'center', lineHeight: 1 },
  vmodeBtnOn: { background: 'rgba(6,182,212,0.18)', color: '#67e8f9', boxShadow: 'inset 0 0 0 1px rgba(6,182,212,0.4)' },
  // Floating video box (Zoom-style) — sits over the board, host drags/resizes it.
  vFloat: { position: 'fixed', zIndex: 80, background: 'rgba(13,16,22,0.94)', backdropFilter: 'blur(14px)', border: '1px solid rgba(6,182,212,0.35)', borderRadius: 'var(--radius-lg)', boxShadow: '0 20px 60px rgba(0,0,0,0.6)', display: 'flex', flexDirection: 'column', overflow: 'hidden', userSelect: 'none' },
  vFloatHead: { display: 'flex', flexWrap: 'nowrap', alignItems: 'center', gap: 6, padding: '4px 8px', minHeight: 30, boxSizing: 'border-box', overflow: 'hidden', cursor: 'grab', background: 'rgba(255,255,255,0.05)', borderBottom: '1px solid rgba(255,255,255,0.08)' },
  vFloatTitle: { fontSize: 12, fontWeight: 700, color: '#cbd5e1', display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' },
  vFloatBody: { flex: 1, minHeight: 0, minWidth: 0, width: '100%', overflow: 'auto', padding: 8, display: 'flex', flexWrap: 'wrap', gap: 6, alignContent: 'center', justifyContent: 'center' },
  vFloatStrip: { flex: 1, minHeight: 0, minWidth: 0, width: '100%', overflowY: 'auto', overflowX: 'hidden', padding: 8, display: 'flex', flexDirection: 'column', gap: 6, boxSizing: 'border-box' },
  // Fixed-column layout: tiles wrap into rows of exactly N, scrolling when the class is bigger.
  vFloatCols: { flex: 1, minHeight: 0, minWidth: 0, width: '100%', overflowY: 'auto', overflowX: 'hidden', padding: 8, display: 'flex', flexWrap: 'wrap', gap: 6, alignContent: 'flex-start', justifyContent: 'flex-start', boxSizing: 'border-box' },
  vFloatResize: { position: 'absolute', right: 0, bottom: 0, width: 26, height: 26, cursor: 'nwse-resize', color: '#9ca3af', background: 'rgba(6,182,212,0.18)', borderTopLeftRadius: 8, display: 'grid', placeItems: 'center', fontSize: 14, touchAction: 'none', zIndex: 3 },
  vFloatEdgeR: { position: 'absolute', top: 30, right: 0, bottom: 26, width: 8, cursor: 'ew-resize', touchAction: 'none', zIndex: 2 },
  vFloatEdgeB: { position: 'absolute', left: 0, right: 26, bottom: 0, height: 8, cursor: 'ns-resize', touchAction: 'none', zIndex: 2 },
  vfBtn: { flexShrink: 0, width: 26, height: 22, borderRadius: 'var(--radius-sm)', border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.06)', color: '#cbd5e1', cursor: 'pointer', fontSize: 11, display: 'grid', placeItems: 'center' },
  // "Show video" pill shown when videos are hidden.
  showVideoPill: { position: 'fixed', bottom: 20, right: 20, zIndex: 80, display: 'inline-flex', alignItems: 'center', gap: 8, padding: '11px 16px', borderRadius: 'var(--radius-lg)', border: 'none', background: 'linear-gradient(135deg,#06b6d4,#10b981)', color: '#04211d', fontWeight: 800, fontSize: 13, cursor: 'pointer', boxShadow: '0 12px 30px rgba(0,0,0,0.5)' },
  // ── Video effects panel ──
  fxOverlay: { position: 'fixed', inset: 0, zIndex: 9600, background: 'rgba(3,7,12,0.78)', display: 'grid', placeItems: 'center', padding: 16 },
  fxPanel: { width: 'min(440px, 94vw)', background: 'rgba(15,20,28,0.98)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 'var(--radius-xl)', padding: 20, boxShadow: '0 24px 70px rgba(0,0,0,0.6)', maxHeight: '90vh', overflowY: 'auto' },
  fxHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 17, fontWeight: 800, color: '#f1f5f9', marginBottom: 6 },
  fxNote: { fontSize: 12.5, color: '#9ca3af', margin: '0 0 16px', lineHeight: 1.5 },
  fxRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '8px 0', cursor: 'pointer' },
  fxLabel: { fontSize: 14, fontWeight: 600, color: '#e2e8f0' },
  fxSliders: { display: 'flex', flexDirection: 'column', gap: 12, padding: '8px 0 4px' },
  fxSlider: { display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5, color: '#9ca3af' },
  fxHint: { fontSize: 11.5, color: '#6b7280', margin: '8px 0 0', lineHeight: 1.5 },
  zoomBtn: { minWidth: 26, height: 26, padding: '0 6px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.06)', color: '#e2e8f0', cursor: 'pointer', fontSize: 12, lineHeight: 1, display: 'inline-grid', placeItems: 'center' },
  // Drag-to-resize corner, matching the Analyze board's diagonal grip.
  resizeHandle: {
    position: 'absolute', right: 6, bottom: 6, width: 18, height: 18, zIndex: 6,
    cursor: 'nwse-resize', touchAction: 'none', opacity: 0.85,
    background: 'linear-gradient(135deg, transparent 0%, transparent 45%, rgba(6,182,212,0.95) 45%, rgba(6,182,212,0.95) 55%, transparent 55%, transparent 70%, rgba(6,182,212,0.95) 70%, rgba(6,182,212,0.95) 80%, transparent 80%)',
  },
  btnOff: { opacity: 0.4, cursor: 'not-allowed' },
  // Dark "share your screen" pre-prompt.
  shareOverlay: { position: 'fixed', inset: 0, zIndex: 9500, display: 'grid', placeItems: 'center',
    background: 'rgba(3,6,10,0.72)', backdropFilter: 'blur(6px)' },
  shareModal: { width: 'min(420px, 92%)', textAlign: 'center', padding: '28px 26px', borderRadius: 'var(--radius-2xl)',
    background: 'linear-gradient(180deg, rgba(18,26,38,0.98), rgba(10,15,23,0.99))',
    border: '1px solid rgba(52,211,153,0.22)', boxShadow: '0 30px 90px -30px rgba(0,0,0,0.85)', color: '#f0f4ff' },
  shareCancel: { padding: '10px 18px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.14)', background: 'transparent', color: '#cbd5e1', fontWeight: 700, cursor: 'pointer' },
  shareGo: { padding: '10px 18px', borderRadius: 'var(--radius-md)', border: 'none', background: 'linear-gradient(135deg,#06b6d4,#10b981)', color: '#04211d', fontWeight: 800, cursor: 'pointer' },
  // Zoom-style mic/camera buttons: icon + word, green when on, red when off.
  mediaBtn: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, minWidth: 56,
    padding: '5px 8px', borderRadius: 'var(--radius-md)', cursor: 'pointer', fontSize: 11, fontWeight: 700, lineHeight: 1.1 },
  mediaOn: { background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.4)', color: '#6ee7b7' },
  mediaOff: { background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.4)', color: '#fca5a5' },
  // Mic/Camera button + inline device-picker caret (Zoom-style ˅ next to the icon).
  mediaWrap: { position: 'relative', display: 'inline-flex', alignItems: 'stretch', gap: 2 },
  devCaret: { width: 18, padding: 0, borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.05)', color: '#9ca3af', cursor: 'pointer', fontSize: 13, lineHeight: 1, display: 'grid', placeItems: 'center' },
  devCaretOn: { borderColor: 'rgba(6,182,212,0.5)', color: '#67e8f9', background: 'rgba(6,182,212,0.12)' },
  devBackdrop: { position: 'fixed', inset: 0, zIndex: 60 },
  devMenu: { position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 61, minWidth: 220, maxWidth: 300,
    background: '#161a24', border: '1px solid rgba(255,255,255,0.14)', borderRadius: 'var(--radius-md)', padding: 6,
    boxShadow: '0 14px 40px rgba(0,0,0,0.5)' },
  devMenuHead: { fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em', padding: '4px 8px 6px' },
  devMenuEmpty: { fontSize: 12.5, color: '#9ca3af', padding: '6px 8px' },
  devItem: { display: 'flex', alignItems: 'center', gap: 8, width: '100%', textAlign: 'left', background: 'transparent',
    border: 'none', color: '#e2e8f0', padding: '8px 8px', borderRadius: 'var(--radius-md)', cursor: 'pointer', fontSize: 13 },
  devItemOn: { background: 'rgba(6,182,212,0.14)', color: '#67e8f9' },
  devCheck: { width: 14, flexShrink: 0, color: '#67e8f9', fontWeight: 800 },
  devLabel: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  screenBtn: { padding: '6px 12px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(6,182,212,0.4)', background: 'rgba(6,182,212,0.12)', color: '#67e8f9', cursor: 'pointer', fontWeight: 600 },
  endBtn: { padding: '6px 14px', borderRadius: 'var(--radius-md)', border: 'none', background: '#ef4444', color: '#fff', fontWeight: 700, cursor: 'pointer' },
  // Student's "Leave". Red like the host's End so it reads as the exit and sits
  // in the same spot, but outlined rather than filled — leaving is not the
  // destructive, everyone-affecting action that ending a class is.
  leaveBtn: { padding: '6px 14px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(239,68,68,0.55)', background: 'rgba(239,68,68,0.16)', color: '#fca5a5', fontWeight: 700, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' },
  ghost: { padding: '8px 16px', borderRadius: 'var(--radius-md)', border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.05)', color: '#e2e8f0', cursor: 'pointer', marginTop: 12 },
};


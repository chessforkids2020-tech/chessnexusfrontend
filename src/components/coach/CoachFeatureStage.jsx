// components/coach/CoachFeatureStage.jsx
//
// The 3D showcase in the /coach-hub hero: one feature of the coaching
// workspace at a time, on a glowing pedestal. Each spins in, plays its own
// little scene, and hands over to the next:
//
//   Live classroom   a chessboard in a real position with pieces moving, and
//                    a video panel of students (portraits drawn in code) with
//                    the speaker highlighted and a pulsing LIVE dot
//   Assignments      a "Mate in 1" puzzle on a screen; a mouse cursor clicks
//                    the rook, drags it to the mating square, "Solved!" pops
//   Courses          a staircase of lessons; a pawn climbs it, each lesson
//                    turns green, and at the top the pawn becomes a queen
//   Progress reports bars rising and a turning ring chart
//   Activities       two players at a table playing an opening, reaching for
//                    the pieces and pressing the chess clock
//   Schedules        this month's calendar with real dates; class days light
//                    up in turn with a "Group class" card above them
//   Library          a bookshelf with books sliding out and back
//
// A caption and dots underneath name the feature; a dot jumps to it.
//
// The engine (pedestal, theme colours, pieces, loop) is shared:
// components/three/stageKit.js, shown by components/three/FeatureStage3D.jsx.
import React from 'react';
import FeatureStage3D from '../three/FeatureStage3D';
import { clamp01, smoother, easeOutBack, lerp } from '../three/stageKit';
import { t as tr } from '../../i18n/LanguageContext';

const FEATURES = [
  { k: 'live',     icon: '🔴', label: 'Live classroom',   line: 'Teach your students live on a shared board.' },
  { k: 'assign',   icon: '🧩', label: 'Assignments',      line: 'Send puzzles and games as homework.' },
  { k: 'course',   icon: '📚', label: 'Courses',          line: 'Build lessons once and reuse them with every group.' },
  { k: 'report',   icon: '📊', label: 'Progress reports', line: 'Share progress reports with parents.' },
  { k: 'activity', icon: '🏆', label: 'Activities',       line: 'Team races, monthly focus and challenges.' },
  { k: 'schedule', icon: '📅', label: 'Schedules',        line: 'Plan your classes and keep every student on time.' },
  { k: 'library',  icon: '📖', label: 'Library',          line: 'Your lessons, games and puzzles in one place.' },
];

// Two middlegames for the live board, one picked per visit. Upper case is
// white. Each has three quiet moves (no captures) that play out and then
// unwind, so the scene loops forever.
const LIVE_POSITIONS = [
  { pieces: 'Kg1 Qd1 Ra1 Rf1 Bc4 Nf3 Pa2 Pb2 Pc3 Pd4 Pf2 Pg2 Ph2 kg8 qe7 ra8 rf8 bb7 nf6 pa7 pb6 pc7 pe6 pf7 pg7 ph7',
    moves: ['f3e5', 'f6d5', 'c4d3'] },
  { pieces: 'Kg1 Qe2 Rd1 Rf1 Bg5 Nc3 Pa2 Pb2 Pc4 Pe4 Pf2 Pg2 Ph3 kg8 qc7 ra8 re8 bd7 nh5 pa6 pb7 pc6 pd6 pf7 pg6 ph7',
    moves: ['c3d5', 'c7d8', 'e2e3'] },
];

// Adds the seven models, in FEATURES order.
const buildCoach = ({
  THREE, model, geo, std, tone, basicTone, box, sphere, canvasPlane, rrect,
  FONT, GLYPH_FONT, piece, chessboard, cssColor, owned, dark, darker, grey,
}) => {
  // 1. Live classroom ------------------------------------------------------
  model(g => {
    const P = LIVE_POSITIONS[Math.floor(Math.random() * LIVE_POSITIONS.length)];
    const bd = chessboard(0.19, 1.25);
    bd.place(P.pieces);
    const LINE = bd.line(P.moves);
    bd.g.position.set(-0.55, -0.45, 0.1);
    bd.g.rotation.set(0.5, 0.18, 0);
    g.add(bd.g);

    // Video panel: three student cameras, portraits drawn in code.
    const panel = new THREE.Group(); panel.position.set(1.12, 0.32, -0.1); panel.rotation.y = -0.28; g.add(panel);
    panel.add(box(0.9, 2.05, 0.06, dark));
    const people = [
      { name: 'Aarav', bg: ['#2d3b6e', '#141a33'], skin: '#c68a62', hair: '#1d1410', shirt: '#e2574c', long: false },
      { name: 'Mia',   bg: ['#5a2d5e', '#21122a'], skin: '#f2c9a8', hair: '#c47a2c', shirt: '#3fa7a0', long: true },
      { name: 'Leo',   bg: ['#24503f', '#0f241c'], skin: '#8d5a3b', hair: '#0e0b0a', shirt: '#f0b43c', long: false },
    ];
    const portrait = person => (ctx, w, h) => {
      const bg = ctx.createLinearGradient(0, 0, w, h); bg.addColorStop(0, person.bg[0]); bg.addColorStop(1, person.bg[1]);
      rrect(ctx, 0, 0, w, h, 14); ctx.fillStyle = bg; ctx.fill();
      ctx.save(); ctx.clip();
      ctx.globalAlpha = 0.16; ctx.fillStyle = '#ffffff';         // a room behind them
      for (let i = 0; i < 5; i++) ctx.fillRect(18 + i * 22, 22 + (i % 2) * 6, 14, 46 - (i % 3) * 6);
      ctx.fillRect(w - 70, 24, 46, 34);
      ctx.globalAlpha = 1;
      const light = ctx.createRadialGradient(w * 0.5, h * 0.4, 10, w * 0.5, h * 0.4, w * 0.6);
      light.addColorStop(0, 'rgba(255,255,255,0.16)'); light.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = light; ctx.fillRect(0, 0, w, h);
      const cx = w / 2;
      ctx.fillStyle = person.shirt;                              // shoulders
      ctx.beginPath(); ctx.ellipse(cx, h + 26, w * 0.34, h * 0.42, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = person.skin; ctx.fillRect(cx - 13, h * 0.58, 26, 26);
      if (person.long) { ctx.fillStyle = person.hair; rrect(ctx, cx - 40, h * 0.3, 80, 86, 30); ctx.fill(); }
      ctx.fillStyle = person.skin;                               // face
      ctx.beginPath(); ctx.ellipse(cx, h * 0.45, 30, 36, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = person.hair;                               // hair
      ctx.beginPath(); ctx.ellipse(cx, h * 0.33, 33, 22, 0, Math.PI, 0); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx - 8, h * 0.31, 26, 14, -0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1b1b1f';                                 // eyes and smile
      ctx.beginPath(); ctx.ellipse(cx - 11, h * 0.45, 3.5, 4.5, 0, 0, Math.PI * 2); ctx.ellipse(cx + 11, h * 0.45, 3.5, 4.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a3b2e'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(cx, h * 0.5, 10, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
      ctx.restore();
      rrect(ctx, 8, h - 30, 74, 22, 8); ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `600 14px ${FONT}`; ctx.textBaseline = 'middle'; ctx.fillText(person.name, 16, h - 19);
    };
    const frames = [];
    people.forEach((p, i) => {
      const y = 0.62 - i * 0.6;
      const fr = box(0.8, 0.54, 0.02, tone('success', 0.1, 0.6)); fr.position.set(0, y, 0.03); fr.visible = false; panel.add(fr);
      const tile = canvasPlane(220, 148, 0.74, 0.5, portrait(p)); tile.position.set(0, y, 0.045); panel.add(tile);
      frames.push(fr);
    });
    const live = canvasPlane(160, 48, 0.42, 0.13, (ctx, w, h) => {
      rrect(ctx, 0, 0, w, h, 12); ctx.fillStyle = '#e11d48'; ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `800 26px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('● LIVE', w / 2, h / 2 + 1);
    });
    live.position.set(-0.15, 1.15, 0.05); panel.add(live);

    return t => {
      bd.play(LINE, (Math.max(0, t - 0.4) * 1.1) % (LINE.length * 2));
      const speaker = Math.floor(t / 1.3) % frames.length;
      frames.forEach((f, j) => { f.visible = j === speaker; });
      live.scale.setScalar(1 + Math.max(0, Math.sin(t * 6)) * 0.08);
    };
  });

  // 2. Assignments: a click-to-solve puzzle ------------------------------
  model(g => {
    const mon = new THREE.Group(); mon.position.y = 0.32; mon.rotation.x = -0.06; g.add(mon);
    mon.add(box(2.3, 1.95, 0.08, dark));
    const stand = box(0.18, 0.55, 0.1, dark); stand.position.set(0, -1.15, -0.08); mon.add(stand);
    const foot = box(0.9, 0.05, 0.45, dark); foot.position.set(0, -1.18, -0.05); g.add(foot);

    const head = canvasPlane(560, 64, 2.1, 0.24, (ctx, w, h) => {
      ctx.fillStyle = '#e8e8ea'; ctx.font = `700 30px ${FONT}`; ctx.textBaseline = 'middle';
      ctx.fillText('Homework · Mate in 1', 10, h / 2 + 1);
      ctx.fillStyle = cssColor('accent'); ctx.textAlign = 'right'; ctx.fillText('3 / 5', w - 12, h / 2 + 1);
    }, true);
    head.position.set(0, 0.82, 0.045); mon.add(head);

    const BS = 1.5, s = BS / 8;
    const sqPos = (f, r) => new THREE.Vector3((f - 3.5) * s, (r - 3.5) * s, 0);
    const glyph = (ctx, ch, x, y, size, white) => {
      ctx.font = `${size}px ${GLYPH_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = white ? 4 : 2; ctx.strokeStyle = white ? '#222' : '#eee';
      ctx.strokeText(`${ch}\uFE0E`, x, y); ctx.fillStyle = white ? '#fafafa' : '#18181b'; ctx.fillText(`${ch}\uFE0E`, x, y);
    };
    const PZ = [['♚', 0, 6, 7], ['♟', 0, 5, 6], ['♟', 0, 6, 6], ['♟', 0, 7, 6], ['♚', 1, 6, 0], ['♟', 1, 5, 1], ['♟', 1, 6, 1], ['♟', 1, 7, 1]];
    const board = canvasPlane(512, 512, BS, BS, (ctx, w) => {
      const c = w / 8;
      for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
        ctx.fillStyle = (f + r) % 2 ? cssColor('accent', 0.72) : cssColor('accent', 0.05, 0.25);
        ctx.fillRect(f * c, (7 - r) * c, c, c);
      }
      PZ.forEach(([ch, wh, f, r]) => glyph(ctx, ch, (f + 0.5) * c, (7.5 - r) * c + 2, c * 0.8, !!wh));
    }, true);
    const screen = new THREE.Group(); screen.position.set(0, -0.1, 0.045); mon.add(screen);
    screen.add(board);

    const hi = basicTone('warning', { transparent: true, opacity: 0.5 });
    const hiGeo = geo(new THREE.PlaneGeometry(s, s));
    const hiFrom = new THREE.Mesh(hiGeo, hi), hiTo = new THREE.Mesh(hiGeo, hi);
    hiFrom.position.copy(sqPos(0, 0)).setZ(0.002); hiTo.position.copy(sqPos(0, 7)).setZ(0.002);
    screen.add(hiFrom, hiTo);
    const rook = canvasPlane(128, 128, s, s, (ctx, w) => glyph(ctx, '♜', w / 2, w / 2 + 3, w * 0.8, true));
    rook.position.z = 0.006; screen.add(rook);

    // Mouse cursor (arrow with outline) and a click ripple.
    const arrow = new THREE.Shape();
    [[0, 0], [0, -0.3], [0.075, -0.23], [0.13, -0.35], [0.17, -0.33], [0.115, -0.215], [0.21, -0.215]]
      .forEach(([x, y], i) => (i ? arrow.lineTo(x, y) : arrow.moveTo(x, y)));
    const arrowGeo = geo(new THREE.ExtrudeGeometry(arrow, { depth: 0.025, bevelEnabled: false }));
    const cursor = new THREE.Group();
    const whiteM = new THREE.MeshBasicMaterial({ color: 0xffffff }); owned.push(whiteM);
    cursor.add(new THREE.Mesh(arrowGeo, whiteM));
    const edgeM = new THREE.LineBasicMaterial({ color: 0x111111 }); owned.push(edgeM);
    cursor.add(new THREE.LineSegments(geo(new THREE.EdgesGeometry(arrowGeo)), edgeM));
    cursor.scale.setScalar(0.85);
    screen.add(cursor);
    const rippleM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }); owned.push(rippleM);
    const ripple = new THREE.Mesh(geo(new THREE.RingGeometry(0.035, 0.05, 32)), rippleM);
    screen.add(ripple);

    const badge = new THREE.Group(); badge.position.set(0, 0.05, 0.35); screen.add(badge);
    const disc = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 40)), tone('success', 0, 0.3));
    disc.rotation.x = Math.PI / 2; badge.add(disc);
    const ca = box(0.16, 0.055, 0.05, whiteM); ca.position.set(-0.07, -0.03, 0.05); ca.rotation.z = -Math.PI / 4; badge.add(ca);
    const cb = box(0.3, 0.055, 0.05, whiteM); cb.position.set(0.06, 0.03, 0.05); cb.rotation.z = Math.PI / 4; badge.add(cb);
    const solved = canvasPlane(256, 64, 0.8, 0.2, (ctx, w, h) => {
      rrect(ctx, 0, 0, w, h, 32); ctx.fillStyle = 'rgba(10,12,16,0.85)'; ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `800 34px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('Solved!', w / 2, h / 2 + 2);
    });
    solved.position.y = -0.42; badge.add(solved);

    const rest = new THREE.Vector3(0.95, -0.55, 0), A = sqPos(0, 0), B = sqPos(0, 7);
    return t => {
      const c = Math.max(0, t - 0.5);                // let it spin in first
      const cur = new THREE.Vector3();
      let z = 0.16, rk = A, ripK = -1, ripAt = A;
      if (c < 1.0) cur.lerpVectors(rest, A, smoother(c));
      else if (c < 1.25) { cur.copy(A); z = 0.08; ripK = (c - 1) / 0.6; }
      else if (c < 2.25) { cur.lerpVectors(A, B, smoother(c - 1.25)); rk = cur; z = 0.1; ripK = (c - 1) / 0.6; }
      else if (c < 2.5) { cur.copy(B); rk = B; z = 0.08; ripK = (c - 2.25) / 0.6; ripAt = B; }
      else { cur.lerpVectors(B, rest, smoother(clamp01((c - 2.6) / 1.2))); rk = B; ripK = (c - 2.25) / 0.6; ripAt = B; }
      cursor.position.set(cur.x, cur.y, z);
      rook.position.set(rk.x, rk.y, 0.006);
      hiFrom.visible = c > 1.0; hiTo.visible = c > 2.25;
      ripple.visible = ripK >= 0 && ripK < 1;
      if (ripple.visible) { ripple.position.set(ripAt.x, ripAt.y, 0.01); ripple.scale.setScalar(1 + ripK * 3); rippleM.opacity = 1 - ripK; }
      const bk = c < 2.5 ? 0 : easeOutBack(clamp01((c - 2.5) / 0.5));
      badge.scale.setScalar(Math.max(0.001, bk));
      badge.rotation.y = Math.sin(t * 2) * 0.15;
    };
  });

  // 3. Courses: a staircase of lessons; a pawn climbs it, each lesson
  // turns green as it is done, and at the top the pawn becomes a queen.
  model(g => {
    const LESSONS = ['Openings', 'Tactics', 'Middlegame', 'Endgames', 'Final test'];
    const SW = 0.6, SH = 0.26, SD = 0.85, X0 = -((LESSONS.length - 1) * SW) / 2;
    const base = -0.86;
    const todo = basicTone('accent'), done = basicTone('success');
    const discGeo = geo(new THREE.CircleGeometry(0.1, 32));
    const steps = LESSONS.map((name, i) => {
      const h = SH * (i + 1);
      const blk = box(SW - 0.04, h, SD, tone('accent', [0.7, 0.55, 0.4, 0.25, 0.05][i]));
      blk.position.set(X0 + i * SW, base + h / 2, 0); g.add(blk);
      const disc = new THREE.Mesh(discGeo, todo);
      disc.position.set(X0 + i * SW, base + h - 0.14, SD / 2 + 0.003); g.add(disc);
      const num = canvasPlane(64, 64, 0.2, 0.2, (ctx, w) => {
        ctx.fillStyle = '#fff'; ctx.font = `800 40px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(i + 1), w / 2, w / 2 + 2);
      });
      num.position.set(disc.position.x, disc.position.y, SD / 2 + 0.006); g.add(num);
      const card = canvasPlane(320, 76, 1.3, 0.31, (ctx, w, hh) => {
        rrect(ctx, 0, 0, w, hh, 16); ctx.fillStyle = 'rgba(16,17,22,0.92)'; ctx.fill();
        ctx.fillStyle = cssColor('accent'); rrect(ctx, 0, 0, 10, hh, 5); ctx.fill();
        ctx.fillStyle = '#a1a1aa'; ctx.font = `700 19px ${FONT}`; ctx.textBaseline = 'middle';
        ctx.fillText(`LESSON ${i + 1} / ${LESSONS.length}`, 26, hh * 0.32);
        ctx.fillStyle = '#fff'; ctx.font = `800 28px ${FONT}`; ctx.fillText(name, 26, hh * 0.7);
      }, true);
      card.visible = false; g.add(card);
      return { top: base + h, x: X0 + i * SW, disc, card };
    });
    const pawn = piece('p', true); pawn.scale.setScalar(0.5); g.add(pawn);
    const queen = piece('q', true); queen.scale.setScalar(0.5); g.add(queen);
    const burstM = basicTone('warning', { transparent: true });
    const burst = new THREE.Mesh(geo(new THREE.TorusGeometry(0.3, 0.025, 8, 48)), burstM);
    burst.rotation.x = Math.PI / 2; g.add(burst);

    const HOP = 0.8, START = 0.45, last = LESSONS.length - 1;
    return t => {
      const u = Math.max(0, t - START) / HOP;
      const at = Math.min(last, Math.floor(u)), k = smoother(clamp01((u - at) * 1.5));
      const a = steps[at], b = steps[Math.min(last, at + 1)];
      const moving = at < last;
      const x = moving ? lerp(a.x, b.x, k) : a.x;
      const y = moving ? lerp(a.top, b.top, k) + Math.sin(k * Math.PI) * 0.32 : a.top;
      const promoted = !moving && u - last > 0.25;
      pawn.visible = !promoted; queen.visible = promoted;
      pawn.position.set(x, y, 0.05); queen.position.set(x, y, 0.05);
      queen.rotation.y = promoted ? (u - last) * 3 : 0;
      const lit = moving && k > 0.6 ? at + 1 : at;           // lesson the pawn is on
      steps.forEach((st, i) => {
        st.disc.material = i < lit || (promoted && i === last) ? done : todo;
        st.card.visible = i === lit;
        st.card.position.set(Math.min(0.6, Math.max(-0.6, st.x)), st.top + 0.85, 0.25);
      });
      const bk = promoted ? clamp01((u - last - 0.25) * 1.2) : 0;
      burst.visible = bk > 0 && bk < 1;
      burst.position.set(x, y + 0.3, 0.05);
      burst.scale.setScalar(1 + bk * 2.2); burstM.opacity = 1 - bk;
    };
  });

  // 4. Progress reports ----------------------------------------------------
  model(g => {
    const s = new THREE.Group(); s.position.y = -0.83; g.add(s);
    s.add(box(2.3, 0.06, 1.0, dark));
    const H = [0.7, 1.1, 0.9, 1.5, 1.9];
    const bars = H.map((h, i) => {
      const bg = new THREE.BoxGeometry(0.28, 1, 0.28); bg.translate(0, 0.5, 0); owned.push(bg);
      const last = i === H.length - 1;
      const bar = new THREE.Mesh(bg, tone('accent', last ? 0 : 0.45, last ? 0.25 : 0));
      bar.position.set(-0.85 + i * 0.36, 0.03, 0.1); s.add(bar); return bar;
    });
    const donut = new THREE.Group(); donut.position.set(0.05, 2.0, -0.2); s.add(donut);
    donut.add(new THREE.Mesh(geo(new THREE.TorusGeometry(0.42, 0.1, 12, 48, Math.PI * 1.4)), tone('success', 0, 0.2)));
    const d2 = new THREE.Mesh(geo(new THREE.TorusGeometry(0.42, 0.1, 12, 48, Math.PI * 0.6)), tone('warning')); d2.rotation.z = Math.PI * 1.4; donut.add(d2);
    const up = new THREE.Mesh(geo(new THREE.ConeGeometry(0.14, 0.3, 4)), tone('success', 0, 0.3));
    up.position.set(1.05, 1.75, 0.1); up.rotation.z = -0.5; s.add(up);
    return (t, k) => {
      bars.forEach((b, i) => { b.scale.y = Math.max(0.001, H[i] * easeOutBack(clamp01(k * 1.6 - i * 0.15)) * (0.8 + 0.2 * Math.sin(t * 1.6 + i * 0.9))); });
      donut.rotation.y = Math.sin(t * 0.8) * 0.6; donut.rotation.z = t * 0.6;
      up.position.y = 1.8 + Math.sin(t * 3) * 0.08;
    };
  });

  // 5. Activities: two players over the board ---------------------------
  model(g => {
    const tableTop = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.85, 0.85, 0.07, 48)), dark);
    tableTop.position.y = -0.2; g.add(tableTop);
    const leg = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.1, 0.16, 0.62, 16)), dark); leg.position.y = -0.53; g.add(leg);
    const bd = chessboard(0.12, 1.35);
    bd.g.position.y = -0.135; bd.g.rotation.y = -Math.PI / 2;   // white on the left
    g.add(bd.g);
    bd.place('Ra1 Nb1 Bc1 Qd1 Ke1 Bf1 Ng1 Rh1 Pa2 Pb2 Pc2 Pd2 Pe2 Pf2 Pg2 Ph2 ra8 nb8 bc8 qd8 ke8 bf8 ng8 rh8 pa7 pb7 pc7 pd7 pe7 pf7 pg7 ph7');
    const GAME = bd.line(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5']);

    const skin = [std({ color: 0xd9a27b, roughness: 0.7, metalness: 0 }), std({ color: 0x8d5a3b, roughness: 0.7, metalness: 0 })];
    const hair = std({ color: 0x1b1410, roughness: 0.8, metalness: 0 });
    const player = (shirt, skinM, side) => {
      const p = new THREE.Group();
      const seat = box(0.42, 0.06, 0.42, darker); seat.position.y = -0.42; p.add(seat);
      const chairLeg = box(0.08, 0.45, 0.08, darker); chairLeg.position.y = -0.66; p.add(chairLeg);
      const torso = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.17, 0.23, 0.6, 20)), shirt); torso.position.y = -0.08; p.add(torso);
      const head = sphere(0.16, skinM); head.position.y = 0.38; p.add(head);
      const cap = sphere(0.165, hair); cap.position.set(-0.02, 0.43, 0); cap.scale.set(1, 0.7, 1); p.add(cap);
      const nose = sphere(0.03, skinM); nose.position.set(0.16, 0.37, 0); p.add(nose);
      const arms = [-1, 1].map(zs => {
        const pivot = new THREE.Group(); pivot.position.set(0.02, 0.14, zs * 0.21); p.add(pivot);
        const ag = new THREE.BoxGeometry(0.08, 0.42, 0.08); ag.translate(0, -0.21, 0); owned.push(ag);
        pivot.add(new THREE.Mesh(ag, shirt));
        const hand = sphere(0.05, skinM); hand.position.y = -0.43; pivot.add(hand);
        pivot.rotation.z = 0.9; return pivot;
      });
      p.position.set(side * 1.2, 0, 0);
      if (side > 0) p.rotation.y = Math.PI;
      g.add(p);
      return { p, arm: arms[1], head };
    };
    const players = [player(tone('accent'), skin[0], -1), player(tone('success', 0.1), skin[1], 1)];

    const clock = new THREE.Group(); clock.position.set(0, -0.1, -0.68); g.add(clock);
    clock.add(box(0.36, 0.14, 0.12, darker));
    const btns = [-1, 1].map(x => { const b = box(0.07, 0.04, 0.07, tone('warning', 0.2)); b.position.set(x * 0.1, 0.09, 0); clock.add(b); return b; });

    return t => {
      const total = GAME.length * 2;
      const u = (Math.max(0, t - 0.6) / 0.75) % total;   // a move every 0.75s
      const i = Math.floor(u), k = u - i;
      const who = (i < GAME.length ? i : total - 1 - i) % 2;   // white = left player
      bd.play(GAME, u, 0.1);
      players.forEach((pl, j) => {
        const reach = j === who ? Math.sin(clamp01((k - 0.1) / 0.8) * Math.PI) : 0;
        pl.arm.rotation.z = 0.9 + reach * 0.75;
        pl.head.position.y = 0.38 + (j === who ? 0 : Math.sin(t * 2 + j) * 0.015);
      });
      btns.forEach((b, j) => { b.position.y = j === who && k > 0.8 ? 0.065 : 0.09; });
    };
  });

  // 6. Schedules: this month's calendar ---------------------------------
  model(g => {
    const cal = new THREE.Group(); cal.position.y = 0.28; cal.rotation.x = -0.08; g.add(cal);
    const W = 2.3, H = 1.95, PW = 600, PH = Math.round(PW * H / W);
    cal.add(box(W + 0.08, H + 0.08, 0.06, dark));
    [-0.65, 0.65].forEach(x => { const r = box(0.07, 0.3, 0.07, grey); r.position.set(x, H / 2 + 0.06, 0.05); cal.add(r); });

    const now = new Date(), year = now.getFullYear(), month = now.getMonth(), today = now.getDate();
    const lang = document.documentElement.lang || undefined;
    const monthName = new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' }).format(now);
    const wd = [...Array(7)].map((_, i) => new Intl.DateTimeFormat(lang, { weekday: 'narrow' }).format(new Date(2023, 0, 1 + i)));
    const first = new Date(year, month, 1).getDay(), days = new Date(year, month + 1, 0).getDate();
    const headH = 84, rowH = 34, gridTop = headH + rowH + 6;
    const rows = Math.ceil((first + days) / 7), cellW = PW / 7, cellH = (PH - gridTop - 8) / rows;
    const cell = d => { const i = first + d - 1; return [(i % 7 + 0.5) * cellW, gridTop + (Math.floor(i / 7) + 0.5) * cellH]; };
    const classDays = [];
    for (let d = 1; d <= days; d++) { const w = (first + d - 1) % 7; if (w === 2 || w === 4 || w === 6) classDays.push(d); }

    const face = canvasPlane(PW, PH, W, H, (ctx, w, h) => {
      rrect(ctx, 0, 0, w, h, 18); ctx.fillStyle = '#f4f2ee'; ctx.fill();
      ctx.save(); ctx.clip();
      ctx.fillStyle = cssColor('accent'); ctx.fillRect(0, 0, w, headH);
      ctx.restore();
      ctx.fillStyle = '#ffffff'; ctx.font = `800 40px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(monthName, w / 2, headH / 2 + 2);
      ctx.fillStyle = '#7b7f88'; ctx.font = `800 24px ${FONT}`;
      wd.forEach((d, i) => ctx.fillText(d, (i + 0.5) * cellW, headH + rowH / 2 + 4));
      for (let d = 1; d <= days; d++) {
        const [x, y] = cell(d);
        if (classDays.includes(d)) {
          ctx.fillStyle = cssColor('accent', 0.78); ctx.beginPath(); ctx.arc(x, y, Math.min(cellW, cellH) * 0.4, 0, Math.PI * 2); ctx.fill();
        }
        if (d === today) {
          ctx.strokeStyle = cssColor('danger'); ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x, y, Math.min(cellW, cellH) * 0.4, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.fillStyle = d === today ? cssColor('danger') : '#23252b';
        ctx.font = `${d === today ? 800 : 700} 34px ${FONT}`;
        ctx.fillText(String(d), x, y + 1);
      }
    }, true);
    face.position.z = 0.035; cal.add(face);

    const toLocal = ([x, y]) => new THREE.Vector3((x / PW - 0.5) * W, (0.5 - y / PH) * H, 0.04);
    const glowM = basicTone('accent', { transparent: true, opacity: 0.55 });
    const glow = new THREE.Mesh(geo(new THREE.RingGeometry(0.075, 0.105, 36)), glowM);
    cal.add(glow);
    const card = canvasPlane(330, 80, 0.95, 0.23, (ctx, w, h) => {
      rrect(ctx, 0, 0, w, h, 16); ctx.fillStyle = '#16171c'; ctx.fill();
      ctx.fillStyle = cssColor('accent'); rrect(ctx, 0, 0, 10, h, 5); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `700 26px ${FONT}`; ctx.textBaseline = 'middle';
      ctx.fillText('♞ Group class', 26, h * 0.36);
      ctx.fillStyle = '#a1a1aa'; ctx.font = `600 20px ${FONT}`; ctx.fillText('5:00 PM · 8 students', 26, h * 0.72);
    }, true);
    cal.add(card);
    const cardPos = new THREE.Vector3();
    return t => {
      const step = t / 0.9, i = Math.floor(step) % classDays.length, k = smoother(clamp01((step % 1) * 2.5));
      const a = toLocal(cell(classDays[i])), b = toLocal(cell(classDays[(i + classDays.length - 1) % classDays.length]));
      glow.position.copy(a); glow.position.z = 0.045;
      glow.scale.setScalar(1 + Math.sin(t * 7) * 0.08);
      cardPos.lerpVectors(i ? b : a, a, k);
      card.position.set(Math.min(W / 2 - 0.45, Math.max(-W / 2 + 0.45, cardPos.x)), Math.min(H / 2 - 0.62, cardPos.y + 0.24), 0.28 + Math.sin(t * 3) * 0.02);
    };
  });

  // 7. Library -------------------------------------------------------------
  model(g => {
    const s = new THREE.Group(); s.position.y = 0.15; g.add(s);
    const W = 2.3, Hh = 2.0;
    [-W / 2, W / 2].forEach(x => { const p = box(0.08, Hh, 0.6, dark); p.position.x = x; s.add(p); });
    [-Hh / 2, 0, Hh / 2].forEach(y => { const p = box(W, 0.07, 0.6, dark); p.position.y = y; s.add(p); });
    const backP = box(W, Hh, 0.03, darker); backP.position.z = -0.28; s.add(backP);
    const roles = ['accent', 'success', 'warning', 'danger'];
    const slide = [];
    [0, 1].forEach(row => {
      let x = -W / 2 + 0.1, i = 0;
      while (x < W / 2 - 0.2) {
        const w = 0.14 + ((i * 7 + row * 3) % 4) * 0.03, h = 0.62 + ((i * 5 + row) % 3) * 0.1;
        const b = box(w, h, 0.46, tone(roles[(i + row * 2) % 4], [0.05, 0.4, 0.65][(i + row) % 3]));
        b.position.set(x + w / 2, (row ? 0.035 : -Hh / 2 + 0.035) + h / 2, 0);
        if ((i === 3 && row === 0) || (i === 8 && row === 1)) slide.push(b);
        s.add(b); x += w + 0.025; i++;
      }
    });
    return t => {
      slide.forEach((b, i) => { b.position.z = Math.max(0, Math.sin(t * 1.5 + i * Math.PI)) * 0.45; b.rotation.y = b.position.z * 0.25; });
    };
  });
};

export default function CoachFeatureStage() {
  return <FeatureStage3D features={FEATURES} build={buildCoach} label={tr("What you get")} />;
}

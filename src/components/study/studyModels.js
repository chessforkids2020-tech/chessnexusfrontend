// components/study/studyModels.js
//
// The 3D models of the Study page, one per section card (pages/study/
// StudyOverview.jsx draws them with mountMultiStage from
// components/three/stageKit.js):
//
//   study      an open book with a chess diagram, a page turning and a
//              knight floating above it
//   masters    a championship final on a stage: two players in suits at a
//              draped table under a spotlight finish with a back-rank mate;
//              the king tips over, the scoreboard turns to 1–0 and they
//              stand to shake hands (Coach Hub's "Activities" is a casual
//              game at a round table — this one is the big match)
//   endgames   king and pawn against king: the pawn marches, the king
//              escorts it, and it promotes to a queen
//   public     a stack of books with community study cards orbiting
//   mine       a folder; chapter cards rise out of it in turn
//   duel       two friends studying side by side at one desk, laptops, a book
//              and coffee; a shared study panel shows the position, each one's
//              answer appears as an arrow and a ✓ with their accuracy
//   books      a shelf; a book slides out with "Chapter 1 · Free for everyone"
//   repertoire a board plays 1.e4 e5 2.Nf3 while an opening tree grows beside
//              it (1.e4 → e5 / c5 / e6 → 2.Nf3), then "Saved" pops up
import { clamp01, smoother, easeOutBack } from '../three/stageKit';

export const MODEL_KEYS = ['study', 'masters', 'endgames', 'public', 'mine', 'duel', 'books', 'repertoire'];

// Adds one model per key of MODEL_KEYS, in that order.
export const buildStudy = ({
  THREE, model, geo, std, tone, basicTone, box, sphere, canvasPlane, rrect,
  FONT, GLYPH_FONT, piece, chessboard, cssColor, dark, darker, grey,
}) => {
  const paper = std({ color: 0xf3eee2, roughness: 0.85, metalness: 0 });
  const glyph = (ctx, ch, x, y, size, white) => {
    ctx.font = `${size}px ${GLYPH_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = white ? 3 : 1.5; ctx.strokeStyle = white ? '#222' : '#eee';
    ctx.strokeText(`${ch}\uFE0E`, x, y); ctx.fillStyle = white ? '#fafafa' : '#18181b'; ctx.fillText(`${ch}\uFE0E`, x, y);
  };
  // A small diagram: [glyph, white?, file 0-7, rank 0-7].
  const diagram = (ctx, w, list) => {
    const c = w / 8;
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      ctx.fillStyle = (f + r) % 2 ? cssColor('accent', 0.72) : cssColor('accent', 0.05, 0.25);
      ctx.fillRect(f * c, (7 - r) * c, c, c);
    }
    list.forEach(([ch, wh, f, r]) => glyph(ctx, ch, (f + 0.5) * c, (7.5 - r) * c + 2, c * 0.82, wh));
  };
  // A dark rounded card with a coloured edge, a title and a second line.
  const card = (title, sub, role = 'accent') => (ctx, w, h) => {
    rrect(ctx, 0, 0, w, h, 16); ctx.fillStyle = 'rgba(16,17,22,0.92)'; ctx.fill();
    ctx.fillStyle = cssColor(role); rrect(ctx, 0, 0, 10, h, 5); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `800 26px ${FONT}`; ctx.textBaseline = 'middle';
    ctx.fillText(title, 26, h * 0.36);
    ctx.fillStyle = '#a1a1aa'; ctx.font = `600 19px ${FONT}`; ctx.fillText(sub, 26, h * 0.72);
  };
  const burst = (role) => {
    const m = basicTone(role, { transparent: true });
    const r = new THREE.Mesh(geo(new THREE.TorusGeometry(0.3, 0.025, 8, 48)), m);
    return { r, m };
  };

  // 1. Study: an open book --------------------------------------------------
  model(g => {
    const b = new THREE.Group(); b.position.y = -0.45; b.rotation.x = 0.62; g.add(b);
    b.add(box(2.34, 0.06, 1.52, tone('accent', 0.05)));
    const left = box(1.1, 0.1, 1.42, paper); left.position.set(-0.57, 0.06, 0); left.rotation.z = 0.05; b.add(left);
    const right = box(1.1, 0.1, 1.42, paper); right.position.set(0.57, 0.06, 0); right.rotation.z = -0.05; b.add(right);

    const diag = canvasPlane(256, 256, 0.86, 0.86, (ctx, w) => diagram(ctx, w, [
      ['♔', true, 6, 0], ['♖', true, 3, 0], ['♙', true, 5, 1], ['♙', true, 6, 1], ['♘', true, 4, 3],
      ['♚', false, 6, 7], ['♜', false, 0, 7], ['♟', false, 5, 6], ['♟', false, 6, 6], ['♝', false, 3, 4],
    ]), true);
    diag.rotation.x = -Math.PI / 2; diag.position.set(0, 0.052, 0); left.add(diag);
    const text = canvasPlane(256, 320, 0.9, 1.12, (ctx, w, h) => {
      ctx.fillStyle = cssColor('accent', 0, 0.2); ctx.font = `800 22px ${FONT}`; ctx.textBaseline = 'top';
      ctx.fillText('CHAPTER 3', 8, 10);
      ctx.fillStyle = '#26272d'; ctx.font = `800 30px ${FONT}`; ctx.fillText('Weak squares', 8, 40);
      ctx.fillStyle = '#b9b3a6';
      for (let i = 0; i < 9; i++) ctx.fillRect(8, 98 + i * 24, (i % 3 === 2 ? 0.6 : 0.92) * (w - 16), 9);
      ctx.fillStyle = cssColor('success', 0, 0.1); rrect(ctx, 8, h - 46, 150, 34, 10); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `800 18px ${FONT}`; ctx.fillText('▶ Try it', 22, h - 38);
    }, true);
    text.rotation.x = -Math.PI / 2; text.position.set(0, 0.052, 0); right.add(text);

    // The turning page: hinged at the spine.
    const hinge = new THREE.Group(); hinge.position.set(0, 0.115, 0); b.add(hinge);
    const leaf = box(1.08, 0.012, 1.4, paper); leaf.position.x = 0.54; hinge.add(leaf);

    const knight = piece('n', true); knight.scale.setScalar(0.42); g.add(knight);
    const ringM = basicTone('accent', { transparent: true, opacity: 0.7 });
    const ring = new THREE.Mesh(geo(new THREE.TorusGeometry(0.26, 0.018, 8, 48)), ringM);
    ring.rotation.x = Math.PI / 2; g.add(ring);
    return t => {
      const k = smoother(clamp01(((t + 0.4) % 1.9) / 1.15));
      hinge.rotation.z = k * Math.PI * 0.96;
      leaf.visible = k < 0.99;
      knight.position.set(-0.55, 0.42 + Math.sin(t * 2.2) * 0.07, -0.05);
      knight.rotation.y = t * 1.2;
      ring.position.set(-0.55, 0.28 + Math.sin(t * 2.2) * 0.07, -0.05);
      ring.scale.setScalar(1 + Math.sin(t * 4) * 0.06);
    };
  });

  // 2. Masters Games: a championship final -------------------------------
  model(g => {
    const s = new THREE.Group(); s.rotation.y = 0.35; s.scale.setScalar(1.2); s.position.y = 0.17; g.add(s);

    // The table: a draped cloth with a gold-lettered front.
    const cloth = box(1.12, 0.71, 1.3, std({ color: 0x17181d, roughness: 0.95, metalness: 0 }));
    cloth.position.y = -0.505; s.add(cloth);
    const trim = box(1.14, 0.03, 1.32, tone('warning', 0.05, 0.15, { metalness: 0.8, roughness: 0.3 }));
    trim.position.y = -0.16; s.add(trim);
    const front = canvasPlane(320, 120, 1.0, 0.375, (ctx, w, h) => {
      ctx.fillStyle = cssColor('warning', 0.1); ctx.font = `900 46px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('MASTERS', w / 2, h * 0.45);
      ctx.fillRect(w * 0.2, h * 0.8, w * 0.6, 4);
    }, true);
    front.position.set(0, -0.42, 0.652); s.add(front);

    const bd = chessboard(0.11, 1.35);
    bd.g.position.set(0, -0.135, 0.12); bd.g.rotation.y = -Math.PI / 2;   // white on the left
    s.add(bd.g);
    bd.place('Kg1 Re1 Pf2 Pg2 Ph2 Pa2 kg8 bc8 pa7 pf7 pg7 ph7');
    const [{ p: blackKing }] = bd.line(['g8g8']);
    const GAME = bd.line(['h2h3', 'a7a6', 'e1e8']);                     // Re8# — back rank

    const clock = new THREE.Group(); clock.position.set(0, -0.08, -0.47); s.add(clock);
    clock.add(box(0.36, 0.14, 0.12, darker));
    const btns = [-1, 1].map(x => { const b = box(0.07, 0.04, 0.07, tone('warning', 0.2)); b.position.set(x * 0.1, 0.09, 0); clock.add(b); return b; });

    // The players: suit, shirt, tie, on high-backed chairs.
    const skins = [std({ color: 0xe0b08c, roughness: 0.7, metalness: 0 }), std({ color: 0x9a6644, roughness: 0.7, metalness: 0 })];
    const hairs = [std({ color: 0x2a1c12, roughness: 0.8, metalness: 0 }), std({ color: 0x9aa0a8, roughness: 0.8, metalness: 0 })];
    const shirt = std({ color: 0xf4f4f5, roughness: 0.6, metalness: 0 });
    const armGeo = geo(new THREE.CylinderGeometry(0.048, 0.04, 0.43, 12)); armGeo.translate(0, -0.215, 0);
    const player = (suitHex, tieRole, j, side) => {
      const p = new THREE.Group(); p.position.x = side * 0.76; if (side > 0) p.rotation.y = Math.PI; s.add(p);
      const suit = std({ color: suitHex, roughness: 0.75, metalness: 0.05 });
      const seat = box(0.42, 0.06, 0.44, darker); seat.position.set(-0.04, -0.42, 0); p.add(seat);
      const back = box(0.06, 0.72, 0.44, darker); back.position.set(-0.25, -0.06, 0); p.add(back);
      const leg = box(0.08, 0.44, 0.08, darker); leg.position.set(-0.04, -0.66, 0); p.add(leg);
      const body = new THREE.Group(); p.add(body);
      const torso = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.17, 0.23, 0.6, 20)), suit); torso.position.y = -0.08; body.add(torso);
      // A white collar and a slim tie lying flat on the jacket.
      const collar = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.1, 0.13, 0.07, 20)), shirt); collar.position.y = 0.23; body.add(collar);
      const tie = box(0.01, 0.24, 0.035, tone(tieRole)); tie.position.set(0.183, 0.07, 0); tie.rotation.z = -0.1; body.add(tie);
      const head = sphere(0.16, skins[j]); head.position.y = 0.38; body.add(head);
      const hair = sphere(0.166, hairs[j]); hair.position.set(-0.025, 0.43, 0); hair.scale.set(1, 0.68, 1); body.add(hair);
      const arms = [-1, 1].map(zs => {
        const pivot = new THREE.Group(); pivot.position.set(0.02, 0.16, zs * 0.215); body.add(pivot);
        pivot.add(new THREE.Mesh(armGeo, suit));
        const hand = sphere(0.052, skins[j]); hand.position.y = -0.44; pivot.add(hand);
        pivot.rotation.z = 0.12; return pivot;
      });
      // The arm on the camera's side moves the pieces and shakes hands.
      return { body, head, arm: arms[side < 0 ? 1 : 0], rest: arms[side < 0 ? 0 : 1] };
    };
    const players = [player(0x1f2b47, 'warning', 0, -1), player(0x2c2c31, 'danger', 1, 1)];

    // The scoreboard behind, and a spotlight on the table.
    const board = (score) => canvasPlane(400, 176, 1.0, 0.44, (ctx, w, h) => {
      rrect(ctx, 0, 0, w, h, 22); ctx.fillStyle = 'rgba(12,13,17,0.94)'; ctx.fill();
      ctx.strokeStyle = cssColor('warning', 0, 0.2); ctx.lineWidth = 4; rrect(ctx, 2, 2, w - 4, h - 4, 20); ctx.stroke();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = cssColor('warning'); ctx.font = `800 30px ${FONT}`; ctx.fillText('FINAL', w / 2, 38);
      ctx.fillStyle = '#fff'; ctx.font = `900 92px ${FONT}`; ctx.fillText(score, w / 2, h * 0.64);
    }, true);
    const live = board('½ – ½'), won = board('1 – 0');
    [live, won].forEach(b => { b.position.set(0, 0.78, -0.95); s.add(b); });
    const { r: ring, m: ringM } = burst('warning'); ring.position.set(0, 0.74, -0.9); s.add(ring);
    const cone = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.12, 0.9, 2.2, 40, 1, true)),
      basicTone('warning', { transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide }));
    cone.position.y = 0.95; s.add(cone);

    const N = GAME.length, START = 0.4, STEP = 0.85;
    return t => {
      const u = Math.min(N, Math.max(0, t - START) / STEP);
      bd.play(GAME, u, 0.1);
      const i = Math.min(N - 1, Math.floor(u)), k = u >= N ? 1 : u - i;
      const after = t - START - N * STEP;                      // seconds since mate
      const tip = smoother(clamp01((after - 0.2) / 0.5));
      blackKing.rotation.x = tip * 1.4;
      blackKing.position.y = 0.0066 + tip * 0.03;
      const shake = smoother(clamp01((after - 0.8) / 0.7));    // stand up, lean in, shake
      players.forEach((pl, j) => {
        const moving = after < 0 && i % 2 === j;
        const reach = moving ? Math.sin(clamp01((k - 0.1) / 0.8) * Math.PI) : 0;
        pl.body.position.set(shake * 0.1, shake * 0.16, 0);
        pl.body.rotation.z = -reach * 0.15 - shake * 0.5;
        pl.arm.rotation.z = 0.12 + reach * 1.45 + shake * (Math.PI / 2 + 0.15 - 0.12)
          + (shake > 0.99 ? Math.sin(t * 9) * 0.07 : 0);
        pl.arm.scale.y = 1 + shake * 0.18;
        // Black thinks while waiting: head bowed over the board.
        pl.head.rotation.z = j === 1 && after < 0 ? -0.25 : 0;
        pl.head.position.y = 0.38 + (after < 0 && i % 2 !== j ? Math.sin(t * 2 + j) * 0.012 : 0);
      });
      btns.forEach((b, j) => { b.position.y = after < 0 && i % 2 === j && k > 0.8 ? 0.065 : 0.09; });
      const done = after > 0.45;
      live.visible = !done; won.visible = done;
      const bk = clamp01((after - 0.45) / 0.9);
      ring.visible = bk > 0 && bk < 1; ring.scale.setScalar(1 + bk * 3); ringM.opacity = 1 - bk;
    };
  });

  // 3. Endgames: king and pawn, promotion -----------------------------------
  model(g => {
    const bd = chessboard(0.25, 1.35);
    bd.place('Kd6 Pe5 kd8');
    const LINE = bd.line(['e5e6', 'd8e8', 'e6e7', 'e8f7', 'd6d7', 'e7e8']);
    bd.g.position.set(0, -0.62, 0.1); bd.g.rotation.set(0.3, 0, 0);
    g.add(bd.g);
    const last = LINE[LINE.length - 1];
    const queen = piece('q', true); queen.scale.setScalar(0.25 * 1.35); queen.position.copy(last.to); bd.g.add(queen);
    const { r: ring, m: ringM } = burst('warning'); ring.rotation.x = Math.PI / 2; bd.g.add(ring);
    const tag = canvasPlane(300, 76, 1.1, 0.28, card('Promotion!', 'e8 = Queen', 'warning'), true);
    tag.position.set(0.7, 1.1, 0.3); g.add(tag);
    const N = LINE.length, START = 0.5, SPEED = 1.9;
    return t => {
      const u = Math.min(N, Math.max(0, t - START) * SPEED);
      bd.play(LINE, u, 0.3);
      const after = Math.max(0, t - START) * SPEED - N;      // moves since the last one landed
      const promoted = after > 0.15;
      last.p.visible = !promoted; queen.visible = promoted;
      queen.position.y = last.to.y + (promoted ? Math.sin(clamp01(after - 0.15) * Math.PI) * 0.25 : 0);
      queen.rotation.y = promoted ? after * 2 : 0;
      const bk = promoted ? clamp01((after - 0.15) * 0.9) : 0;
      ring.visible = bk > 0 && bk < 1;
      ring.position.set(last.to.x, last.to.y + 0.25, last.to.z);
      ring.scale.setScalar(1 + bk * 2); ringM.opacity = 1 - bk;
      tag.visible = promoted;
      tag.scale.setScalar(Math.max(0.001, easeOutBack(clamp01((after - 0.2) * 1.6))));
    };
  });

  // 4. Public Studies: books and orbiting study cards ------------------------
  model(g => {
    const stack = new THREE.Group(); stack.position.y = -0.86; g.add(stack);
    [['accent', 0.1, 1.3, 0.05], ['success', 0.2, 1.2, -0.12], ['warning', 0.15, 1.1, 0.18]].forEach(([role, mix, w, rot], i) => {
      const bk = box(w, 0.22, 0.85, tone(role, mix)); bk.position.y = 0.11 + i * 0.23; bk.rotation.y = rot; stack.add(bk);
      const pg = box(w - 0.06, 0.18, 0.8, paper); pg.position.set(0.03, 0.11 + i * 0.23, 0); pg.rotation.y = rot; stack.add(pg);
    });
    const CARDS = [
      ['Italian Game', '6 chapters · ♥ 128', 'accent'],
      ['Rook endings', '4 chapters · ♥ 96', 'success'],
      ['Pins & forks', '8 chapters · ♥ 211', 'warning'],
    ];
    const cards = CARDS.map(([a, b, role]) => {
      const c = canvasPlane(330, 80, 1.05, 0.26, card(a, b, role), true); g.add(c); return c;
    });
    return t => {
      cards.forEach((c, i) => {
        const a = t * 0.7 + (i / cards.length) * Math.PI * 2;
        c.position.set(Math.sin(a) * 1.05, 0.25 + i * 0.32 + Math.sin(t * 2 + i) * 0.04, Math.cos(a) * 0.7);
        c.rotation.y = Math.sin(a) * 0.5;
        c.renderOrder = Math.cos(a) > 0 ? 2 : 1;
      });
    };
  });

  // 5. My Studies: a folder with chapter cards rising out --------------------
  model(g => {
    const f = new THREE.Group(); f.position.set(0, -0.86, 0); f.rotation.x = -0.05; g.add(f);
    const back = box(1.9, 1.35, 0.06, tone('accent', 0.15)); back.position.set(0, 0.68, -0.12); f.add(back);
    const tab = box(0.6, 0.18, 0.06, tone('accent', 0.15)); tab.position.set(-0.6, 1.42, -0.12); f.add(tab);
    const CH = [
      ['Chapter 1', 'Opening traps', [['♕', true, 7, 4], ['♚', false, 4, 7], ['♟', false, 5, 6]]],
      ['Chapter 2', 'Knight forks', [['♘', true, 2, 6], ['♚', false, 4, 7], ['♛', false, 0, 7]]],
      ['Chapter 3', 'Back rank', [['♖', true, 3, 7], ['♚', false, 6, 7], ['♟', false, 6, 6]]],
    ];
    const cards = CH.map(([title, sub, pcs], i) => {
      const c = canvasPlane(300, 360, 0.6, 0.72, (ctx, w, h) => {
        rrect(ctx, 0, 0, w, h, 16); ctx.fillStyle = '#f6f3ec'; ctx.fill();
        ctx.save(); ctx.translate(20, 20); diagram(ctx, w - 40, pcs); ctx.restore();
        ctx.fillStyle = cssColor('accent', 0, 0.2); ctx.font = `800 22px ${FONT}`; ctx.textBaseline = 'middle';
        ctx.fillText(title.toUpperCase(), 20, w + 8);
        ctx.fillStyle = '#26272d'; ctx.font = `800 28px ${FONT}`; ctx.fillText(sub, 20, w + 40);
      }, true);
      c.position.set(-0.62 + i * 0.62, 0.62, -0.06 + i * 0.01); f.add(c); return c;
    });
    const front = box(1.9, 0.95, 0.06, tone('accent', 0, 0.12)); front.position.set(0, 0.47, 0.08); front.rotation.x = -0.12; f.add(front);
    const label = canvasPlane(300, 64, 1.0, 0.21, (ctx, w, h) => {
      ctx.fillStyle = '#fff'; ctx.font = `800 30px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('My Studies', w / 2, h / 2 + 1);
    });
    label.position.set(0, 0.48, 0.115); label.rotation.x = -0.12; f.add(label);
    return t => {
      const cyc = (t * 0.9) % CH.length, on = Math.floor(cyc), k = cyc - on;
      cards.forEach((c, i) => {
        const up = i === on ? Math.sin(clamp01(k * 1.15) * Math.PI) : 0;
        c.position.y = 0.62 + smoother(up) * 0.75;
        c.position.z = -0.06 + i * 0.01 + up * 0.12;
        c.rotation.z = (i - 1) * 0.06 * (1 - up);
      });
    };
  });

  // 6. Study Duel: two knights face off --------------------------------------
  model(g => {
    const paper = std({ color: 0xf3eee2, roughness: 0.85, metalness: 0 });
    // The desk, facing us; the friends sit behind it.
    const desk = box(2.1, 0.05, 0.6, dark); desk.position.set(0, -0.085, 0.12); g.add(desk);
    [-1, 1].forEach(x => { const l = box(0.06, 0.75, 0.5, darker); l.position.set(x * 0.98, -0.48, 0.12); g.add(l); });
    // An open book between them.
    const book = new THREE.Group(); book.position.set(0, -0.055, 0.2); book.rotation.x = 0.15; g.add(book);
    [-1, 1].forEach(x => {
      const pg = box(0.2, 0.02, 0.26, paper); pg.position.x = x * 0.105; pg.rotation.z = -x * 0.06; book.add(pg);
    });
    const bookDiag = canvasPlane(128, 128, 0.17, 0.17, (ctx, w) => diagram(ctx, w, [['♔', true, 6, 0], ['♚', false, 6, 7], ['♖', true, 0, 0]]), true);
    bookDiag.rotation.x = -Math.PI / 2; bookDiag.position.set(-0.105, 0.012, 0); book.add(bookDiag);

    const skins = [std({ color: 0xe0b08c, roughness: 0.7, metalness: 0 }), std({ color: 0x8d5a3b, roughness: 0.7, metalness: 0 })];
    const hairs = [std({ color: 0x2a1c12, roughness: 0.8, metalness: 0 }), std({ color: 0x111111, roughness: 0.8, metalness: 0 })];
    const eyeM = std({ color: 0x18181b, roughness: 0.5, metalness: 0 });
    const armGeo = geo(new THREE.CylinderGeometry(0.048, 0.04, 0.43, 12)); armGeo.translate(0, -0.215, 0);
    const friend = (role, j, side) => {
      const f = new THREE.Group(); f.position.set(side * 0.55, 0, -0.3); g.add(f);
      const seat = box(0.44, 0.06, 0.42, darker); seat.position.y = -0.42; f.add(seat);
      const back = box(0.44, 0.45, 0.06, darker); back.position.set(0, -0.2, -0.24); f.add(back);
      const torso = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.17, 0.23, 0.6, 20)), tone(role, 0.2)); torso.position.y = -0.08; f.add(torso);
      const hood = new THREE.Mesh(geo(new THREE.TorusGeometry(0.13, 0.04, 8, 20)), tone(role, 0.05)); hood.rotation.x = Math.PI / 2; hood.position.y = 0.22; f.add(hood);
      const head = new THREE.Group(); head.position.y = 0.38; f.add(head);
      head.add(sphere(0.16, skins[j]));
      const hair = sphere(0.166, hairs[j]); hair.position.set(0, 0.05, -0.025); hair.scale.set(1, 0.7, 1); head.add(hair);
      [-1, 1].forEach(x => { const e = sphere(0.018, eyeM); e.position.set(x * 0.055, 0.0, 0.148); head.add(e); });
      const arms = [-1, 1].map(x => {
        const pivot = new THREE.Group(); pivot.position.set(x * 0.2, 0.14, 0.02); f.add(pivot);
        pivot.add(new THREE.Mesh(armGeo, tone(role, 0.2)));
        const hand = sphere(0.05, skins[j]); hand.position.y = -0.44; pivot.add(hand);
        pivot.rotation.set(-1.15, 0, x * 0.25); return pivot;
      });
      // Laptop: keyboard towards them, the lid's back towards us with a glowing logo.
      const lap = new THREE.Group(); lap.position.set(0, -0.055, 0.4); f.add(lap);
      lap.add(box(0.38, 0.018, 0.25, grey));
      const lid = new THREE.Group(); lid.position.set(0, 0.01, 0.12); lid.rotation.x = -0.22; lap.add(lid);
      const lidM = box(0.38, 0.25, 0.012, grey); lidM.position.y = 0.125; lid.add(lidM);
      const logo = new THREE.Mesh(geo(new THREE.CircleGeometry(0.03, 20)), basicTone(role)); logo.position.set(0, 0.13, 0.007); lid.add(logo);
      // Coffee.
      const mug = new THREE.Group(); mug.position.set(side * 0.38, -0.06, 0.45); f.add(mug);
      const cup = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 16)), tone(role, 0.45)); cup.position.y = 0.05; mug.add(cup);
      const handle = new THREE.Mesh(geo(new THREE.TorusGeometry(0.028, 0.009, 6, 14)), tone(role, 0.45)); handle.position.set(side * 0.05, 0.05, 0); mug.add(handle);
      // Their answer: ✓ and accuracy, beside them.
      const badge = canvasPlane(200, 84, 0.5, 0.21, (ctx, w, h) => {
        rrect(ctx, 0, 0, w, h, 42); ctx.fillStyle = cssColor(role, 0, 0.1); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(26, 44); ctx.lineTo(40, 58); ctx.lineTo(64, 28); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = `900 40px ${FONT}`; ctx.textBaseline = 'middle'; ctx.fillText(j ? '86%' : '92%', 82, 45);
      }, true);
      badge.position.set(side * 1.12, 0.45, -0.3); g.add(badge);
      return { head, arms, badge };
    };
    const friends = [friend('success', 0, -1), friend('danger', 1, 1)];

    // The shared study: one position, both answers drawn on it.
    const D = 150, DX = 85, DY = 70;      // diagram size and place on the panel
    const sqC = (f, r) => [DX + (f + 0.5) * D / 8, DY + (7.5 - r) * D / 8];
    const PW = 320, PH = 236;
    const panel = canvasPlane(PW, PH, 1.1, 0.81, (ctx, w, h) => {
      rrect(ctx, 0, 0, w, h, 22); ctx.fillStyle = 'rgba(14,15,20,0.94)'; ctx.fill();
      ctx.strokeStyle = cssColor('accent', 0, 0.2); ctx.lineWidth = 4; rrect(ctx, 2, 2, w - 4, h - 4, 20); ctx.stroke();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = cssColor('accent'); ctx.font = `800 17px ${FONT}`; ctx.fillText('STUDYING TOGETHER', w / 2, 24);
      ctx.fillStyle = '#fff'; ctx.font = `800 22px ${FONT}`; ctx.fillText('Find the best move', w / 2, 50);
      ctx.save(); ctx.translate(DX, DY);
      diagram(ctx, D, [['♔', true, 6, 0], ['♕', true, 3, 0], ['♗', true, 2, 3], ['♘', true, 5, 2], ['♙', true, 4, 3],
        ['♚', false, 6, 7], ['♟', false, 5, 6], ['♟', false, 6, 6], ['♟', false, 7, 6], ['♞', false, 5, 5], ['♛', false, 3, 7]]);
      ctx.restore();
    }, true);
    panel.position.set(0, 0.98, -0.75); g.add(panel);
    const arrow = (role, from, to) => {
      const a = canvasPlane(PW, PH, 1.1, 0.81, ctx => {
        const [x1, y1] = sqC(...from), [x2, y2] = sqC(...to), ang = Math.atan2(y2 - y1, x2 - x1);
        ctx.strokeStyle = ctx.fillStyle = cssColor(role); ctx.globalAlpha = 0.9; ctx.lineWidth = 7; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2 - Math.cos(ang) * 12, y2 - Math.sin(ang) * 12); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - Math.cos(ang - 0.5) * 20, y2 - Math.sin(ang - 0.5) * 20);
        ctx.lineTo(x2 - Math.cos(ang + 0.5) * 20, y2 - Math.sin(ang + 0.5) * 20); ctx.fill();
      }, true);
      a.position.set(0, 0.98, -0.745); g.add(a); return a;
    };
    const arrows = [arrow('success', [2, 3], [5, 6]), arrow('danger', [5, 2], [6, 4])];   // Bxf7+ and Ng5

    return t => {
      const pop = k => Math.max(0.001, easeOutBack(clamp01(k)));
      const talk = (a, b) => smoother(clamp01((t - a) / 0.35)) * (1 - smoother(clamp01((t - b) / 0.35)));
      const chat = Math.max(talk(1.0, 1.8), talk(3.9, 5.2));       // turn to each other
      friends.forEach((fr, i) => {
        const typing = t < 4 && chat < 0.2;
        fr.arms.forEach((a, k) => { a.rotation.x = -1.15 + (typing ? Math.sin(t * 15 + k * 2 + i) * 0.05 : 0); });
        fr.head.rotation.y = chat * (i ? -0.65 : 0.65);
        fr.head.rotation.x = (1 - chat) * 0.22 + (t > 3.9 ? Math.max(0, Math.sin(t * 6)) * 0.12 * chat : 0);
        const at = 2.2 + i * 0.7;                                   // when each answers
        arrows[i].visible = t > at;
        fr.badge.visible = t > at + 0.15;
        fr.badge.scale.setScalar(pop((t - at - 0.15) * 2.4));
      });
    };
  });

  // 7. Books: a shelf; a book slides out, opens and shows "Chapter 1 · Free"
  model(g => {
    const s = new THREE.Group(); s.position.y = -0.86; g.add(s);
    const shelf = box(2.3, 0.08, 0.7, dark); shelf.position.y = 0.04; s.add(shelf);
    const roles = ['accent', 'success', 'warning', 'danger', 'accent', 'success', 'warning'];
    const books = roles.map((role, i) => {
      const h = 0.95 + ((i * 5) % 3) * 0.12, w = 0.2 + ((i * 3) % 2) * 0.05;
      const bk = box(w, h, 0.62, tone(role, [0.05, 0.35, 0.6][i % 3]));
      bk.position.set(-0.95 + i * 0.31, 0.08 + h / 2, 0); s.add(bk);
      return bk;
    });
    const hero = books[3];
    const tag = canvasPlane(300, 80, 1.0, 0.27, card('Chapter 1', 'Free for everyone', 'success'), true);
    tag.position.set(0.15, 1.55, 0.45); g.add(tag);
    return t => {
      const k = smoother(clamp01((t % 3.2) / 0.9)) * (1 - smoother(clamp01(((t % 3.2) - 2.3) / 0.8)));
      hero.position.z = k * 0.55;
      hero.position.y = 0.08 + hero.geometry.parameters.height / 2 + k * 0.25;
      hero.rotation.y = k * 0.6;
      tag.visible = k > 0.6;
      tag.scale.setScalar(Math.max(0.001, easeOutBack(clamp01((k - 0.6) / 0.4))));
    };
  });

  // 8. Opening Repertoire: a board and the tree it builds ------------------
  model(g => {
    const bd = chessboard(0.15, 1.35);
    bd.place('Ra1 Nb1 Bc1 Qd1 Ke1 Bf1 Ng1 Rh1 Pa2 Pb2 Pc2 Pd2 Pe2 Pf2 Pg2 Ph2 ra8 nb8 bc8 qd8 ke8 bf8 ng8 rh8 pa7 pb7 pc7 pd7 pe7 pf7 pg7 ph7');
    const LINE = bd.line(['e2e4', 'e7e5', 'g1f3']);
    bd.g.position.set(0, -0.68, 0.35); bd.g.rotation.set(0.42, 0, 0); g.add(bd.g);

    // The tree: [title, sub, role, x, y, parent index, appears at t].
    const NODES = [
      ['1.e4', 'Main line', 'success', 0, 1.2, -1, 0.5],
      ['1…e5', 'Open game', 'accent', -0.58, 0.78, 0, 1.3],
      ['1…c5', 'Sicilian', 'warning', 0, 0.78, 0, 1.5],
      ['1…e6', 'French', 'danger', 0.58, 0.78, 0, 1.7],
      ['2.Nf3', 'Your move', 'success', -0.58, 0.36, 1, 2.4],
    ];
    const lineM = basicTone('accent', { transparent: true, opacity: 0.8 });
    const nodes = NODES.map(([title, sub, role, x, y, parent, at]) => {
      const n = canvasPlane(240, 76, 0.54, 0.171, card(title, sub, role), true);
      n.position.set(x, y, 0.2); g.add(n);
      let link = null;
      if (parent >= 0) {
        const [, , , px, py] = NODES[parent];
        const x1 = px, y1 = py - 0.09, x2 = x, y2 = y + 0.09;
        const len = Math.hypot(x2 - x1, y2 - y1);
        const lg = geo(new THREE.BoxGeometry(len, 0.014, 0.014)); lg.translate(len / 2, 0, 0);
        link = new THREE.Mesh(lg, lineM);
        link.position.set(x1, y1, 0.18); link.rotation.z = Math.atan2(y2 - y1, x2 - x1); g.add(link);
      }
      return { n, link, at };
    });
    const saved = canvasPlane(300, 76, 0.72, 0.182, card('★ Saved', 'My repertoire', 'warning'), true);
    saved.position.set(0.5, 0.36, 0.3); g.add(saved);

    return t => {
      bd.play(LINE, Math.min(LINE.length, Math.max(0, t - 0.4) / 0.85), 0.12);
      nodes.forEach(({ n, link, at }) => {
        const k = clamp01((t - at) * 2.6);
        n.visible = k > 0; n.scale.setScalar(Math.max(0.001, easeOutBack(k)));
        if (link) { link.visible = t > at - 0.3; link.scale.x = Math.max(0.001, smoother(clamp01((t - at + 0.3) * 3.3))); }
      });
      const ks = clamp01((t - 3.1) * 2.2);
      saved.visible = ks > 0;
      saved.scale.setScalar(Math.max(0.001, easeOutBack(ks)));
      saved.position.y = 0.36 + Math.sin(t * 2.4) * 0.02;
    };
  });
};

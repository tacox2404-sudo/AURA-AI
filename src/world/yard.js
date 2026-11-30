// SPORTS YARD (owned by World): outdoor games next to the house, left of the Game Den.
//
//   🏀 Basketball half-court: walk to the free-throw line and Hoops opens (an Activities game).
//   ⚽ Football pitch (NEW, played right here in 3D): 5 penalties against a goalkeeper. A target slides
//      along the goal; tap Shoot when it's where you want. The keeper dives… Goals count.
//   ⛳ Mini golf (NEW, 3D): one hole with a windmill. Tap to fix the aim, tap to fix the power; fewest putts wins.
//   🎳 Bowling (NEW, 3D): 3 frames of 2 rolls. Tap to fix where you roll; knock the pins down.
//   🤸 Trampoline: walk onto it and bounce.
// Best scores are saved for the house (backend state 'yard:best') and shown on a sign at each game.
// Games give points (points:award). Everything here is drawn in building coordinates; walking uses
// the outside walk grid (building.js).

import * as THREE from 'three';

const mats = new Map();
const mat = (c, o = {}) => { const k = c + JSON.stringify(o); if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, flatShading: true, ...o })); return mats.get(k); };
const box = (g, w, h, d, c, x, y, z, o) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, o)); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
const cyl = (g, r, h, c, x, y, z, seg = 12) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat(c)); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
const ball = (r, c) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat(c)); m.castShadow = true; return m; };

function sign(text, w = 4.2) {
  const cv = document.createElement('canvas'); cv.width = 384; cv.height = 72;
  const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  sp.scale.set(w, w * 0.19, 1);
  sp.userData.set = (t) => {
    g.clearRect(0, 0, 384, 72); g.font = 'bold 28px system-ui, sans-serif';
    const label = t.length > 26 ? t.slice(0, 25) + '…' : t; const tw = Math.min(376, g.measureText(label).width + 30);
    g.fillStyle = 'rgba(42,34,64,.88)'; g.beginPath(); g.roundRect((384 - tw) / 2, 8, tw, 52, 16); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, 192, 35); tex.needsUpdate = true;
  };
  sp.userData.set(text);
  return sp;
}

/** Where everything goes, from the layout (building coordinates). */
export function yardPlan(layout) {
  const { x0, x1 } = layout.out.yard; const zL = layout.out.street.z - 6; // the bowling lane row
  const depth = Math.min(8.5, zL - 1.4);
  const hoops = { x0: x1 - 8, x1, z0: 0, z1: depth };
  const foot = { x0: x1 - 21, x1: x1 - 9, z0: 0, z1: depth };
  const golf = { x0, x1: x1 - 22, z0: 0.5, z1: Math.min(7, depth) };
  const bowl = { x0: x1 - 21, x1: x1 - 9, z: zL };
  const tramp = { x: x1 - 4, z: zL };
  return { hoops, foot, golf, bowl, tramp };
}

/** Cells the outside walk grid must avoid (poles, goals, the windmill, the bowling lane). */
export function yardBlockers(layout, block) {
  const P = yardPlan(layout);
  const hx = (P.hoops.x0 + P.hoops.x1) / 2;
  block(hx - 0.4, -0.2, hx + 0.4, 0.8);                                               // hoop pole
  const gz = (P.foot.z0 + P.foot.z1) / 2;
  block(P.foot.x0, gz - 2.2, P.foot.x0 + 0.9, gz + 2.2);                              // goal (left)
  block(P.foot.x1 - 0.9, gz - 2.2, P.foot.x1, gz + 2.2);                              // goal (right)
  const wx = (P.golf.x0 + P.golf.x1) / 2, wz = (P.golf.z0 + P.golf.z1) / 2;
  block(wx - 0.7, wz - 0.7, wx + 0.7, wz + 0.7);                                      // windmill
  block(P.bowl.x0 - 0.3, P.bowl.z - 0.75, P.bowl.x1, P.bowl.z + 0.75);                 // bowling lane
}

export function createYard(ctx, host, world) {
  const { ui, bus, store, backend } = ctx; const { h } = ui;
  let group = null; let P = null; const spots = []; const signs = {};
  let best = {};          // { football: { score, name }, golf: { strokes, name }, bowling: { score, name } }
  let game = null;        // the game being played right now
  let tramp = null;       // { t } bouncing

  // ---------- drawing the yard ----------
  function build(layout) {
    if (group) world.scene.remove(group);
    group = new THREE.Group(); spots.length = 0;
    P = yardPlan(layout);
    // a fenced sports ground: lighter grass, a low white fence round it
    box(group, P.hoops.x1 - P.golf.x0 + 1, 0.02, P.bowl.z + 1.4, '#9fd58a', (P.golf.x0 + P.hoops.x1) / 2, -0.2, (P.bowl.z + 1.4) / 2 - 0.3).castShadow = false;
    buildHoops(); buildFootball(); buildGolf(); buildBowling(); buildTrampoline();
    group.traverse((o) => { if (o.userData.yard === undefined) o.userData.yard = null; });
    world.scene.add(group);
    loadBest();
  }
  const label = (key, text, x, y, z) => { const s = sign(text); s.position.set(x, y, z); group.add(s); signs[key] = s; return s; };
  const tag = (obj, id) => obj.traverse((o) => { o.userData.yard = id; });

  function buildHoops() {
    const c = P.hoops, cx = (c.x0 + c.x1) / 2;
    const g = new THREE.Group();
    box(g, c.x1 - c.x0, 0.03, c.z1 - c.z0, '#c86b3c', cx, -0.18, (c.z0 + c.z1) / 2).castShadow = false;
    // lines: the key and the three-point arc
    box(g, 3.6, 0.01, 0.06, '#fff', cx, -0.16, 4.6); box(g, 0.06, 0.01, 4.2, '#fff', cx - 1.8, -0.16, 2.5); box(g, 0.06, 0.01, 4.2, '#fff', cx + 1.8, -0.16, 2.5);
    const arc = new THREE.Mesh(new THREE.RingGeometry(3.6, 3.68, 40, 1, Math.PI, Math.PI), mat('#fff')); arc.rotation.x = -Math.PI / 2; arc.position.set(cx, -0.155, 0.8); g.add(arc);
    // pole, backboard, rim, net
    cyl(g, 0.08, 3.2, '#4a4a55', cx, 1.4, 0.2, 8);
    box(g, 1.6, 1.0, 0.06, '#ffffff', cx, 3.0, 0.45); box(g, 0.5, 0.4, 0.07, '#e74c3c', cx, 2.85, 0.47).material = mat('#ffffff', { emissive: '#000' });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.02, 6, 16), mat('#e8590c')); rim.rotation.x = Math.PI / 2; rim.position.set(cx, 2.7, 0.75); g.add(rim);
    const net = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.14, 0.35, 10, 1, true), new THREE.MeshStandardMaterial({ color: '#fff', wireframe: true })); net.position.set(cx, 2.52, 0.75); g.add(net);
    const b = ball(0.12, '#e8590c'); b.position.set(cx + 0.6, -0.05, 5.3); g.add(b);
    tag(g, 'hoops'); group.add(g);
    label('hoops', '🏀 Basketball · tap to play', cx, 3.9, 0.6);
    spots.push({ id: 'hoops', stand: new THREE.Vector3(cx, 0, 5.4), face: new THREE.Vector3(cx, 0, 0.75) });
  }

  function goal(g, x, zc, dir) { // dir +1: opens to +x
    const white = '#f4f4f4';
    for (const s of [-1, 1]) cyl(g, 0.05, 1.8, white, x, 0.7, zc + s * 1.8, 8);
    const bar = box(g, 0.08, 0.08, 3.68, white, x, 1.6, zc);
    void bar;
    const net = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.8, 3.6), new THREE.MeshStandardMaterial({ color: '#fff', wireframe: true, transparent: true, opacity: 0.6 }));
    net.position.set(x - dir * 0.45, 0.7, zc); g.add(net);
  }
  function buildFootball() {
    const f = P.foot, cx = (f.x0 + f.x1) / 2, zc = (f.z0 + f.z1) / 2;
    const g = new THREE.Group();
    for (let i = 0; i < 6; i++) box(g, (f.x1 - f.x0) / 6, 0.02, f.z1 - f.z0, i % 2 ? '#5fae4f' : '#6cbf5a', f.x0 + (i + 0.5) * (f.x1 - f.x0) / 6, -0.17, zc).castShadow = false;
    for (const [w, d, x, z] of [[f.x1 - f.x0, 0.06, cx, f.z0 + 0.05], [f.x1 - f.x0, 0.06, cx, f.z1 - 0.05], [0.06, f.z1 - f.z0, f.x0 + 0.05, zc], [0.06, f.z1 - f.z0, f.x1 - 0.05, zc], [0.06, f.z1 - f.z0, cx, zc]]) box(g, w, 0.01, d, '#fff', x, -0.15, z);
    const circle = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.27, 32), mat('#fff')); circle.rotation.x = -Math.PI / 2; circle.position.set(cx, -0.145, zc); g.add(circle);
    box(g, 2.2, 0.01, 0.06, '#fff', f.x0 + 2.2, -0.15, zc - 2.6); box(g, 2.2, 0.01, 0.06, '#fff', f.x0 + 2.2, -0.15, zc + 2.6); box(g, 0.06, 0.01, 5.2, '#fff', f.x0 + 3.3, -0.15, zc);
    goal(g, f.x0 + 0.4, zc, 1); goal(g, f.x1 - 0.4, zc, -1);
    const b = ball(0.13, '#ffffff'); b.position.set(f.x0 + 5.2, -0.04, zc); g.add(b); g.userData.ball = b;
    tag(g, 'football'); group.add(g);
    label('football', '⚽ Penalties · tap to play', f.x0 + 4, 2.7, zc - 2.6);
    spots.push({ id: 'football', stand: new THREE.Vector3(f.x0 + 6.4, 0, zc), face: new THREE.Vector3(f.x0, 0, zc), ball: b, goalX: f.x0 + 0.4, zc });
  }

  function buildGolf() {
    const c = P.golf, cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2;
    const g = new THREE.Group();
    box(g, c.x1 - c.x0, 0.06, c.z1 - c.z0, '#3fa34d', cx, -0.15, cz).castShadow = false;
    for (const [w, d, x, z] of [[c.x1 - c.x0 + 0.2, 0.12, cx, c.z0], [c.x1 - c.x0 + 0.2, 0.12, cx, c.z1], [0.12, c.z1 - c.z0, c.x0, cz], [0.12, c.z1 - c.z0, c.x1, cz]]) box(g, w, 0.18, d, '#b07d4f', x, -0.05, z);
    // the windmill in the middle (its base is an obstacle; the sails turn)
    box(g, 1.0, 1.4, 1.0, '#f4efe6', cx, 0.55, cz); const roof = new THREE.Mesh(new THREE.ConeGeometry(0.8, 0.7, 4), mat('#c0392b')); roof.position.set(cx, 1.6, cz); roof.rotation.y = Math.PI / 4; g.add(roof);
    const sails = new THREE.Group(); sails.position.set(cx + 0.55, 1.2, cz); g.add(sails);
    for (let i = 0; i < 4; i++) { const s = box(sails, 0.04, 1.3, 0.22, '#f4efe6', 0, 0.65, 0); const pv = new THREE.Group(); pv.rotation.x = i * Math.PI / 2; pv.add(s); sails.add(pv); }
    g.userData.sails = sails;
    // hole + flag, the tee
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 16), mat('#111')); hole.position.set(c.x0 + 0.9, -0.11, cz); g.add(hole);
    cyl(g, 0.015, 1.0, '#ddd', c.x0 + 0.9, 0.38, cz, 6); box(g, 0.02, 0.22, 0.3, '#e74c3c', c.x0 + 0.9, 0.78, cz + 0.15);
    box(g, 0.4, 0.01, 0.4, '#2e7d32', c.x1 - 0.9, -0.11, cz);
    const b = ball(0.06, '#ffffff'); b.position.set(c.x1 - 0.9, -0.06, cz); g.add(b);
    tag(g, 'golf'); group.add(g);
    label('golf', '⛳ Mini golf · tap to play', cx, 2.6, c.z0 + 0.3);
    spots.push({ id: 'golf', stand: new THREE.Vector3(c.x1 + 0.5, 0, cz), face: new THREE.Vector3(c.x0, 0, cz), ball: b,
      hole: new THREE.Vector3(c.x0 + 0.9, 0, cz), tee: new THREE.Vector3(c.x1 - 0.9, 0, cz), mill: { x: cx, z: cz, r: 0.55 }, bounds: c, sails });
  }

  function buildBowling() {
    const L = P.bowl;
    const g = new THREE.Group();
    box(g, L.x1 - L.x0, 0.05, 1.1, '#e0b77a', (L.x0 + L.x1) / 2, -0.16, L.z).castShadow = false;
    for (const s of [-1, 1]) box(g, L.x1 - L.x0, 0.08, 0.15, '#7a4e2d', (L.x0 + L.x1) / 2, -0.14, L.z + s * 0.62);
    box(g, 0.3, 0.9, 1.5, '#2b2b3a', L.x0 - 0.15, 0.3, L.z); // the back wall behind the pins
    const pins = [];
    const px = L.x0 + 0.9;
    let n = 0;
    for (let row = 0; row < 4; row++) for (let k = 0; k <= row; k++) {
      const pin = new THREE.Group();
      cyl(pin, 0.055, 0.3, '#ffffff', 0, 0.15, 0, 10); cyl(pin, 0.057, 0.03, '#e74c3c', 0, 0.24, 0, 10);
      const home = new THREE.Vector3(px - row * 0.2, -0.13, L.z + (k - row / 2) * 0.22);
      pin.position.copy(home); g.add(pin); pins.push({ mesh: pin, home, down: false, v: new THREE.Vector3(), spin: 0 }); n++;
    }
    const b = ball(0.12, '#3b2a6a'); b.position.set(L.x1 - 0.4, -0.02, L.z); g.add(b);
    tag(g, 'bowling'); group.add(g);
    label('bowling', '🎳 Bowling · tap to play', L.x1 - 1.5, 1.8, L.z - 0.9);
    spots.push({ id: 'bowling', stand: new THREE.Vector3(L.x1 + 0.6, 0, L.z), face: new THREE.Vector3(L.x0, 0, L.z), ball: b, pins, lane: L });
  }

  function buildTrampoline() {
    const t = P.tramp; const g = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.05, 24), mat('#2b2b3a')); mesh.position.set(t.x, 0.35, t.z); g.add(mesh);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.08, 6, 24), mat('#4fd1ff')); ring.rotation.x = Math.PI / 2; ring.position.set(t.x, 0.37, t.z); g.add(ring);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; cyl(g, 0.03, 0.4, '#4a4a55', t.x + Math.cos(a) * 1.0, 0.15, t.z + Math.sin(a) * 1.0, 6); }
    tag(g, 'trampoline'); group.add(g);
    label('trampoline', '🤸 Trampoline', t.x, 1.9, t.z);
    spots.push({ id: 'trampoline', stand: new THREE.Vector3(t.x, 0, t.z), face: new THREE.Vector3(t.x, 0, t.z - 1) });
  }

  // ---------- best scores ----------
  async function loadBest() {
    const s = store.get(); if (!s.house) return;
    try { best = (await backend.getState(s.house.id, 'yard:best')) || {}; } catch (e) { best = {}; }
    showBest();
  }
  function showBest() {
    if (signs.football) signs.football.userData.set(best.football ? `⚽ Best: ${best.football.score}/5 · ${best.football.name}` : '⚽ Penalties · tap to play');
    if (signs.golf) signs.golf.userData.set(best.golf ? `⛳ Best: ${best.golf.strokes} putts · ${best.golf.name}` : '⛳ Mini golf · tap to play');
    if (signs.bowling) signs.bowling.userData.set(best.bowling ? `🎳 Best: ${best.bowling.score} · ${best.bowling.name}` : '🎳 Bowling · tap to play');
  }
  async function record(kind, value, better) {
    const s = store.get(); const name = s.me?.username || 'me';
    const old = best[kind]; const key = kind === 'golf' ? 'strokes' : 'score';
    if (!old || better(value, old[key])) {
      best = { ...best, [kind]: { [key]: value, name } }; showBest();
      ui.toast('🏆 New house record!');
      try { await backend.setState(s.house.id, 'yard:best', best); ctx.use('live.send')?.({ type: 'state', key: 'yard:best' }); } catch (e) { /* fine */ }
    }
  }
  bus.on('live:state', (e) => { if (e.key === 'yard:best') loadBest(); });

  // ---------- the game bar ----------
  const bar = h('div', { style: {
    position: 'absolute', left: '50%', transform: 'translateX(-50%)', bottom: 'calc(env(safe-area-inset-bottom) + 150px)', display: 'none',
    alignItems: 'center', gap: '6px', padding: '8px 10px', borderRadius: '22px', maxWidth: 'calc(100vw - 150px)',
    background: 'rgba(255,250,243,.97)', boxShadow: 'var(--shadow, 0 4px 16px rgba(0,0,0,.15))', flexWrap: 'wrap', justifyContent: 'center',
  } });
  host.append(bar);
  function showBar(text, main, onMain) {
    bar.style.display = 'flex';
    const parts = [h('span', { style: { fontWeight: '700', fontSize: '13px' } }, text)];
    if (main) parts.push(h('button', { class: 'primary', 'data-yard': 'main', style: { padding: '8px 14px', borderRadius: '16px' }, onclick: onMain }, main));
    parts.push(h('button', { 'data-yard': 'quit', style: { padding: '8px 10px', borderRadius: '16px' }, onclick: () => stop(true) }, '✕'));
    bar.replaceChildren(...parts);
  }
  function stop(quit) {
    if (game?.cleanup) game.cleanup();
    if (game) { world.zoomTo?.(1); world.lookAt?.(null); }
    game = null; bar.style.display = 'none';
    if (quit) ui.toast('See you next time 👋');
  }

  // ---------- ⚽ penalties ----------
  function startFootball(spot) {
    const keeper = world.makeAvatar(); keeper.scale.multiplyScalar(1.05);
    keeper.position.set(spot.goalX + 0.35, 0, spot.zc); keeper.rotation.y = Math.PI / 2; group.add(keeper);
    const target = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.24, 20), new THREE.MeshBasicMaterial({ color: '#ffd23f', side: THREE.DoubleSide, depthTest: false }));
    target.rotation.y = Math.PI / 2; target.renderOrder = 5; group.add(target);
    const home = spot.ball.position.clone();
    game = { kind: 'football', spot, keeper, target, home, kick: 0, goals: 0, t: 0, phase: 'aim', fly: null,
      cleanup: () => { group.remove(keeper, target); spot.ball.position.copy(home); } };
    showBar('⚽ Kick 1/5 · goals 0', 'Shoot!', shoot);
  }
  function shoot() {
    const g = game; if (!g || g.phase !== 'aim') return;
    g.phase = 'fly';
    const tz = g.target.position.z, ty = g.target.position.y;
    // the keeper guesses: sometimes right, sometimes wrong
    const guess = Math.random() < 0.38 ? tz : g.spot.zc + (Math.random() - 0.5) * 3.2;
    g.fly = { from: g.home.clone(), to: new THREE.Vector3(g.spot.goalX - 0.1, ty, tz), t: 0, dive: guess, inside: Math.abs(tz - g.spot.zc) < 1.75 && ty < 1.6 };
    world.playEmote('cheer');
  }
  function tickFootball(dt) {
    const g = game; g.t += dt;
    if (g.phase === 'aim') { // the target slides along the goal mouth, a bit beyond the posts too
      g.target.position.set(g.spot.goalX + 0.05, 0.55 + Math.abs(Math.sin(g.t * 1.3)) * 0.9, g.spot.zc + Math.sin(g.t * 2.1) * 2.1);
      g.keeper.position.z = g.spot.zc + Math.sin(g.t * 1.5) * 0.4;
    } else if (g.phase === 'fly') {
      const f = g.fly; f.t += dt / 0.7; const k = Math.min(1, f.t);
      g.spot.ball.position.lerpVectors(f.from, f.to, k); g.spot.ball.position.y += Math.sin(k * Math.PI) * 0.4;
      g.keeper.position.z += (f.dive - g.keeper.position.z) * Math.min(1, dt * 5);
      g.keeper.rotation.x = Math.max(-1.2, Math.min(1.2, (f.dive - g.spot.zc) * -0.6)) * k;
      if (k >= 1) {
        const saved = Math.abs(f.dive - f.to.z) < 0.75;
        const goal = f.inside && !saved;
        if (goal) { g.goals++; world.float(world.me().holder, '⚽'); } else world.float(world.me().holder, saved ? '🧤' : '😅');
        ui.toast(goal ? 'GOAL! ⚽' : saved ? 'Saved by the keeper 🧤' : 'Wide! 😅', 1200);
        g.phase = 'wait'; g.t = 0;
      }
    } else if (g.phase === 'wait' && g.t > 1.1) {
      g.kick++; g.keeper.rotation.x = 0; g.spot.ball.position.copy(g.home);
      if (g.kick >= 5) {
        const goals = g.goals; stop(false);
        ui.toast(`⚽ You scored ${goals}/5!`); if (goals) bus.emit('points:award', { amount: goals, reason: 'penalty goals' });
        record('football', goals, (a, b) => a > b);
        return;
      }
      g.phase = 'aim'; showBar(`⚽ Kick ${g.kick + 1}/5 · goals ${g.goals}`, 'Shoot!', shoot);
    }
  }

  // ---------- ⛳ mini golf ----------
  function startGolf(spot) {
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.5, 8), new THREE.MeshBasicMaterial({ color: '#ffd23f' }));
    arrow.rotation.z = -Math.PI / 2; const pivot = new THREE.Group(); pivot.add(arrow); arrow.position.x = 0.35; group.add(pivot);
    spot.ball.position.set(spot.tee.x, -0.06, spot.tee.z);
    game = { kind: 'golf', spot, pivot, strokes: 0, phase: 'aim', t: 0, power: 0, v: new THREE.Vector2(), cleanup: () => { group.remove(pivot); spot.ball.position.set(spot.tee.x, -0.06, spot.tee.z); } };
    showBar('⛳ Putt 1 · tap to aim', 'Aim', golfTap);
  }
  function golfTap() {
    const g = game; if (!g) return;
    if (g.phase === 'aim') { g.phase = 'power'; g.t = 0; showBar(`⛳ Putt ${g.strokes + 1} · how hard?`, 'Putt!', golfTap); }
    else if (g.phase === 'power') {
      const dir = g.pivot.rotation.y; const sp = 0.8 + g.power * 6.2;
      g.v.set(Math.cos(-dir) * sp, Math.sin(-dir) * sp); g.strokes++; g.phase = 'roll'; g.pivot.visible = false;
      showBar(`⛳ Putt ${g.strokes}…`, null);
    }
  }
  function tickGolf(dt) {
    const g = game; const s = g.spot; const b = s.ball.position; g.t += dt;
    s.sails.rotation.x += dt * 1.5;
    if (g.phase === 'aim' || g.phase === 'power') {
      g.pivot.visible = true; g.pivot.position.set(b.x, 0.0, b.z);
      const toHole = Math.atan2(-(s.hole.z - b.z), s.hole.x - b.x);
      if (g.phase === 'aim') g.pivot.rotation.y = toHole + Math.sin(g.t * 1.6) * 1.1;
      g.power = (Math.sin(g.t * 3) + 1) / 2; if (g.phase === 'power') g.pivot.children[0].scale.set(1, 0.6 + g.power * 1.6, 1);
      return;
    }
    // rolling: move, slow down, bounce off the edges and the windmill
    const steps = 4;
    for (let i = 0; i < steps; i++) {
      const st = dt / steps;
      b.x += g.v.x * st; b.z += g.v.y * st;
      const c = s.bounds;
      if (b.x < c.x0 + 0.12) { b.x = c.x0 + 0.12; g.v.x = Math.abs(g.v.x) * 0.8; } if (b.x > c.x1 - 0.12) { b.x = c.x1 - 0.12; g.v.x = -Math.abs(g.v.x) * 0.8; }
      if (b.z < c.z0 + 0.12) { b.z = c.z0 + 0.12; g.v.y = Math.abs(g.v.y) * 0.8; } if (b.z > c.z1 - 0.12) { b.z = c.z1 - 0.12; g.v.y = -Math.abs(g.v.y) * 0.8; }
      const m = s.mill; const dx = b.x - m.x, dz = b.z - m.z;
      if (Math.abs(dx) < m.r + 0.06 && Math.abs(dz) < m.r + 0.06) { if (Math.abs(dx) > Math.abs(dz)) { g.v.x = Math.sign(dx) * Math.abs(g.v.x) * 0.8; b.x = m.x + Math.sign(dx) * (m.r + 0.07); } else { g.v.y = Math.sign(dz) * Math.abs(g.v.y) * 0.8; b.z = m.z + Math.sign(dz) * (m.r + 0.07); } }
      const speed = g.v.length();
      if (Math.hypot(b.x - s.hole.x, b.z - s.hole.z) < 0.14 && speed < 3.2) {
        const n = g.strokes; stop(false); s.ball.position.set(s.tee.x, -0.06, s.tee.z);
        world.float(world.me().holder, n === 1 ? '🏆' : '⛳');
        ui.toast(n === 1 ? 'HOLE IN ONE! 🏆' : `In the hole in ${n} putts ⛳`); bus.emit('points:award', { amount: Math.max(1, 5 - n), reason: 'mini golf' });
        record('golf', n, (a, b2) => a < b2);
        return;
      }
      const slow = Math.max(0, speed - 2.0 * st); if (speed > 0) g.v.multiplyScalar(slow / speed);
    }
    if (g.v.length() < 0.05) {
      if (g.strokes >= 8) { stop(false); ui.toast('8 putts: the windmill wins this time 😄'); return; }
      g.phase = 'aim'; g.t = 0; g.pivot.children[0].scale.set(1, 1, 1); showBar(`⛳ Putt ${g.strokes + 1} · tap to aim`, 'Aim', golfTap);
    }
  }

  // ---------- 🎳 bowling ----------
  function startBowling(spot) {
    const aim = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.01, 0.4), new THREE.MeshBasicMaterial({ color: '#ffd23f' })); group.add(aim);
    resetPins(spot);
    game = { kind: 'bowling', spot, aim, frame: 0, roll: 0, score: 0, phase: 'aim', t: 0, z: 0, ball: null, cleanup: () => { group.remove(aim); resetPins(spot); spot.ball.position.set(spot.lane.x1 - 0.4, -0.02, spot.lane.z); } };
    showBar('🎳 Frame 1/3 · roll 1', 'Roll!', roll);
  }
  function resetPins(spot) { for (const p of spot.pins) { p.down = false; p.v.set(0, 0, 0); p.spin = 0; p.mesh.position.copy(p.home); p.mesh.rotation.set(0, 0, 0); p.mesh.visible = true; } }
  function roll() {
    const g = game; if (!g || g.phase !== 'aim') return;
    g.phase = 'roll'; g.ball = { x: g.spot.lane.x1 - 0.4, z: g.spot.lane.z + g.z, vz: (Math.random() - 0.5) * 0.15 };
  }
  function tickBowling(dt) {
    const g = game; const L = g.spot.lane; g.t += dt;
    if (g.phase === 'aim') {
      g.z = Math.sin(g.t * 1.8) * 0.45;
      g.aim.position.set(L.x1 - 0.9, -0.1, L.z + g.z); g.aim.rotation.y = Math.PI / 2; g.aim.visible = true;
      g.spot.ball.position.set(L.x1 - 0.4, -0.02, L.z + g.z);
      return;
    }
    g.aim.visible = false;
    if (g.phase === 'roll') {
      const b = g.ball; b.x -= 6 * dt; b.z += b.vz * dt; b.z = Math.max(L.z - 0.5, Math.min(L.z + 0.5, b.z));
      g.spot.ball.position.set(b.x, -0.02, b.z); g.spot.ball.rotation.z += dt * 12;
      for (const p of g.spot.pins) {
        if (p.down) continue;
        const dx = p.mesh.position.x - b.x, dz = p.mesh.position.z - b.z;
        if (Math.hypot(dx, dz) < 0.18) knock(p, -3, dz * 10);
      }
      if (b.x < L.x0 + 0.3) { g.phase = 'settle'; g.t = 0; g.spot.ball.visible = false; }
    }
    // knocked pins fly, fall and knock others
    for (const p of g.spot.pins) {
      if (!p.down || !p.mesh.visible) continue;
      p.mesh.position.x += p.v.x * dt; p.mesh.position.z += p.v.z * dt; p.v.multiplyScalar(1 - dt * 2.5);
      p.mesh.rotation.z = Math.min(Math.PI / 2, p.mesh.rotation.z + dt * 8); p.mesh.rotation.y += p.spin * dt;
      for (const q of g.spot.pins) if (!q.down && Math.hypot(q.mesh.position.x - p.mesh.position.x, q.mesh.position.z - p.mesh.position.z) < 0.16 && p.v.length() > 0.4) knock(q, p.v.x * 0.8, p.v.z * 0.8 + (Math.random() - 0.5));
      if (p.mesh.position.x < L.x0) p.mesh.visible = false;
    }
    if (g.phase === 'settle' && g.t > 1.2) {
      const down = g.spot.pins.filter((p) => p.down).length;
      const before = g.roll === 0 ? 0 : g.firstDown;
      const now = down - before;
      g.score += now;
      if (g.roll === 0 && down === 10) { ui.toast('STRIKE! 🎳', 1400); world.float(world.me().holder, '🎳'); g.score += 10; }
      else if (g.roll === 1 && down === 10) { ui.toast('Spare! ✨', 1400); g.score += 5; }
      else ui.toast(`${now} pin${now === 1 ? '' : 's'}`, 1000);
      g.spot.ball.visible = true;
      if (g.roll === 0 && down < 10) { g.roll = 1; g.firstDown = down; }
      else { g.frame++; g.roll = 0; resetPins(g.spot); }
      if (g.frame >= 3) {
        const score = g.score; stop(false);
        ui.toast(`🎳 Final score: ${score}`); bus.emit('points:award', { amount: Math.max(1, Math.round(score / 6)), reason: 'bowling' });
        record('bowling', score, (a, b) => a > b);
        return;
      }
      g.phase = 'aim'; g.t = 0; showBar(`🎳 Frame ${g.frame + 1}/3 · roll ${g.roll + 1} · ${g.score} pts`, 'Roll!', roll);
    }
  }
  function knock(p, vx, vz) { p.down = true; p.v.set(vx + (Math.random() - 0.5), 0, vz); p.spin = (Math.random() - 0.5) * 6; }

  // ---------- playing ----------
  /** Arrived at a game spot: start it (or open the Activities game for basketball). */
  function use(id) {
    const spot = spots.find((s) => s.id === id); if (!spot) return;
    stop(false);
    world.face(spot.face);
    if (id === 'hoops') { ctx.use('activities.open')('hoops', { key: 'house:yard:hoops', room: { id: 'yard', name: 'Sports yard', items: [] } }); return; }
    if (id === 'trampoline') { tramp = { t: 0 }; ui.toast('Boing! 🤸 Walk off to stop'); return; }
    if (id === 'football') { startFootball(spot); world.zoomTo?.(0.6); world.lookAt?.(new THREE.Vector3(spot.goalX + 3.2, 0, spot.zc)); }
    if (id === 'golf') { startGolf(spot); world.zoomTo?.(0.65); world.lookAt?.(new THREE.Vector3((spot.bounds.x0 + spot.bounds.x1) / 2, 0, (spot.bounds.z0 + spot.bounds.z1) / 2)); }
    if (id === 'bowling') { startBowling(spot); world.lookAt?.(new THREE.Vector3((spot.lane.x0 + spot.lane.x1) / 2, 0, spot.lane.z)); world.zoomTo?.(0.85); }
  }

  function update(dt) {
    const meA = world.me();
    if (game && meA.moving) stop(false); // walked away: the game ends
    if (game?.kind === 'football') tickFootball(dt);
    else if (game?.kind === 'golf') tickGolf(dt);
    else if (game?.kind === 'bowling') tickBowling(dt);
    const golf = spots.find((s) => s.id === 'golf'); if (golf && game?.kind !== 'golf') golf.sails.rotation.x += dt * 1.5;
    if (tramp) {
      if (meA.moving) tramp = null;
      else { tramp.t += dt; meA.holder.position.y += 0.35 + Math.abs(Math.sin(tramp.t * 4)) * 1.1; }
    }
  }

  return { build, update, use, stop, get group() { return group; }, spots, isPlaying: () => !!game || !!tramp };
}

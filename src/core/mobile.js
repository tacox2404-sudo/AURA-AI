// Phone controls (owned by the lead): a thumb joystick, a tidy screen, and a "turn your phone" tip.
//
// The joystick does not move the avatar itself: it presses the same arrow keys (and Shift to run) that a
// computer keyboard would, so walking works exactly like on the PC and the World area stays untouched.
// Tidy screen: on small screens the extra floating buttons (music player, camera, floors) are hidden
// until you tap 🎛️. Tapping the floor to walk still works as before.

import './mobile.css';

const RADIUS = 44; // how far the knob travels, in pixels

export function initMobile(ctx) {
  const { store, ui } = ctx; const { h } = ui;
  const html = document.documentElement;
  const touch = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('joy');

  // ---------- tidy screen ----------
  let extras = localStorage.getItem('op:extras') === '1';
  const toggle = h('button', { class: 'extras-btn', onclick: () => { extras = !extras; localStorage.setItem('op:extras', extras ? '1' : '0'); apply(); } });
  function apply() {
    html.classList.toggle('extras', extras);
    toggle.textContent = extras ? '✕' : '🎛️';
    toggle.setAttribute('aria-label', extras ? 'Hide extra controls' : 'Show camera, floors and music');
  }

  // ---------- joystick ----------
  const knob = h('div', { class: 'joy-knob' });
  const joy = h('div', { class: 'joy', 'aria-label': 'Move your character' }, knob);
  const held = new Set();
  const key = (type, k) => document.body.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true }));
  function press(want) {
    for (const k of [...held]) if (!want.has(k)) { held.delete(k); key('keyup', k); }
    for (const k of want) if (!held.has(k)) { held.add(k); key('keydown', k); }
  }
  let finger = null;
  function steer(e) {
    const box = joy.getBoundingClientRect();
    const dx = e.clientX - (box.left + box.width / 2), dy = e.clientY - (box.top + box.height / 2);
    const len = Math.hypot(dx, dy);
    const k = len > RADIUS ? RADIUS / len : 1;
    knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    const want = new Set();
    if (len > 12) { // small dead zone in the middle
      const x = dx / len, y = dy / len;
      if (y < -0.38) want.add('ArrowUp');
      if (y > 0.38) want.add('ArrowDown');
      if (x < -0.38) want.add('ArrowLeft');
      if (x > 0.38) want.add('ArrowRight');
      if (len > RADIUS * 1.5) want.add('Shift'); // push far past the ring = run
    }
    press(want);
  }
  function release() { finger = null; knob.style.transform = ''; press(new Set()); }
  joy.addEventListener('pointerdown', (e) => { e.preventDefault(); finger = e.pointerId; try { joy.setPointerCapture(finger); } catch {} steer(e); });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === finger) steer(e); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) joy.addEventListener(type, (e) => { if (e.pointerId === finger) release(); });
  addEventListener('blur', release);

  // Placed before the panels and full screens, so those always cover these controls.
  const sheet = ui.root.querySelector('.sheet-layer');
  ui.root.insertBefore(toggle, sheet);
  if (touch) { ui.root.insertBefore(joy, sheet); html.classList.add('has-joy'); }

  // ---------- show only while playing in a house ----------
  function sync(s) {
    const playing = !!s.house && s.mode === 'play';
    html.classList.toggle('playing', playing);
    if (!playing && finger !== null) release();
    if (playing && touch && innerHeight > innerWidth && !localStorage.getItem('op:rotate-tip')) {
      localStorage.setItem('op:rotate-tip', '1');
      setTimeout(() => ui.toast('📱 Tip: turn your phone sideways for a wider view', 4500), 6000);
    }
  }
  apply();
  sync(store.get());
  store.subscribe((s, prev) => { if (s.house !== prev.house || s.mode !== prev.mode) sync(s); });
}

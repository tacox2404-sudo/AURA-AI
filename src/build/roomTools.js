// ROOM TOOLS (owned by Building): change how a room looks and how big it is.
// Opened from the 🎨 button in the Rooms panel. Every change is saved right away, so you see it in the room.
//   - Walls / Floor / Accent: pick a colour (room.theme.wall / floor / accent)
//   - Vibe: one tap sets all the colours of a vibe (Cozy cabin, Neon night...)
//   - Size: wider / narrower, deeper / shallower. Shrinking never loses furniture: if pieces would end up
//     outside, we offer to re-arrange the room so everything fits, or we say no.

import { VIBES, arrangeRoom } from './templates.js';
import { CATALOG_BY_ID } from './catalog.js';

const MIN = 5, MAX = 14; // room size limits, in floor cells
const WALLS = ['#f3e6d3', '#fff4fa', '#f5f7fa', '#f7e1b5', '#eef5e9', '#24203a', '#dbe9f6', '#ffe5d9', '#e9e3ff', '#d8e2dc'];
const FLOORS = ['#c8a27a', '#f1d9e6', '#bfc5cc', '#d9a441', '#a7c4a0', '#3a3355', '#8d6e63', '#e9edf0', '#b5838d', '#6c584c'];
const ACCENTS = ['#c4553a', '#b48ead', '#2a9d8f', '#d1495b', '#5b8e55', '#ff4fd8', '#e9c46a', '#4d7bff', '#ff8fab', '#264653'];

/** Pieces whose footprint would stick out of a room of size w x d. */
export function piecesOutside(room, w, d) {
  return room.items.filter((it) => {
    const def = CATALOG_BY_ID[it.kind]; if (!def) return false;
    const [fw, fd] = it.rot % 2 ? [def.size[1], def.size[0]] : def.size;
    return it.x + fw > w || it.z + fd > d;
  });
}

/** Try to give the room a new size. Returns the new items, or null if the furniture can't fit. */
export function resizedItems(room, w, d) {
  if (!piecesOutside(room, w, d).length) return room.items;
  const items = arrangeRoom({ ...room, size: [w, d] });
  return items.length === room.items.length && !piecesOutside({ items }, w, d).length ? items : null;
}

export function openRoomTools(ctx, roomId, { onBack }) {
  const { ui, store } = ctx;
  const { h } = ui;
  const getRoom = () => store.get().house?.rooms.find((r) => r.id === roomId);

  async function change(fn) {
    const house = structuredClone(store.get().house);
    const room = house.rooms.find((r) => r.id === roomId);
    if (!room) return;
    if ((await fn(room)) === false) return;
    await ctx.use('house.save')(house);
    render();
  }
  const setColour = (key, c) => change((room) => { room.theme = { ...room.theme, [key]: c }; });
  const setVibe = (v) => change((room) => { room.vibe = v; room.theme = { ...VIBES[v] }; });

  async function resize(dw, dd) {
    const room = getRoom(); if (!room) return;
    const w = Math.min(MAX, Math.max(MIN, room.size[0] + dw));
    const d = Math.min(MAX, Math.max(MIN, room.size[1] + dd));
    if (w === room.size[0] && d === room.size[1]) return ui.toast(dw + dd > 0 ? `Rooms can be at most ${MAX} × ${MAX}` : `Rooms need at least ${MIN} × ${MIN}`);
    const outside = piecesOutside(room, w, d).length;
    if (outside && !(await ui.confirm('Make the room smaller?', `${outside} piece${outside > 1 ? 's are' : ' is'} in the way. We can re-arrange the room so everything fits (nothing is removed).`, 'Re-arrange'))) return;
    const items = resizedItems(room, w, d);
    if (!items) return ui.toast("Too much furniture to fit: remove some pieces first");
    change((r) => { r.size = [w, d]; r.items = items; });
  }

  const swatchRow = (key, list, current) => h('div', { class: 'rt-swatches' },
    ...list.map((c) => h('button', { class: 'bb-swatch' + (current?.toLowerCase() === c ? ' on' : ''), title: c, style: { background: c }, onclick: () => setColour(key, c) })));

  function render() {
    const room = getRoom();
    if (!room) return ui.closePanel();
    const [w, d] = room.size;
    ui.panel({ title: `🎨 ${room.name}`, side: true, body: h('div', { class: 'rt' },
      h('h4', {}, 'Vibe'),
      h('div', { class: 'chips rt-vibes' }, ...Object.entries(VIBES).map(([k, v]) => h('button', { class: 'chip' + (room.vibe === k ? ' active' : ''), onclick: () => setVibe(k) }, v.label))),
      h('h4', {}, 'Walls'), swatchRow('wall', WALLS, room.theme.wall),
      h('h4', {}, 'Floor'), swatchRow('floor', FLOORS, room.theme.floor),
      h('h4', {}, 'Accent (cushions, covers, rugs)'), swatchRow('accent', ACCENTS, room.theme.accent),
      h('h4', {}, `Size: ${w} × ${d}`),
      h('div', { class: 'rt-size' },
        h('span', {}, 'Width'), h('button', { onclick: () => resize(-1, 0) }, '−'), h('b', {}, String(w)), h('button', { onclick: () => resize(1, 0) }, '+'),
        h('span', {}, 'Depth'), h('button', { onclick: () => resize(0, -1) }, '−'), h('b', {}, String(d)), h('button', { onclick: () => resize(0, 1) }, '+')),
      h('p', { class: 'muted' }, 'Changes are saved right away and everyone in the house sees them.'),
      h('div', { class: 'row-btns' }, h('button', { onclick: onBack }, '← Rooms'), h('button', { class: 'primary', onclick: () => ui.closePanel() }, 'Done'))) });
  }
  render();
}

export const ROOM_TOOLS_CSS = `
.rt h4 { margin: 12px 0 6px; }
.rt-swatches { display: flex; gap: 8px; flex-wrap: wrap; }
.rt-vibes { flex-wrap: wrap; overflow: visible; }
.rt-size { display: grid; grid-template-columns: auto 44px 32px 44px; gap: 6px 8px; align-items: center; justify-items: center; justify-content: start; }
.rt-size span { justify-self: start; min-width: 52px; }
.rt-size button { width: 44px; height: 40px; padding: 0; font-size: 1.2rem; }
`;

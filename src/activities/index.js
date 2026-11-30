// ACTIVITIES AREA - entry point. Owner: Activities.
// When someone taps furniture with an "activity", World emits 'item:activate'.
// We open the matching activity from the registry in a panel.
//
// To add a new activity: write it in games.js or life.js (or a new file), then add it
// to REGISTRY below. Each activity is { title, icon, wide?, open(api) -> HTMLElement }.

import { GAMES } from './games.js';
import { LIFE } from './life.js';
import { TRIPS } from './trips.js';
import { MINIGAMES } from './minigames.js';
import './trips.css';
import { WATCH } from './watch.js';
import './watch.css';
import { PARTY, PARTY_KEY } from './party.js';
import { CALL, CALL_KEY } from './call.js';
import './call.css';
import { initMusic, MUSIC_KEY } from './music.js';
import './music.css';

export const REGISTRY = { ...GAMES, ...MINIGAMES, ...LIFE, ...TRIPS, ...WATCH, ...PARTY, ...CALL };

export function initActivities(ctx) {
  const { bus, store, backend, ui } = ctx;

  // 🎵 Music room: default music for each moment, your own songs, dance together (music.js)
  const momentOf = (id) => (id === 'call' || id === 'party' ? 'call' : GAMES[id] || MINIGAMES[id] ? 'game' : ['gallery', 'calendar', 'notes', 'wishlist'].includes(id) ? 'memories' : null);
  const music = initMusic(ctx, { momentOf });
  REGISTRY.music = { title: 'Music room', icon: '🎵', open: (api) => music.panel(api) };

  // Live state listeners for whatever activity panel is open
  const remoteHandlers = new Set();
  bus.on('live:state', (e) => {
    for (const fn of remoteHandlers) fn(e);
    // Someone shared a Google Meet link: tell everyone else, even if the call panel is closed
    const m = e.key === CALL_KEY && e.value?.meet;
    if (m && m.by !== store.get().me?.id) ui.toast(`📞 ${store.get().house?.members?.[m.by]?.name || 'Someone'} wants to video call! Tap ⋯ More → 📞 Call`, 6000);
    // Someone started a watch party: invite everyone else, even if the movie panel is closed
    const p = e.key === PARTY_KEY && e.value?.on && e.value.act === 'start' && e.value;
    if (p && p.by !== store.get().me?.id) ui.toast(`🎉 ${store.get().house?.members?.[p.by]?.name || 'Someone'} started a watch party: "${p.title}". Tap ⋯ More → 🎬 Watch to join`, 7000);
  });
  const liveHandlers = new Map(); // type -> Set
  for (const t of ['draw', 'watch']) bus.on(`live:${t}`, (e) => { for (const fn of liveHandlers.get(t) || []) fn(e); });

  /** The API every activity receives. Keep it stable: it's the activities' contract. */
  function makeApi({ id, item, room, key }) {
    const s = store.get();
    const cleanups = [];
    const api = {
      h: ui.h,
      ctx,
      me: s.me,
      house: s.house,
      room, item,
      key,
      get members() { return store.get().house?.members || {}; },
      nameOf: (uid) => store.get().house?.members?.[uid]?.name || 'someone',
      canEdit: s.role === 'owner' || s.role === 'housemate',
      toast: ui.toast,
      /** Read this activity's saved state (shared by the whole house). */
      load: (k = key) => backend.getState(s.house.id, k),
      /** Save + tell everyone online. */
      async save(value, k = key) {
        await backend.setState(s.house.id, k, value);
        ctx.use('live.send')({ type: 'state', key: k, value });
        return value;
      },
      /** Called when someone else saves this activity's state. */
      onRemote(fn, k = key) { const h = (e) => { if (e.key === k) fn(e.value); }; remoteHandlers.add(h); cleanups.push(() => remoteHandlers.delete(h)); },
      /** Fast live messages that are not saved (e.g. drawing strokes). */
      send(type, payload) { ctx.use('live.send')({ type, key, ...payload }); },
      onLive(type, fn) {
        if (!liveHandlers.has(type)) liveHandlers.set(type, new Set());
        const h = (e) => { if (e.key === key) fn(e); };
        liveHandlers.get(type).add(h); cleanups.push(() => liveHandlers.get(type).delete(h));
      },
      award: (amount, reason) => bus.emit('points:award', { amount, reason }),
      result: (r) => bus.emit('game:result', { ...r, roomId: room?.id }),
      linkPreview: (url) => backend.linkPreview(url),
      open: (otherId, extra = {}) => openActivity(otherId, { item, room, ...extra }),
      close: () => ui.closePanel(),
      onClose: (fn) => cleanups.push(fn),
      _cleanup: () => cleanups.forEach((fn) => { try { fn(); } catch {} }),
    };
    return api;
  }

  function openActivity(id, { item = null, room = null, key = null } = {}) {
    const act = REGISTRY[id];
    if (!act) return ui.toast(`"${id}" is coming soon`);
    const k = key || item?.data?.key || `${room?.id || 'house'}:${item?.id || id}:${id}`;
    const api = makeApi({ id, item, room, key: k });
    let body;
    try { body = act.open(api); } catch (e) { console.error(e); body = ui.h('p', { class: 'error' }, 'This activity crashed: ' + e.message); }
    if (!body) return api._cleanup(); // activities like "invite" just open another panel
    ui.panel({ title: `${act.icon} ${item?.data?.label || act.title}`, body, wide: act.wide, onClose: () => { api._cleanup(); music.activity(null); } });
    music.activity(id); // the background music follows what you're doing
  }

  bus.on('item:activate', ({ item, room }) => {
    const def = ctx.use('build.itemDef')(item.kind);
    // music furniture opens the Music room (unless someone linked it to a page with 🔗 Portal)
    const musicy = ['jukebox', 'dj_booth', 'speaker', 'karaoke', 'disco_ball'].includes(item.kind) && !item.data?.url;
    const id = item.activity || (musicy ? 'music' : def?.activity);
    if (id) openActivity(id, { item, room });
  });

  ctx.provide('activities.open', openActivity);
  ctx.provide('activities.list', () => Object.entries(REGISTRY).map(([id, a]) => ({ id, title: a.title, icon: a.icon })));
  ui.addDockButton({ id: 'play', icon: '🎲', label: 'Play', onClick: () => openActivity('games', { room: store.get().house?.rooms.find((r) => r.id === store.get().roomId) }), order: 35 });
  // Movie picker in the ⋯ More ribbon too, so anyone can ask "what should we watch?"
  ui.addDockButton({ id: 'watch', icon: '🎬', label: 'Watch', onClick: () => openActivity('watch', { key: 'house:watch-next' }), order: 46, group: 'more' });
  // Trip planner in the "⋯ More" ribbon, so every house can plan a trip (not only rooms with a globe)
  ui.addDockButton({ id: 'trip', icon: '✈️', label: 'Trips', onClick: () => openActivity('trip', { key: 'house:trip-planner' }), order: 45, group: 'more' });
  // Music room in the ⋯ More ribbon (the mini player on the left opens it too)
  ui.addDockButton({ id: 'music', icon: '🎵', label: 'Music', onClick: () => openActivity('music', { key: MUSIC_KEY }), order: 43, group: 'more' });
  // Video call (FaceTime / Google Meet) in the ⋯ More ribbon: works from any room
  ui.addDockButton({ id: 'call', icon: '📞', label: 'Call', onClick: () => openActivity('call', { key: CALL_KEY }), order: 44, group: 'more' });
}

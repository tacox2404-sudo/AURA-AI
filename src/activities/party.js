// WATCH PARTY (owned by Activities): watch the same movie at the same time, each on your own device.
// Opened from "What should we watch next?" (🎉 Watch together on a movie) or ⋯ More → 🎬 Watch.
//
// Three ways to watch:
//  - 📺 "Each on our own app" (Netflix, Disney+, ...): those apps can't be put inside our game, so we
//    share a MOVIE CLOCK instead. A 3-2-1 countdown tells everyone when to press play, and when
//    someone pauses, everyone gets "Andrea paused at 0:42:10" so they pause too.
//  - ▶️ A YouTube link: the video plays right here, and play / pause / jumping are copied to everyone.
//  - 📁 A video file (or a direct .mp4 link): every person picks THEIR copy of the same file, and it
//    plays here in sync, like YouTube.
// Anyone can press play, pause or jump: it changes it for the whole house. 🔄 Sync me catches up.
// Emoji reactions (❤️ 😂 ...) float over the screen on everyone's device.
//
// When someone drops out (their phone loses connection, or they close the party while a video
// plays here), the movie PAUSES for everyone and the party "holds" for them:
//  - when they come back and open the party again, it starts again by itself after 3, 2, 1;
//  - or everyone still watching taps "Continue without them" (ALL of them must agree).
// One device (the "helper": the watcher with the smallest user id) saves the pause, so it
// happens once. The person who comes back clears the hold from their own device.
//
// How the sync works (the "timeline"): we save ONE small thing for the house:
//   { playing, pos (seconds), at (when, in ms) }  -> "the movie was at pos seconds at time at".
// Every device works out where the movie should be NOW (pos + time passed if playing) and every
// 3 seconds nudges its player there if it is more than 2 seconds off. Phones' clocks can be a bit
// different, so for live changes we count from the moment the message ARRIVES, not the sender's clock.
//
// Shared data: backend state 'house:watch-party' = Party (see PARTY_KEY below).
// Live (not saved): live event 'watch' = { key, act: 'react', emoji } | { act: 'hello' | 'here' | 'bye', name }.

import { outLinks } from './links.js';
import { onPeopleChange, isOnline, names } from './together.js';

export const PARTY_KEY = 'house:watch-party';
// Party = { on, id, title, kind: 'stream' | 'youtube' | 'file' | 'link', service?, videoId?, url?, fileName?,
//           by, playing, pos, at, sentAt, act, actBy,
//           hold?: { missing: [userIds], votes: [userIds], why: 'lost' | 'left' } }  (paused, waiting for people)

const fill = (el, ...kids) => el.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));
const enc = encodeURIComponent;
const REACTIONS = ['❤️', '😂', '😮', '😢', '🍿', '👏'];
const COUNTDOWN = 3000; // ms of "3, 2, 1" before a movie on Netflix & co starts (and after a pause for someone)
const GRACE = 4000;     // a lost connection must last this long before we pause (Wi-Fi hiccups don't count)

// The movie picker tells us which movie was tapped before opening this panel.
let pending = null;
export function setPartyMovie(movie) { pending = movie || null; }

/** "1:02:05" or "12:05" from seconds. */
export function clock(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return (hh ? `${hh}:${String(mm).padStart(2, '0')}` : String(mm)) + ':' + String(ss).padStart(2, '0');
}

/** "1:02:05" / "62:05" / "125" -> seconds (null if it makes no sense). */
export function parseClock(text) {
  const parts = String(text || '').trim().split(':').map((x) => Number(x));
  if (!parts.length || parts.some((x) => !Number.isFinite(x) || x < 0)) return null;
  return parts.reduce((total, x) => total * 60 + x, 0);
}

/** The YouTube video id in a share link (youtube.com/watch?v=..., youtu.be/..., /shorts/, /embed/). */
export function youtubeId(raw) {
  let u; try { u = new URL(String(raw).trim()); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1);
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') id = u.searchParams.get('v') || (u.pathname.match(/\/(embed|shorts|live)\/([\w-]+)/) || [])[2];
  return id && /^[\w-]{6,20}$/.test(id) ? id : null;
}

/** Where the movie should be right now, in seconds. t.localAt = "at", measured on THIS device's clock. */
export function nowPos(t, now = Date.now()) {
  if (!t) return 0;
  if (!t.playing) return t.pos || 0;
  return (t.pos || 0) + Math.max(0, now - t.localAt) / 1000;
}

// ---------- the players: one small interface for YouTube and video files ----------
// Each player: { time(), paused(), play(), pause(), seek(sec), destroy() }. onUser() is called when
// the person uses the player's own buttons (play, pause, jumping on the bar).

let ytLoading = null;
function loadYouTube() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!ytLoading) {
    ytLoading = new Promise((resolve, reject) => {
      const before = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { try { before?.(); } catch {} resolve(window.YT); };
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.onerror = () => { ytLoading = null; reject(new Error('YouTube did not load')); };
      document.head.append(s);
      setTimeout(() => reject(new Error('YouTube is slow to load')), 15000);
    });
  }
  return ytLoading;
}

function youtubePlayer(box, videoId, onUser, onReady, onFail) {
  const spot = document.createElement('div');
  box.append(spot);
  let p = null, ready = false;
  loadYouTube().then((YT) => {
    p = new YT.Player(spot, {
      videoId, host: 'https://www.youtube-nocookie.com', width: '100%', height: '100%',
      playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
      events: {
        onReady: () => { ready = true; onReady(); },
        // 1 = playing, 2 = paused (3 = loading, we ignore it)
        onStateChange: (e) => { if (e.data === 1 || e.data === 2) onUser(); },
        onError: () => onFail('This YouTube video can\'t be played inside other sites. Try another link.'),
      },
    });
  }).catch((e) => onFail(e.message));
  return {
    time: () => (ready ? p.getCurrentTime() || 0 : 0),
    paused: () => !ready || p.getPlayerState() !== 1 && p.getPlayerState() !== 3,
    play: () => ready && p.playVideo(),
    pause: () => ready && p.pauseVideo(),
    seek: (s) => ready && p.seekTo(s, true),
    ready: () => ready,
    destroy: () => { try { p?.destroy(); } catch {} spot.remove(); },
  };
}

function videoPlayer(box, src, onUser, onReady, onFail) {
  const v = document.createElement('video');
  v.controls = true; v.playsInline = true; v.preload = 'auto'; v.src = src;
  let blocked = false;
  v.addEventListener('loadedmetadata', onReady, { once: true });
  v.addEventListener('error', () => onFail('This video could not be opened. Is it an .mp4 or .webm file?'));
  for (const ev of ['play', 'pause', 'seeked']) v.addEventListener(ev, onUser);
  box.append(v);
  return {
    time: () => v.currentTime || 0,
    paused: () => v.paused,
    // phones may block playing with sound until you tap: then 🔄 Sync me (a real tap) starts it
    play: () => v.play()?.then(() => { blocked = false; }).catch(() => { blocked = true; }),
    pause: () => v.pause(),
    seek: (s) => { v.currentTime = s; },
    ready: () => v.readyState >= 1,
    blocked: () => blocked,
    ended: () => v.ended,
    destroy: () => { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); if (src.startsWith('blob:')) URL.revokeObjectURL(src); },
  };
}

// ---------- the activity ----------
export const PARTY = {
  party: {
    title: 'Watch party', icon: '🎉', wide: true,
    open: (api) => {
      const { h } = api;
      const meId = api.me.id;
      const who = (uid) => (uid === meId ? 'You' : api.nameOf(uid));
      const root = h('div', { class: 'trip watch party' });
      outLinks(root, api); // links that open a new tab still work where new tabs are blocked
      let party = null;      // the shared state (plus localAt, our own clock's version of "at")
      let movie = pending; pending = null;
      let player = null;     // YouTube or video player, when there is one
      let playerFor = '';    // which party/source the player was made for
      let applyingUntil = 0; // while we move the player ourselves, its events are not "the person did it"
      let alive = true;
      const viewers = new Map(); // userId -> name, people with this panel open

      // ---- the parts of the screen that stay put (the player must never be re-created) ----
      const screen = h('div', { class: 'party-screen' });
      const floaters = h('div', { class: 'party-floaters' });
      const stage = h('div', { class: 'party-stage' }, screen, floaters);
      const controls = h('div', { class: 'party-controls' });
      const note = h('div', { class: 'party-note small' });

      // ---- saving the timeline ----
      function saveTimeline(change, act) {
        const now = Date.now();
        party = { ...party, ...change, sentAt: now, act, actBy: meId };
        if (!('at' in change)) party.at = now;
        party.localAt = party.at;
        const { localAt, ...shared } = party;
        api.save(shared, PARTY_KEY);
        drawControls();
      }
      const playAll = (fromPos) => saveTimeline({ playing: true, pos: fromPos, at: Date.now() + (party.kind === 'stream' ? COUNTDOWN : 0), hold: null }, 'play');
      const pauseAll = () => saveTimeline({ playing: false, pos: nowPos(party) }, 'pause');
      const jumpAll = (pos) => saveTimeline({ playing: party.playing, pos: Math.max(0, pos) }, 'jump');

      // ---- someone used the player's own buttons on THIS device ----
      function onUser() {
        if (!player || !party?.on) return;
        const paused = player.paused(), t = player.time(), want = nowPos(party);
        const justMoved = Date.now() < applyingUntil; // we moved the player ourselves a moment ago
        if (party.hold && !paused && !justMoved) { applyingUntil = Date.now() + 800; player.pause(); return api.toast('⏸ Paused for someone who left. Tap "Continue without them" below, or wait for them.'); }
        // we never pause the player while the party is playing, so a pause now = the person paused
        if (paused && party.playing && !justMoved && !player.ended?.()) return pauseAll();
        if (!paused && !party.playing) return playAll(t);
        if (!justMoved && Math.abs(t - want) > 3) jumpAll(t); // they jumped on the bar
      }

      // ---- keep my player where the timeline says (every 3 seconds, and after every change) ----
      function follow() {
        if (!player || !party?.on || !player.ready()) return;
        const want = nowPos(party);
        const startsIn = party.playing ? party.localAt - Date.now() : 0;
        const shouldPlay = party.playing && startsIn <= 0;
        const off = Math.abs(player.time() - want);
        if (shouldPlay && player.paused()) { applyingUntil = Date.now() + 800; if (off > 1) player.seek(want); player.play(); }
        else if (!shouldPlay && !player.paused()) { applyingUntil = Date.now() + 800; player.pause(); player.seek(want); }
        else if (off > (shouldPlay ? 2 : 1)) { applyingUntil = Date.now() + 800; player.seek(want); }
      }
      const timer = setInterval(() => { if (alive) { follow(); tick(); } }, 1000);
      let followEvery = 0;
      function tick() {
        // the big clock and countdown update every second; the player is checked every 3 seconds
        if (++followEvery % 3 === 0) follow();
        drawClock();
      }

      // ---- the player for this party ----
      function makePlayer(fileUrl) {
        const source = `${party.id}:${party.kind}:${party.videoId || party.url || ''}:${fileUrl || ''}`;
        if (player && playerFor === source) return;
        player?.destroy(); player = null; playerFor = source;
        screen.replaceChildren();
        const ready = () => { follow(); drawControls(); };
        const fail = (msg) => { fill(screen, h('p', { class: 'party-msg' }, '😕 ' + msg)); };
        if (party.kind === 'youtube') player = youtubePlayer(screen, party.videoId, onUser, ready, fail);
        else if (party.kind === 'link') player = videoPlayer(screen, party.url, onUser, ready, fail);
        else if (party.kind === 'file' && fileUrl) player = videoPlayer(screen, fileUrl, onUser, ready, fail);
      }
      function dropPlayer() { player?.destroy(); player = null; playerFor = ''; screen.replaceChildren(); }

      // ---- drawing ----
      const clockEl = h('div', { class: 'party-clock' });
      function drawClock() {
        if (!party?.on) return;
        const startsIn = party.playing ? Math.ceil((party.localAt - Date.now()) / 1000) : 0;
        if (startsIn > 0) clockEl.textContent = `Get ready... ${startsIn}`;
        else clockEl.textContent = (party.playing ? '▶ ' : '⏸ ') + clock(nowPos(party));
        clockEl.classList.toggle('go', startsIn > 0);
      }

      function drawControls() {
        if (!party?.on) return;
        const stream = party.kind === 'stream';
        const pos = nowPos(party);
        const here = [...viewers.values()];
        const hold = party.hold;
        fill(controls,
          hold ? holdCard(hold) : null,
          h('div', { class: 'party-big-row' },
            hold ? null : h('button', { class: 'primary party-play', onclick: () => (party.playing ? pauseAll() : playAll(pos)) },
              party.playing ? '⏸ Pause for everyone' : (stream ? '▶ Start together (3, 2, 1)' : '▶ Play for everyone')),
            h('button', { onclick: () => jumpAll(nowPos(party) - 10) }, '⏪ 10s'),
            h('button', { onclick: () => jumpAll(nowPos(party) + 10) }, '10s ⏩')),
          h('div', { class: 'row-btns' },
            !stream ? h('button', { onclick: () => { applyingUntil = 0; if (player) { player.seek(nowPos(party)); if (party.playing) player.play(); } api.toast('🔄 Synced to the party'); } }, '🔄 Sync me') : null,
            h('button', { onclick: async () => {
              const got = await api.ctx.ui.ask({ title: 'Where are you in the movie?', text: 'Type the time shown on your screen, like 42:10 or 1:05:30. Everyone jumps there.', fields: [{ value: clock(nowPos(party)), placeholder: '42:10' }], ok: 'Go' });
              const s = got && parseClock(got[0]);
              if (s != null) jumpAll(s); else if (got) api.toast('Use minutes:seconds, like 42:10');
            } }, '🕒 Set the time')),
          h('div', { class: 'party-reacts' }, ...REACTIONS.map((e) => h('button', { class: 'icon-btn', onclick: () => react(e, true) }, e))),
          h('p', { class: 'small muted' }, `👀 Here now: ${['You', ...here].join(', ')}`),
          !stream && here.length ? h('p', { class: 'small muted' }, 'If you close this window, the movie pauses for the others until you come back (or they go on without you).') : null);
      }

      // ---- someone dropped out: the "hold" ----
      // Who must agree to go on: everyone watching now (me too), except the missing people.
      const needed = (hold) => [meId, ...viewers.keys()].filter((u) => !hold.missing.includes(u));
      const amHelper = () => [meId, ...viewers.keys()].sort()[0] === meId;

      function holdCard(hold) {
        const missing = names(api, hold.missing);
        const need = needed(hold);
        const yes = need.filter((u) => hold.votes.includes(u));
        const waitingFor = need.filter((u) => !hold.votes.includes(u));
        const iSaid = hold.votes.includes(meId);
        return h('div', { class: 'card party-hold' },
          h('b', {}, `⏸ Paused for everyone: ${missing} ${hold.why === 'lost' ? 'lost the connection' : 'left the party'}.`),
          h('p', { class: 'small' }, 'It starts again by itself (after 3, 2, 1) when they come back and open the party. Or go on without them, if everyone here agrees.'),
          iSaid
            ? h('p', { class: 'small' }, `✅ You said yes. ${waitingFor.length ? `Waiting for ${names(api, waitingFor)} to agree.` : ''}`)
            : h('button', { class: 'primary party-play', onclick: continueWithout }, `▶ Continue without ${missing}`),
          yes.length ? h('p', { class: 'small muted' }, `Said yes: ${names(api, yes)} (${yes.length} of ${need.length})`) : null);
      }

      /** I vote to go on without the missing people. The last "yes" starts the movie again. */
      async function continueWithout() {
        const latest = await api.load(PARTY_KEY); // read the newest votes first, so two votes at once both count
        if (!alive || !latest?.on || !latest.hold) return;
        party = { ...latest, localAt: latest.at };
        const hold = { ...latest.hold, votes: [...new Set([...latest.hold.votes, meId])] };
        if (needed(hold).every((u) => hold.votes.includes(u))) return resume('resume');
        saveTimeline({ hold }, 'vote');
      }

      /** Start again for everyone after 3, 2, 1, from where we paused. */
      function resume(act) {
        saveTimeline({ playing: true, pos: party.pos, at: Date.now() + COUNTDOWN, hold: null }, act);
        draw(); follow();
      }

      /** A watcher is gone (why = 'lost': no connection, 'left': closed the party). */
      function gone(uid, why) {
        if (!viewers.has(uid)) return;
        viewers.delete(uid);
        drawControls();
        if (!party?.on) return;
        const name = api.nameOf(uid);
        // On Netflix & co, closing our window doesn't stop their movie: only a lost connection pauses
        if (!party.playing && !party.hold || why === 'left' && party.kind === 'stream') return api.toast(`👋 ${name} left the watch party`);
        if (party.hold?.missing.includes(uid)) return;
        api.toast(`⏸ ${name} ${why === 'lost' ? 'lost the connection' : 'left'}: the movie pauses for everyone`, 5000);
        if (!amHelper()) { checkHold(); return; } // the helper's device saves the pause
        const old = party.hold;
        const hold = { missing: [...(old?.missing || []), uid], votes: [], why };
        saveTimeline(party.playing ? { playing: false, pos: Math.max(0, nowPos(party)), hold } : { hold }, 'hold');
        draw(); follow();
      }

      /** Everyone still here already said yes (e.g. the last one who hadn't voted left)? Go on. */
      function checkHold() {
        const hold = party?.on && party.hold;
        if (!hold || !hold.votes.length || !amHelper()) return;
        if (needed(hold).every((u) => hold.votes.includes(u))) resume('resume');
      }

      /** I'm back in a party that was waiting for me: take me off the list (and start if nobody else is missing). */
      function imBack() {
        const hold = party?.on && party.hold;
        if (!hold || !hold.missing.includes(meId)) return;
        const missing = hold.missing.filter((u) => u !== meId);
        if (!missing.length) return resume('back');
        saveTimeline({ hold: { ...hold, missing } }, 'back');
      }

      function drawNote() {
        const s = party.service;
        if (party.kind === 'stream') {
          fill(note,
            h('p', {}, `📺 Everyone opens "${party.title}" on ${s?.label || 'their own app'} and waits at the start (or at the same time, if you started already).`),
            h('p', {}, 'Tap ▶ Start together: after 3, 2, 1 everyone presses play at the same moment. Pausing here tells everyone to pause too.'),
            s?.url ? h('a', { class: 'btn small', href: s.url, target: '_blank', rel: 'noopener' }, `🔎 Open ${s.label}`) : null);
        } else if (party.kind === 'file') {
          fill(note, h('p', {}, `📁 Everyone picks their own copy of the same video${party.fileName ? ` ("${party.fileName}")` : ''}. Nothing is uploaded: it stays on your device.`));
        } else fill(note, h('p', { class: 'muted' }, 'Use the buttons below or the player itself: play, pause and jumps happen for everyone.'));
      }

      const clockRow = h('div', { class: 'party-clock-row' });
      function draw() {
        if (!alive) return;
        if (!party?.on) { dropPlayer(); return drawSetup(); }
        const stream = party.kind === 'stream';
        // 1. the layout (only rebuilt for a new party, so a playing video is never re-loaded)
        if (root.dataset.shown !== party.id) {
          root.dataset.shown = party.id;
          const head = h('div', { class: 'party-head' },
            h('div', {}, h('b', {}, `🎬 ${party.title}`), h('small', { class: 'muted' }, ` · started by ${who(party.by)}`)),
            h('button', { class: 'small', onclick: async () => {
              if (!(await api.ctx.ui.confirm('End the watch party?', 'It stops for everyone in the house.', 'End it'))) return;
              api.save({ on: false, title: party.title, endedBy: meId }, PARTY_KEY);
              party = { on: false }; draw();
            } }, '✕ End party'));
          fill(root, head, stage, clockRow, controls, note);
        }
        root.classList.toggle('stream', stream);
        // 2. what's on the screen: the big movie clock, the player, or "pick your file"
        if (stream) {
          if (player) dropPlayer();
          if (!screen.contains(clockEl)) screen.replaceChildren(clockEl);
        } else {
          if (!clockRow.contains(clockEl)) clockRow.replaceChildren(clockEl);
          if (party.kind === 'file' && !player) {
            // the video file is picked on each device, so until I pick mine I see a "pick your file" button
            const input = h('input', { type: 'file', accept: 'video/*', class: 'hidden-input', onchange: () => { const f = input.files?.[0]; if (f) makePlayer(URL.createObjectURL(f)); } });
            fill(screen, h('label', { class: 'party-pick btn primary' }, `📁 Tap to pick your copy of ${party.fileName ? `"${party.fileName}"` : 'the video'}`, input));
          } else if (party.kind !== 'file') makePlayer();
        }
        drawNote(); drawControls(); drawClock();
      }

      // ---- start a party ----
      function drawSetup() {
        const title = h('input', { value: movie?.title || '', placeholder: 'Movie name' });
        const link = h('input', { placeholder: 'Paste a YouTube link or a .mp4 link' });
        const main = movie?.services?.[0];
        const start = (extra) => {
          const name = title.value.trim() || 'Movie night';
          const now = Date.now();
          party = { on: true, id: 'p' + now.toString(36), title: name.slice(0, 80), by: meId, playing: false, pos: 0, at: now, sentAt: now, localAt: now, act: 'start', actBy: meId, ...extra };
          const { localAt, ...shared } = party;
          api.save(shared, PARTY_KEY);
          try { api.ctx.use('chat.send')(`🎉 I started a watch party: "${party.title}"! Tap ⋯ More → 🎬 Watch to join.`); } catch {}
          api.award(3, 'watch party');
          draw();
        };
        root.dataset.shown = '';
        root.classList.remove('stream');
        fill(root,
          h('div', { class: 'card' },
            h('h4', {}, '🎉 Watch a movie together, each on your own screen'),
            h('p', { class: 'small muted' }, 'Like sitting on the same sofa: when anyone presses play or pause, it happens for everyone in the house.'),
            h('label', { class: 'field' }, h('span', {}, 'What are we watching?'), title)),
          h('div', { class: 'card' },
            h('h4', {}, `📺 On ${main?.label || 'Netflix, Disney+ or another app'}`),
            h('p', { class: 'small' }, 'Each person plays it in their own app. We give you a shared movie clock, a 3-2-1 to press play together, and a heads-up when someone pauses.'),
            h('button', { class: 'primary', onclick: () => start({ kind: 'stream', service: main ? { label: main.label, url: main.url } : null }) }, '🎉 Start with a movie clock')),
          h('div', { class: 'card' },
            h('h4', {}, '▶️ A YouTube video or a video link'),
            h('p', { class: 'small' }, 'It plays right here, perfectly in sync. Good for free movies, trailers, shorts and your own videos.'),
            link,
            h('div', { class: 'row-btns' },
              h('button', { class: 'primary', onclick: () => {
                const raw = link.value.trim(); const id = youtubeId(raw);
                if (id) return start({ kind: 'youtube', videoId: id, url: raw });
                if (/^https:\/\/\S+\.(mp4|webm|m4v|mov)(\?\S*)?$/i.test(raw)) return start({ kind: 'link', url: raw });
                api.toast('Paste a YouTube link, or a link that ends in .mp4');
              } }, '🎉 Start with this link'),
              h('a', { class: 'btn small', href: `https://www.youtube.com/results?search_query=${enc((title.value || movie?.title || 'family movie') + ' full movie')}`, target: '_blank', rel: 'noopener' }, '🔎 Find on YouTube'))),
          h('div', { class: 'card' },
            h('h4', {}, '📁 A video file you both have'),
            h('p', { class: 'small' }, 'Each person picks the same file on their own device (nothing is uploaded).'),
            h('label', { class: 'btn' }, '🎉 Pick the file and start', h('input', { type: 'file', accept: 'video/*', class: 'hidden-input', onchange: (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              start({ kind: 'file', fileName: f.name.slice(0, 80) });
              makePlayer(URL.createObjectURL(f));
            } }))),
          h('p', { class: 'small muted' }, 'Tip: start a 📞 Call too, to hear each other laugh.'));
      }

      // ---- emoji reactions ----
      function react(emoji, mine) {
        if (mine) api.send('watch', { act: 'react', emoji });
        const el = h('span', { class: 'party-float', style: `left:${10 + Math.random() * 75}%` }, emoji);
        floaters.append(el);
        setTimeout(() => el.remove(), 2600);
      }

      // ---- someone else changed the party ----
      function remote(v, { fromLoad } = {}) {
        if (!alive || !v) return;
        const was = party;
        // count from when the message arrived on THIS device (phones' clocks may differ a little);
        // a change we only noticed later (catch-up after the phone slept) has to trust the clocks
        party = { ...v, localAt: fromLoad ? v.at : Date.now() + ((v.at || 0) - (v.sentAt || v.at || 0)) };
        if (was?.id !== v.id) dropPlayer(); // a different party: its own video
        if (!v.on) { if (was?.on) api.toast(`🎬 ${who(v.endedBy)} ended the watch party`); draw(); return; }
        if (v.actBy !== meId) {
          const t = clock(v.pos);
          const say = { play: v.kind === 'stream' ? `▶ ${who(v.actBy)} pressed play: get ready to press play at ${t}!` : `▶ ${who(v.actBy)} pressed play`,
            pause: `⏸ ${who(v.actBy)} paused at ${t}${v.kind === 'stream' ? ': pause yours too' : ''}`,
            jump: `⏩ ${who(v.actBy)} jumped to ${t}`,
            hold: v.hold ? `⏸ Paused: waiting for ${names(api, v.hold.missing)}` : null,
            vote: `🙋 ${who(v.actBy)} wants to go on without ${v.hold ? names(api, v.hold.missing) : 'them'}`,
            resume: `▶ Everyone agreed: starting again in 3, 2, 1...`,
            back: v.hold ? `🎉 ${who(v.actBy)} is back! Still waiting for ${names(api, v.hold.missing)}` : `🎉 ${who(v.actBy)} is back! Starting again in 3, 2, 1...` }[v.act];
          if (say) api.toast(say, 4000);
        }
        draw(); follow();
        imBack(); checkHold();
      }

      api.onRemote(remote, PARTY_KEY);
      api.onLive('watch', (e) => {
        if (e.act === 'react') react(e.emoji, false);
        if (e.act === 'hello' || e.act === 'here') { viewers.set(e.from, api.nameOf(e.from)); drawControls(); }
        if (e.act === 'hello') api.send('watch', { act: 'here' });
        if (e.act === 'bye') gone(e.from, 'left');
      });
      // a watcher disappeared from the house (lost connection): wait a few seconds, then pause
      onPeopleChange(api, ({ left }) => {
        for (const uid of left) if (viewers.has(uid)) setTimeout(() => { if (alive && !isOnline(api, uid) && navigator.onLine !== false) gone(uid, 'lost'); }, GRACE);
      });
      api.send('watch', { act: 'hello' });
      api.onClose(() => { alive = false; clearInterval(timer); api.send('watch', { act: 'bye' }); player?.destroy(); });

      api.load(PARTY_KEY).then((v) => {
        // a party that was saved earlier: trust the clocks (best we can do without a live message)
        if (v?.on) party = { ...v, localAt: v.at };
        else party = { on: false };
        draw();
        if (party.hold?.missing.includes(meId)) { api.toast('🎉 Welcome back! The party waited for you.'); setTimeout(() => { if (alive) imBack(); }, 1500); }
      });
      fill(root, h('p', { class: 'muted' }, 'Loading the watch party...'));
      return root;
    },
  },
};

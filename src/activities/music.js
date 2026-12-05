// MUSIC ROOM (owned by Activities): music for the whole house, and dancing together.
//
// 1. Default background music: little songs made right here in the browser with WebAudio
//    (no files, no copyright). The song changes with the moment: cozy when you hang out,
//    upbeat during games, disco at a dance party, soft for memories, dreamy at night, and
//    quiet during a video call. Both partners hear the same beat at the same time (the beat
//    follows the clock), so a dance party feels shared.
// 2. Your own music: pick Spotify, Apple Music or YouTube Music ("connect"), find a song,
//    paste its share link and "Put it on". The whole house sees it in a small player on the
//    left of the screen. We never log in to your account: the official player of that service
//    uses your login in this browser (logged in = full songs, not logged in = short previews).
// 3. Remove any music: 🔇 turns ALL music off on my device, "Default music: Off" keeps songs
//    but stops the made-up ones, "Not for me" hides a song on my device, ✕ takes it off for everyone.
// 4. Dance: 🪩 Dance together starts World's dance party (disco ball, everyone dances), 💃 just me.
//
// Shared data: backend state 'house:music' = { now: songId|null, songs: Song[], people: { [userId]: service } }
//   Song = { id, by, service, url, embed, title, at }
// My own settings (this device only): localStorage 'ourplace:music' = { off, volume, track, hidden: [songId] }

export const MUSIC_KEY = 'house:music';
const LS = 'ourplace:music';
const PARTY_LENGTH = 60 * 1000;

const fill = (el, ...kids) => el.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));
const enc = encodeURIComponent;

// ---------- the services you can "connect" ----------
export const SERVICES = {
  spotify: { label: 'Spotify', icon: '🟢', color: '#1db954', search: (q) => `https://open.spotify.com/search/${enc(q)}`, height: 152 },
  apple: { label: 'Apple Music', icon: '🍎', color: '#fa2d48', search: (q) => `https://music.apple.com/search?term=${enc(q)}`, height: 175 },
  youtube: { label: 'YouTube Music', icon: '▶️', color: '#ff0000', search: (q) => `https://music.youtube.com/search?q=${enc(q)}`, height: 158 },
};

/** Turn a share link into the official player link. Returns { service, embed } or null. */
export function parseSongLink(raw) {
  let u; try { u = new URL(String(raw).trim()); } catch { return null; }
  const host = u.hostname.replace(/^www\./, '');
  if (host === 'open.spotify.com') {
    // https://open.spotify.com/(intl-it/)track/ID  (also album, playlist, artist, episode)
    const m = u.pathname.match(/\/(track|album|playlist|artist|episode|show)\/([A-Za-z0-9]+)/);
    return m ? { service: 'spotify', embed: `https://open.spotify.com/embed/${m[1]}/${m[2]}` } : null;
  }
  if (host === 'music.apple.com' || host === 'embed.music.apple.com') {
    // https://music.apple.com/us/album/name/123?i=456 -> same path on embed.music.apple.com
    return /\/(album|playlist|song|station)\//.test(u.pathname) ? { service: 'apple', embed: `https://embed.music.apple.com${u.pathname}${u.search}` } : null;
  }
  if (['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'].includes(host)) {
    const id = host === 'youtu.be' ? u.pathname.slice(1) : u.searchParams.get('v');
    const list = u.searchParams.get('list');
    if (id && /^[\w-]{6,20}$/.test(id)) return { service: 'youtube', embed: `https://www.youtube-nocookie.com/embed/${id}` };
    if (list && /^[\w-]+$/.test(list)) return { service: 'youtube', embed: `https://www.youtube-nocookie.com/embed/videoseries?list=${list}` };
  }
  return null;
}

// ---------- the made-up default songs ----------
// Notes are MIDI numbers (60 = middle C). chords: one per bar. arp: 16 steps, a number = which chord
// note (+3 = one octave up), '.' = rest. Drum lines: x = hit. bass: x = root note on that step.
export const TRACKS = {
  cozy: { name: 'Cozy afternoon', emoji: '☕', bpm: 78, wave: 'triangle', pad: 'sine',
    chords: [[53, 57, 60, 64], [50, 53, 57, 60], [46, 50, 53, 57], [48, 52, 55, 58]],
    arp: '0.2.1.3.2.1.0...', kick: 'x.......x.x.....', snare: '....x.......x...', hat: '..x...x...x...x.', bass: 'x.......x.......' },
  game: { name: 'Game night', emoji: '🎲', bpm: 120, wave: 'square', pad: 'triangle',
    chords: [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]],
    arp: '0120312031203120', kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', bass: 'x..x..x.x..x..x.' },
  disco: { name: 'Disco floor', emoji: '🪩', bpm: 118, wave: 'sawtooth', pad: 'triangle',
    chords: [[57, 60, 64, 67], [50, 53, 57, 60], [55, 59, 62, 65], [48, 52, 55, 59]],
    arp: '..0...1...2...3.', kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', bass: 'x.x.x.x.x.x.x.x.', octaveBass: true },
  memories: { name: 'Memory lane', emoji: '🖼️', bpm: 66, wave: 'sine', pad: 'sine',
    chords: [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]],
    arp: '0.1.2.4.3.2.1...', kick: '', snare: '', hat: '', bass: 'x...............' },
  night: { name: 'Starry night', emoji: '🌙', bpm: 60, wave: 'sine', pad: 'triangle',
    chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
    arp: '0...2...4...2...', kick: '', snare: '', hat: '', bass: 'x...............' },
};
// Which default song goes with which moment
const MOMENT_TRACK = { hangout: 'cozy', game: 'game', party: 'disco', memories: 'memories', night: 'night', call: null };
const MOMENT_LABEL = { hangout: 'hanging out', game: 'game time', party: 'dance party', memories: 'memories', night: 'night time', call: 'video call or movie (quiet)' };

const midiHz = (n) => 440 * Math.pow(2, (n - 69) / 12);

/** A tiny step sequencer. play(trackId | null) switches song with a short fade. */
function createSynth() {
  let ac = null, master = null, noise = null, timer = null;
  let track = null, step = 0, nextT = 0, volume = 0.6;
  function setup() {
    if (ac) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ac = new AC(); } catch { return false; }
    master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
    // one second of white noise for the drums
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }
  const level = () => 0.16 * volume; // keep it soft: it's BACKGROUND music
  function tone(freq, t, len, wave, gain, attack = 0.01) {
    const o = ac.createOscillator(); const g = ac.createGain();
    o.type = wave; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + len + 0.05);
  }
  function drum(kind, t) {
    if (kind === 'kick') {
      const o = ac.createOscillator(); const g = ac.createGain();
      o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
      g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.25);
      return;
    }
    const src = ac.createBufferSource(); src.buffer = noise;
    const f = ac.createBiquadFilter(); const g = ac.createGain();
    f.type = kind === 'hat' ? 'highpass' : 'bandpass'; f.frequency.value = kind === 'hat' ? 7000 : 1800;
    const len = kind === 'hat' ? 0.04 : 0.12;
    g.gain.setValueAtTime(kind === 'hat' ? 0.18 : 0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    src.connect(f); f.connect(g); g.connect(master); src.start(t); src.stop(t + len + 0.02);
  }
  function playStep(tr, s, t, stepLen) {
    const pos = s % 16; const chord = tr.chords[Math.floor(s / 16) % tr.chords.length];
    const hit = (line) => line && line[pos] === 'x';
    if (pos === 0) chord.forEach((n) => tone(midiHz(n), t, stepLen * 16, tr.pad, 0.05, 0.4)); // soft chord pad
    const a = tr.arp[pos];
    if (a && a !== '.') { const i = +a; tone(midiHz(chord[i % chord.length] + 12 * (1 + Math.floor(i / chord.length))), t, stepLen * 2.2, tr.wave, tr.wave === 'sine' ? 0.14 : 0.06); }
    if (hit(tr.bass)) tone(midiHz(chord[0] - 24 + (tr.octaveBass && pos % 4 === 2 ? 12 : 0)), t, stepLen * 1.6, 'triangle', 0.22);
    if (hit(tr.kick)) drum('kick', t);
    if (hit(tr.snare)) drum('snare', t);
    if (hit(tr.hat)) drum('hat', t);
  }
  function tick() {
    if (!track || !ac) return;
    const tr = TRACKS[track]; const stepLen = 60 / tr.bpm / 4;
    while (nextT < ac.currentTime + 0.25) { playStep(tr, step, nextT, stepLen); step++; nextT += stepLen; }
  }
  function sync() {
    // the beat follows the wall clock, so two phones that play the same song are on the same step
    const tr = TRACKS[track]; const stepLen = 60 / tr.bpm / 4;
    const wall = Date.now() / 1000; step = Math.ceil(wall / stepLen);
    nextT = ac.currentTime + (step * stepLen - wall);
  }
  return {
    /** Call from a tap: browsers only allow sound after the person touched the page. */
    unlock() { if (setup() && ac.state === 'suspended') ac.resume().catch(() => {}); },
    get ready() { return !!ac && ac.state === 'running'; },
    setVolume(v) { volume = v; if (ac && track) master.gain.setTargetAtTime(level(), ac.currentTime, 0.1); },
    play(id) {
      const want = id && TRACKS[id] ? id : null;
      if (want === track) return;
      if (!setup()) return;
      const now = ac.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0, now, 0.25); // fade out the old song
      clearInterval(timer); timer = null;
      const old = track; track = want;
      if (!want) return;
      setTimeout(() => {
        if (track !== want) return;
        sync();
        master.gain.cancelScheduledValues(ac.currentTime);
        master.gain.setTargetAtTime(level(), ac.currentTime, 0.4); // fade in the new one
        timer = setInterval(tick, 60); tick();
      }, old ? 900 : 0);
    },
    get track() { return track; },
  };
}

// ---------- the music room module ----------
/**
 * Starts the background music + mini player. Returns { panel, activity(id), mini }.
 * momentOf(activityId) -> 'game' | 'memories' | 'call' | null tells us what an open panel is.
 */
export function initMusic(ctx, { momentOf }) {
  const { bus, store, backend, ui } = ctx;
  const { h } = ui;
  const synth = createSynth();

  // my settings on this device
  const mine = (() => { try { return { off: false, volume: 0.6, track: 'auto', hidden: [], ...JSON.parse(localStorage.getItem(LS) || '{}') }; } catch { return { off: false, volume: 0.6, track: 'auto', hidden: [] }; } })();
  const saveMine = () => { try { localStorage.setItem(LS, JSON.stringify(mine)); } catch { /* private mode */ } };

  let shared = { now: null, songs: [], people: {} }; // the house's music (backend state)
  let openAct = null;    // which activity panel is open (for the moment)
  let partyUntil = 0;    // a dance party is on in my room until then
  const listeners = new Set(); // open music panels that want to redraw

  // ----- which moment is it? -----
  function moment() {
    if (partyUntil > Date.now()) return 'party';
    const m = openAct && momentOf(openAct);
    if (m) return m;
    const hr = new Date().getHours();
    return hr >= 21 || hr < 6 ? 'night' : 'hangout';
  }
  const currentSong = () => {
    const s = shared.songs.find((x) => x.id === shared.now);
    return s && !mine.hidden.includes(s.id) ? s : null;
  };
  /** The default song that should play right now (null = silence). */
  function defaultTrack() {
    if (mine.off || mine.track === 'off' || !store.get().house) return null;
    if (currentSong()) return null; // someone's song is on: the made-up music steps aside
    if (mine.track !== 'auto') return mine.track;
    return MOMENT_TRACK[moment()];
  }
  function refresh() {
    synth.setVolume(mine.volume);
    synth.play(store.get().house ? defaultTrack() : null);
    renderMini();
    for (const fn of listeners) fn();
  }

  // Sound may only start after a tap. The first tap anywhere starts the music.
  addEventListener('pointerdown', () => { if (!synth.ready) { synth.unlock(); refresh(); } }, true);

  // ----- the shared state -----
  async function load() {
    const s = store.get(); if (!s.house) return;
    try { shared = { now: null, songs: [], people: {}, ...((await backend.getState(s.house.id, MUSIC_KEY)) || {}) }; } catch { /* keep the old */ }
    refresh();
  }
  /** change(shared) -> new shared. Shown at once, then applied to the NEWEST saved music state,
   *  so two people adding songs at the same time both keep theirs. */
  async function saveShared(change) {
    const s = store.get(); if (!s.house) return;
    const empty = { now: null, songs: [], people: {} };
    shared = change(shared); refresh();
    let latest = shared;
    try { latest = { ...empty, ...((await backend.getState(s.house.id, MUSIC_KEY)) || {}) }; } catch { /* offline: use what we have */ }
    const next = change(latest);
    shared = next; refresh();
    await backend.setState(s.house.id, MUSIC_KEY, next);
    ctx.use('live.send')?.({ type: 'state', key: MUSIC_KEY, value: next });
  }
  bus.on('house:entered', () => { partyUntil = 0; load(); checkParty(); });
  // the phone woke up / the Wi-Fi came back: we may have missed a song change, read it again
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  addEventListener('online', () => load());
  bus.on('house:left', () => { shared = { now: null, songs: [], people: {} }; refresh(); });
  bus.on('live:state', (e) => {
    if (e.key !== MUSIC_KEY) return;
    const before = shared.now; shared = { now: null, songs: [], people: {}, ...(e.value || {}) };
    const s = currentSong();
    if (s && s.id !== before && s.by !== store.get().me?.id) ui.toast(`🎵 ${nameOf(s.by)} put on a song! The player is on the left.`, 5000);
    refresh();
  });

  // ----- is there a dance party in my room? (World runs the party, we only follow it) -----
  async function checkParty() {
    const s = store.get(); if (!s.house || !s.roomId) return;
    let until = partyUntil;
    try { const v = await backend.getState(s.house.id, `party:${s.roomId}`); until = v?.until || 0; } catch { /* ignore */ }
    const was = partyUntil > Date.now(), is = until > Date.now();
    partyUntil = until;
    if (was !== is || !lastChecked) refresh(); // only redraw when the party started or ended
    lastChecked = true;
  }
  bus.on('live:party', (e) => { if (e.roomId === store.get().roomId) { partyUntil = e.until || 0; refresh(); } });
  let lastRoom = null, lastChecked = false;
  store.subscribe((st) => { if (st.roomId !== lastRoom) { lastRoom = st.roomId; checkParty(); } else renderMini(); });
  // a party started from the 😊 menu doesn't tell us, so look every few seconds (cheap) and when it ends
  setInterval(() => { if (!document.hidden && store.get().house) checkParty(); }, 8000);

  const nameOf = (uid) => store.get().house?.members?.[uid]?.name || 'Someone';

  // ----- dancing -----
  function danceTogether() {
    if (!ctx.has('world.party')) return ui.toast('The dance floor is not ready yet');
    const party = ctx.use('world.party');
    const wasOn = partyUntil > Date.now();
    party();
    partyUntil = wasOn ? 0 : Date.now() + PARTY_LENGTH; // what World just did
    refresh();
    if (!wasOn) ui.closePanel(); // the panel fills the screen: get it out of the way to see the dancing
  }
  const musicRoom = () => store.get().house?.rooms?.find((r) => /music|party|disco|dance|karaoke/i.test(r.name));

  // ----- the mini player on the left of the screen (always one tap from mute) -----
  let collapsed = false;
  const frameBox = h('div', { class: 'music-frame' });
  let frameSrc = '';
  const miniLabel = h('button', { class: 'music-mini-label', onclick: () => ctx.use('activities.open')?.('music', { key: MUSIC_KEY }) });
  const muteBtn = h('button', { class: 'music-mini-btn', 'aria-label': 'Music on or off', onclick: () => { mine.off = !mine.off; saveMine(); synth.unlock(); refresh(); ui.toast(mine.off ? '🔇 All music off (on this device)' : '🔊 Music on'); } });
  const foldBtn = h('button', { class: 'music-mini-btn', 'aria-label': 'Show or hide the player', onclick: () => { collapsed = !collapsed; renderMini(); } });
  const mini = h('div', { class: 'music-mini' }, frameBox, h('div', { class: 'music-mini-bar' }, miniLabel, foldBtn, muteBtn));
  // put it under the panels and screens, so an open panel covers it (but the song keeps playing)
  const sheetLayer = ui.root.querySelector('.sheet-layer');
  if (sheetLayer) ui.root.insertBefore(mini, sheetLayer); else ui.root.append(mini);

  function renderMini() {
    const s = store.get();
    const show = !!s.house && s.mode !== 'build';
    mini.style.display = show ? '' : 'none';
    const song = !mine.off ? currentSong() : null;
    // the song's player: only (re)load the iframe when the song changes, so it keeps playing
    const src = song ? song.embed : '';
    if (src !== frameSrc) {
      frameSrc = src;
      fill(frameBox, src ? h('iframe', { src, title: 'Music player', loading: 'lazy', allow: 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture', height: String(SERVICES[song.service]?.height || 152) }) : null);
    }
    frameBox.classList.toggle('folded', !song || collapsed);
    foldBtn.style.display = song ? '' : 'none';
    foldBtn.textContent = collapsed ? '▴' : '▾';
    muteBtn.textContent = mine.off ? '🔇' : '🔊';
    const tr = synth.track && TRACKS[synth.track];
    miniLabel.textContent = mine.off ? '🎵 Music off' : song ? `🎧 ${song.title}` : tr ? `${tr.emoji} ${tr.name}` : synth.ready || mine.track === 'off' ? '🎵 Quiet' : '🎵 Tap to start music';
    mini.classList.toggle('has-song', !!song && !collapsed);
  }

  // ----- the Music room panel -----
  function panel(api) {
    const root = h('div', { class: 'music' });
    const me = api.me?.id;
    const query = h('input', { placeholder: 'Song or artist', 'aria-label': 'Song or artist' });
    const link = h('input', { placeholder: 'Paste the song link here', 'aria-label': 'Song link', inputmode: 'url' });
    const title = h('input', { placeholder: 'Song name (optional)', 'aria-label': 'Song name' });

    async function putOn() {
      const p = parseSongLink(link.value);
      if (!p) return api.toast('That link does not look like a Spotify, Apple Music or YouTube song. Tap Share → Copy link in the app.');
      let name = title.value.trim();
      if (!name) { try { const prev = await api.linkPreview(link.value.trim()); name = prev?.title || ''; } catch { /* demo has no previews */ } }
      const song = { id: 's' + Date.now().toString(36), by: me, service: p.service, url: link.value.trim(), embed: p.embed, title: (name || `${SERVICES[p.service].label} song`).slice(0, 60), at: Date.now() };
      mine.off = false; saveMine();
      await saveShared((sh) => ({ ...sh, songs: [song, ...sh.songs].slice(0, 12), now: song.id })); // keep the last 12
      link.value = ''; title.value = '';
      api.toast('🎵 It\'s on! Tap ▶ on the player on the left.');
      api.award(1, 'putting on a song');
    }

    function render() {
      const song = currentSong();
      const tr = synth.track && TRACKS[synth.track];
      const myService = shared.people?.[me];
      const room = musicRoom();
      const partyOn = partyUntil > Date.now();
      fill(root,
        // what's playing + the big off switch
        h('div', { class: 'card music-now' },
          h('div', { class: 'music-now-title' }, mine.off ? '🔇 Music is off on this device'
            : song ? `🎧 ${song.title}` : tr ? `${tr.emoji} ${tr.name}` : synth.ready ? '🤫 Quiet right now' : '🎵 Tap anywhere to start the music'),
          h('p', { class: 'muted' }, mine.off ? 'Nothing plays here. Others still hear their music.'
            : song ? `Put on by ${song.by === me ? 'you' : nameOf(song.by)} · ${SERVICES[song.service]?.label}. Press ▶ in the player on the left.`
              : mine.track === 'auto' ? `Default music, it changes with the moment (now: ${MOMENT_LABEL[moment()]}).` : 'Default music, you picked this one.'),
          h('div', { class: 'row-btns' },
            h('button', { class: mine.off ? 'primary' : '', onclick: () => { mine.off = !mine.off; saveMine(); synth.unlock(); refresh(); } }, mine.off ? '🔊 Turn music on' : '🔇 All music off'),
            song ? h('button', { onclick: () => { mine.hidden = [...mine.hidden, song.id].slice(-30); saveMine(); refresh(); api.toast('Hidden on your device'); } }, '🙉 Not for me') : null,
            song ? h('button', { onclick: () => saveShared((sh) => ({ ...sh, now: null })) }, '✕ Take it off for everyone') : null),
          h('label', { class: 'music-vol' }, '🔉', h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(mine.volume), 'aria-label': 'Volume of the default music',
            oninput: (e) => { mine.volume = +e.target.value; saveMine(); synth.setVolume(mine.volume); } }), '🔊')),

        // dance together
        h('div', { class: 'card' },
          h('h4', {}, '💃 Dance together'),
          h('p', { class: 'muted' }, 'Everyone in your room dances under a disco ball for a minute, with disco music.'),
          h('div', { class: 'row-btns' },
            h('button', { class: 'primary', onclick: () => { synth.unlock(); danceTogether(); } }, partyOn ? '⏹ Stop the party' : '🪩 Dance party'),
            h('button', { onclick: () => { api.close(); ctx.use('world.emote')?.('dance'); } }, '💃 Just me'),
            room && room.id !== store.get().roomId ? h('button', { onclick: () => { api.close(); ctx.use('world.goToRoom')?.(room.id); } }, `🚶 Go to ${room.name}`) : null)),

        // connect + pick a song
        h('div', { class: 'card' },
          h('h4', {}, '🎧 Your music'),
          h('p', { class: 'muted' }, myService ? `You use ${SERVICES[myService].label}. ` : 'Which app do you use? ',
            'We never see your password: the player uses your login in this browser (logged in = full songs, otherwise short previews).'),
          h('div', { class: 'chips music-chips' }, ...Object.entries(SERVICES).map(([id, sv]) =>
            h('button', { class: 'chip' + (myService === id ? ' active' : ''), onclick: () => saveShared((sh) => ({ ...sh, people: { ...sh.people, [me]: id } })) }, `${sv.icon} ${sv.label}`))),
          h('div', { class: 'music-step' }, h('b', {}, '1.'), ' Find a song', h('div', { class: 'music-row' }, query,
            h('button', { onclick: () => { const q = query.value.trim(); window.open(SERVICES[myService || 'spotify'].search(q || 'love songs'), '_blank', 'noopener'); } }, '🔍 Find'))),
          h('div', { class: 'music-step' }, h('b', {}, '2.'), ' In the app tap Share → Copy link, then paste it', link, title,
            h('div', { class: 'row-btns' }, h('button', { class: 'primary', onclick: putOn }, '▶ Put it on')))),

        // the house playlist
        shared.songs.length ? h('div', { class: 'card' },
          h('h4', {}, '📻 House playlist'),
          ...shared.songs.map((s) => h('div', { class: 'music-song' + (s.id === shared.now ? ' playing' : '') },
            h('span', { class: 'music-song-name' }, `${SERVICES[s.service]?.icon || '🎵'} ${s.title}`, h('small', { class: 'muted' }, ` · ${s.by === me ? 'you' : nameOf(s.by)}`)),
            s.id === shared.now ? h('span', { class: 'music-tag' }, 'on now')
              : h('button', { class: 'small', 'aria-label': 'Play this', onclick: () => { mine.hidden = mine.hidden.filter((x) => x !== s.id); saveMine(); saveShared((sh) => ({ ...sh, now: s.id })); } }, '▶'),
            h('button', { class: 'small', 'aria-label': 'Remove this song', onclick: () => saveShared((sh) => ({ ...sh, songs: sh.songs.filter((x) => x.id !== s.id), now: sh.now === s.id ? null : sh.now })) }, '🗑')))) : null,

        // the default music
        h('div', { class: 'card' },
          h('h4', {}, '🎼 Default music'),
          h('p', { class: 'muted' }, 'Made right here, free to use. "Auto" changes it with what you are doing. Only on this device.'),
          h('div', { class: 'chips music-chips' },
            [['auto', '✨ Auto'], ...Object.entries(TRACKS).map(([id, t]) => [id, `${t.emoji} ${t.name}`]), ['off', '🚫 Off']].map(([id, label]) =>
              h('button', { class: 'chip' + (mine.track === id ? ' active' : ''), onclick: () => { mine.track = id; saveMine(); synth.unlock(); refresh(); } }, label)))),
      );
    }
    // redraw when something changes, but not while you are typing in a box (it would lose your text cursor)
    const redraw = () => { if (!root.contains(document.activeElement) || document.activeElement.tagName !== 'INPUT' || document.activeElement.type === 'range') render(); };
    listeners.add(redraw); api.onClose(() => listeners.delete(redraw));
    render();
    return root;
  }

  return {
    panel,
    /** index.js tells us which activity panel is open (null = closed), to pick the moment's music. */
    activity(id) { openAct = id; refresh(); },
  };
}

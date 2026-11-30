// SEAT HELPERS (owned by Activities): fair play for the two-player games (games.js, duel.js),
// when people come and go.
//  - dot(api, uid)               " 🟢" online now / " 💤" away, shown next to a player's name
//  - followOpponent(api, get, redraw)   toast + redraw when the other player leaves or comes back
//  - newer(api, st)              the saved game, if someone changed it since I last looked (else null):
//                                checked before every move, so two moves at once never erase each other
//  - awayCard(api, st, name)     "💤 Marco is away, your move is saved" + 👋 Remind them (house chat)
//  - giveUp / safeNewGame        buttons that ask first, so nobody wipes a game by mistake
// Saved game shapes all have { players: [a, b], turn?, winner, draw, moves?, startedAt }.

import { isOnline, onPeopleChange } from './together.js';

const human = (p) => !!p && p !== 'bot';
const over = (st) => !!(st && (st.winner || st.draw));
/** The other player of a game I play in (a person, not the bot), or null. */
export const opponentOf = (api, st) => (st?.players?.includes(api.me.id) ? st.players.find((p) => human(p) && p !== api.me.id) || null : null);

export const dot = (api, uid) => (!human(uid) || uid === api.me.id ? '' : isOnline(api, uid) ? ' 🟢' : ' 💤');

export function followOpponent(api, getSt, redraw) {
  onPeopleChange(api, ({ left, came }) => {
    const st = getSt();
    const opp = opponentOf(api, st);
    if (!opp) return;
    if (!over(st) && left.includes(opp)) api.toast(`💤 ${api.nameOf(opp)} left. The game is saved: you can both keep playing later.`, 4500);
    if (!over(st) && came.includes(opp)) api.toast(`🟢 ${api.nameOf(opp)} is back!`);
    if (left.includes(opp) || came.includes(opp)) redraw();
  });
}

/** The newest saved game if it's not the one on my screen anymore (someone moved or restarted), else null. */
export async function newer(api, st) {
  let latest; try { latest = await api.load(); } catch { return null; }
  if (!latest || !st) return null;
  const same = latest.startedAt === st.startedAt && (latest.moves || 0) === (st.moves || 0)
    && JSON.stringify(latest.scores || null) === JSON.stringify(st.scores || null);
  return same ? null : latest;
}

let lastRemind = 0;
/** Under the board while I wait for someone who is away. */
export function awayCard(api, st, gameName) {
  const { h } = api;
  if (!st || over(st)) return null;
  const waitingOn = st.turn != null ? st.players[st.turn] : opponentOf(api, st);
  if (!human(waitingOn) || waitingOn === api.me.id || !st.players.includes(api.me.id) || isOnline(api, waitingOn)) return null;
  const name = api.nameOf(waitingOn);
  return h('div', { class: 'gm-away small' },
    h('span', {}, `💤 ${name} is away. Everything is saved: they can play when they come back.`),
    h('button', { class: 'small', onclick: () => {
      if (Date.now() - lastRemind < 60000) return api.toast('You reminded them a moment ago 🙂');
      lastRemind = Date.now();
      try { api.ctx.use('chat.send')(`👋 ${name}, it's your turn in ${gameName}!`); api.toast('Reminder sent in the house chat'); } catch { api.toast('Chat is not ready'); }
    } }, '👋 Remind them'));
}

/** 🏳️ Give up: only in a game against a person, while it is still going. */
export function giveUpButton(api, st, finish) {
  const opp = opponentOf(api, st);
  if (!opp || over(st)) return null;
  return api.h('button', { class: 'small', onclick: async () => {
    if (!(await api.ctx.ui.confirm('Give up this game?', `${api.nameOf(opp)} wins.`, 'Give up'))) return;
    finish(opp);
  } }, '🏳️ Give up');
}

/** Start a new game, but ask first if it would end a game two people are playing. */
export async function safeNewGame(api, st, start) {
  const both = st?.players?.filter(human) || [];
  if (st && !over(st) && both.length === 2 && (st.moves || st.scores?.some((x) => x != null))) {
    const who = both.map((p) => (p === api.me.id ? 'you' : api.nameOf(p))).join(' and ');
    if (!(await api.ctx.ui.confirm('Start a new game?', `The game between ${who} is not finished. It ends for both.`, 'New game'))) return;
  }
  start();
}

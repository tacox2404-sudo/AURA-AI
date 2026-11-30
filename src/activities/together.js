// TOGETHER HELPERS (owned by Activities): small tools that make shared activities behave
// well when people come and go.
//  - isOnline(api, userId)      is this person in the house right now? (from live presence)
//  - onPeopleChange(api, fn)    fn({ left, came }) when someone goes offline or comes back
//  - politeRedraw(root, draw)   a redraw that waits while you are typing in a box, so a change
//                               made by someone else never wipes what you are writing
//  - names(api, ids)            "You, Marco and Sara"

/** Everyone online right now (me included), as a sorted, comma-joined string. */
function onlineKey(api) {
  const ids = new Set((api.ctx.store.get().players || []).map((p) => p.userId));
  ids.add(api.me.id);
  return [...ids].sort().join(',');
}

export const isOnline = (api, uid) => !!uid && (uid === api.me.id || (api.ctx.store.get().players || []).some((p) => p.userId === uid));

/** Call fn({ left: [ids], came: [ids] }) whenever the list of online people changes (until the panel closes). */
export function onPeopleChange(api, fn) {
  let key = onlineKey(api);
  const off = api.ctx.store.subscribe(() => {
    const k = onlineKey(api);
    if (k === key) return; // presence also changes when people just walk around: ignore that
    const before = new Set(key.split(',')), now = new Set(k.split(','));
    key = k;
    try { fn({ left: [...before].filter((u) => !now.has(u)), came: [...now].filter((u) => !before.has(u)) }); } catch (e) { console.error(e); }
  });
  api.onClose(off);
}

/** Returns redraw(): draws now, or (if I'm typing in a box inside root) right after I leave the box. */
export function politeRedraw(root, draw) {
  let waiting = false;
  return function redraw() {
    const a = document.activeElement;
    const typing = a && root.contains(a) && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !['checkbox', 'radio', 'file', 'button'].includes(a.type)));
    if (!typing) return draw();
    if (waiting) return;
    waiting = true;
    // wait a moment after leaving the box, so a tap on a button next to it still works
    a.addEventListener('blur', () => setTimeout(() => { waiting = false; if (root.isConnected) draw(); }, 400), { once: true });
  };
}

/** "You", "You and Marco", "You, Marco and Sara" */
export function names(api, ids) {
  const list = ids.map((u) => (u === api.me.id ? 'You' : api.nameOf(u)));
  return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0] || 'nobody';
}

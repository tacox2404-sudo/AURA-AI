// OUTSIDE LINKS (owned by Activities): make "open Netflix / Google / YouTube" links work everywhere.
// Some places that show our game (an app's built-in browser, a preview frame, some phones) quietly
// block new tabs, so tapping a link did nothing. outLinks(root, api) watches every link in a panel
// that opens a new tab: it tries to open it, and if that was blocked it shows the link with a
// "Copy link" button and an "Open here" button instead, so you are never stuck.

export function outLinks(root, api) {
  root.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[target="_blank"]');
    if (!a || !root.contains(a)) return;
    e.preventDefault();
    let win = null;
    try { win = window.open(a.href, '_blank'); } catch {}
    if (win) { try { win.opener = null; } catch {} return; }
    blocked(a.href, api);
  });
}

function blocked(url, api) {
  const { h } = api;
  const box = h('div', { class: 'modal-layer', style: 'position:fixed;z-index:9999' },
    h('div', { class: 'modal' },
      h('h3', {}, '🔗 Open this link'),
      h('p', { class: 'muted' }, 'This screen did not let us open a new tab. Copy the link and paste it in your browser, or open it here (you can come back with the Back button).'),
      h('input', { value: url, readonly: true, onclick: (ev) => ev.target.select() }),
      h('div', { class: 'row-btns' },
        h('button', { onclick: () => box.remove() }, 'Close'),
        h('button', { onclick: async () => {
          try { await navigator.clipboard.writeText(url); api.toast('📋 Link copied: paste it in your browser'); }
          catch { api.toast('Select the link above and copy it'); }
        } }, '📋 Copy link'),
        h('button', { class: 'primary', onclick: () => { try { window.top.location.href = url; } catch { window.location.href = url; } } }, 'Open here'))));
  document.body.append(box);
}

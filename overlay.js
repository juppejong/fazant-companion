const box = document.getElementById('box');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const img = (u, title) => `<img ${title ? `title="${esc(title)}" ` : ''}src="${esc(u)}" alt="">`;

let preset = null, live = null;

function fmt(sec) { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }

// goudbalk: hoeveel van de prijs je al hebt
function bar(a, alert) {
  if (!a || !a.cost || (alert && alert.part)) return '';
  const pct = Math.max(4, Math.min(100, Math.round(((a.cost - (a.missing || 0)) / a.cost) * 100)));
  return `<span class="gbar"><i style="width:${pct}%"></i></span>`;
}

function render() {
  const keep = box.classList.contains('move');
  let html = '';
  const alert = live && live.alert, spikes = (live && live.spikes) || [];
  box.classList.toggle('alert', !!alert);
  box.classList.toggle('spiking', !!spikes.length);
  html += '<img class="logo" src="build/icon.png" alt="">';
  html += '<div class="sep"></div>';
  if (live && live.items && live.items.length) {
    const [a, ...rest] = live.items;
    const eta = alert ? `<b>${esc(alert.dead ? 'Koop nu!' : 'Genoeg goud!')}</b><span>${esc(alert.part ? alert.name + ' (onderdeel)' : 'terug en kopen')}</span>` : a.missing ? (a.eta != null ? `<b>over ~${fmt(a.eta)}</b><span>nog ${a.missing} goud</span>` : `<b>nog ${a.missing} goud</b><span>tijd onbekend</span>`) : '<b>Nu kopen!</b><span>je hebt genoeg goud</span>';
    html += `<div class="seg"><span class="lbl">Koop</span><div class="it first">${alert && alert.part ? img(alert.img, alert.name) : img(a.img, a.name)}</div><div class="eta ${a.missing && !alert ? '' : 'ok'}">${eta}${bar(a, alert)}${a.stats && !(alert && alert.part) ? `<span class="st">${esc(a.stats)}</span>` : ''}</div></div>`;
    if (rest.length) html += `<div class="seg">${rest.map((r) => `<div class="it rest">${img(r.img, r.name)}</div>`).join('')}</div>`;
  } else if (live && live.done) {
    html += '<div class="eta ok"><b>✓ Build compleet</b><span>alles gekocht</span></div>';
  } else if (preset && preset.buy && preset.buy.length) {
    html += `<div class="seg"><span class="lbl">Build</span>${preset.buy.map((u) => `<div class="it">${img(u)}</div>`).join('')}</div>`;
  } else if (!preset) {
    html += '<div class="empty">Nog geen preset toegepast.</div>';
  }
  if (spikes.length) html += `<div class="sep"></div><div class="spike ${esc(spikes[spikes.length - 1].kind)}"><span class="bolt">⚡</span><span>${esc(spikes[spikes.length - 1].text)}</span></div>`;
  if (live && live.clock) html += `<div class="clock">${esc(live.clock)}</div>`;
  html += '<div class="hint">Sleep om te verplaatsen · Ctrl+Alt+M of Ctrl+Shift+F10 als je klaar bent</div>';
  box.innerHTML = html;
  box.classList.toggle('move', keep);
}

window.ov.onData((d) => { preset = d; render(); });
window.ov.onLive((d) => { live = d; render(); });
window.ov.onMove((on) => box.classList.toggle('move', on));
render();

// Live scherm: live statistieken in een eigen venster (bedoeld voor een tweede scherm). Krijgt elke 2 seconden gegevens van de app.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const img = (u, t, cls) => (u ? `<img ${cls ? `class="${cls}" ` : ''}${t ? `title="${esc(t)}" ` : ''}src="${esc(u)}" alt="">` : '');
const fmt = (sec) => { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
const n1 = (v) => (v == null || !isFinite(v) ? '–' : v.toFixed(1));
const gk = (v) => (Math.abs(v) >= 1000 ? (v / 1000).toFixed(1).replace('.0', '') + 'k' : String(Math.round(v)));
const ago = (ts) => { const m = Math.round((Date.now() - ts) / 60000); return m < 60 ? `${m} min geleden` : m < 1440 ? `${Math.round(m / 60)} uur geleden` : Math.round(m / 1440) === 1 ? 'gisteren' : `${Math.round(m / 1440)} dagen geleden`; };

let mode = '';

function header(d) {
  const left = `<img class="logo" src="build/icon.png" alt=""><div><h1>Fazant Champions · Live</h1><div class="sub">${d && d.inGame ? esc(d.me.name) + (d.preset ? ' · ' + esc(d.preset) : ' · geen preset') : 'Statistieken op je tweede scherm'}</div></div>`;
  if (!d || !d.inGame) return `${left}<span class="pill wait">WACHTEN OP GAME</span><div class="grow"></div><div class="hstat"><b>${new Date().toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}</b><small>tijd</small></div>`;
  return `${left}<span class="pill live">LIVE</span><div class="grow"></div>
    <div class="hstat goldv"><b>${d.gold}</b><small>goud op zak</small></div>
    <div class="hstat"><b>${d.rate ? '~' + d.rate : '–'}</b><small>goud / min</small></div>
    <div class="hstat"><b>${d.level}</b><small>level</small></div>
    <div class="hstat clock"><b>${esc(d.clock)}</b><small>speeltijd</small></div>`;
}

function delta(v, ref, better = 'up') {
  if (v == null || ref == null || !isFinite(ref)) return '';
  const diff = v - ref, good = better === 'up' ? diff >= 0 : diff <= 0;
  return ` <span class="${good ? 'up' : 'down'}">${diff >= 0 ? '▲' : '▼'} ${Math.abs(diff).toFixed(1)}</span>`;
}

function cardMe(d) {
  const m = d.me, a = d.avg;
  const items = m.items.slice(0, 7);
  const slots = items.map((i) => img(i.img, i.name)).join('') + '<div class="slot"></div>'.repeat(Math.max(0, 7 - items.length));
  return `<section class="card"><h2>Jij<span class="r">${a ? `gemiddeld uit ${a.n} game${a.n === 1 ? '' : 's'} · ${Math.round(a.wr)}% winst` : 'nog geen eerdere games op deze champion'}</span></h2>
    <div class="me"><div class="portrait ${m.isDead ? 'dead' : ''}">${img(m.img, m.name)}<span class="lv">${m.level}</span>${m.isDead ? `<span class="rs">${m.respawn || ''}</span>` : ''}</div>
      <div><div class="kda">${m.k}<span class="s">/</span><span class="d">${m.d}</span><span class="s">/</span>${m.a}</div>
        <div class="chips">
          <span class="chip">KDA <b>${n1(m.kda)}</b>${a ? delta(m.kda, a.kda) : ''}</span>
          <span class="chip">CS <b>${m.cs}</b> · <b>${n1(m.csm)}</b>/min${a ? delta(m.csm, a.csm) : ''}</span>
          <span class="chip">KP <b>${m.kp == null ? '–' : Math.round(m.kp * 100) + '%'}</b>${a && a.kpa != null && m.kp != null ? delta(m.kp * 100, a.kpa) : ''}</span>
          <span class="chip">Vision <b>${m.ward}</b></span>
          <span class="chip">Items <b class="goldv">${gk(m.value)}</b></span>
        </div></div></div>
    <div class="items">${slots}</div></section>`;
}

function cardLane(d) {
  const m = d.me, o = d.opp;
  if (!o) return `<section class="card"><h2>Lane</h2><div class="empty" style="margin-top:30px">Geen lane-tegenstander gevonden<br><small>(ARAM, jungle of nog onbekende rol)</small></div></section>`;
  const row = (lab, a, b, show = (x) => x) => {
    const max = Math.max(a, b, 1);
    return `<div class="cmp ${a > b ? 'win' : a < b ? 'lose' : ''}"><span class="l">${show(a)}</span><span class="bar left"><i style="width:${(100 * a) / max}%"></i></span><span class="lab">${lab}</span><span class="bar right"><i style="width:${(100 * b) / max}%"></i></span><span class="rv">${show(b)}</span></div>`;
  };
  return `<section class="card"><h2>Lane<span class="r">${m.cs - o.cs >= 0 ? '+' : ''}${m.cs - o.cs} CS · ${m.value - o.value >= 0 ? '+' : ''}${gk(m.value - o.value)} itemgoud</span></h2>
    <div class="vs"><div class="side">${img(m.img)}<b>${esc(m.name)}</b></div><span class="v">VS</span><div class="side r"><b>${esc(o.name)}</b>${img(o.img)}</div></div>
    ${row('Level', m.level, o.level)}${row('CS', m.cs, o.cs)}${row('Kills', m.k, o.k)}${row('Deaths', m.d, o.d)}${row('Itemgoud', m.value, o.value, gk)}
    ${o.isDead ? `<div class="banner spike">☠ ${esc(o.name)} is dood (nog ${o.respawn}s): tijd om te pushen of te recallen</div>` : ''}</section>`;
}

function cardNext(d) {
  const nx = d.next, al = d.alert, sp = d.spikes && d.spikes[d.spikes.length - 1];
  let body;
  if (nx) {
    const pct = nx.cost ? Math.max(3, Math.min(100, Math.round(((nx.cost - (nx.missing || 0)) / nx.cost) * 100))) : nx.missing ? 0 : 100;
    body = `<div class="next">${img(nx.img, nx.name)}<div class="grow"><div class="nm">${esc(nx.name)}</div>
      <div class="gbar ${nx.missing ? '' : 'ok'}"><i style="width:${pct}%"></i></div>
      <div class="muted">${nx.missing ? `nog <b class="goldv">${nx.missing}</b> goud${nx.eta != null ? ` · klaar over ~${fmt(nx.eta)}` : ''}` : '<b class="up">Je hebt genoeg goud!</b>'}</div>
      ${nx.stats ? `<div class="muted" style="font-size:12px;margin-top:3px">${esc(nx.stats)}</div>` : ''}</div></div>
      ${d.queue && d.queue.length > 1 ? `<div class="queue"><span class="muted" style="font-size:12px">Daarna</span>${d.queue.slice(1).map((q) => img(q.img, q.name)).join('<span class="muted">›</span>')}</div>` : ''}`;
  } else if (d.done) body = '<div class="empty" style="margin-top:24px"><div class="big">✓</div>Build compleet</div>';
  else body = '<div class="empty" style="margin-top:24px">Geen build-volgorde in je preset</div>';
  return `<section class="card ${al ? 'alert' : ''}"><h2>Volgende item</h2>${body}
    ${al ? `<div class="banner gold">💰 ${esc(al.text)}</div>` : ''}
    ${sp ? `<div class="banner spike ${esc(sp.kind)}">⚡ ${esc(sp.text)}</div>` : ''}</section>`;
}

function cardScore(d) {
  const a = d.ally, e = d.enemy, tot = a.value + e.value || 1, diff = a.value - e.value;
  const prow = (p) => `<div class="prow ${p.isMe ? 'me' : ''} ${p.isOpp ? 'opp' : ''} ${p.isDead ? 'dead' : ''}">
      <div class="pi">${img(p.img, p.name)}<small>${p.level}</small>${p.isDead ? `<span class="rs">${p.respawn || ''}</span>` : ''}</div>
      <div style="min-width:0"><div class="nm">${esc(p.name)}<span>${p.k}/${p.d}/${p.a} · ${p.cs} cs</span></div><div class="mi">${p.items.slice(0, 7).map((i) => img(i.img, i.name)).join('')}</div></div>
      <div class="val">${gk(p.value)}</div></div>`;
  return `<section class="card span2"><h2>Scorebord<span class="r">itemgoud = wat iedereen aan items heeft (goud op zak van anderen is niet zichtbaar)</span></h2>
    <div class="lead"><span class="tk a">${a.kills}</span><div class="leadbar"><i style="width:${(100 * a.value) / tot}%"></i><span>${diff === 0 ? 'Gelijk' : diff > 0 ? `Jouw team +${gk(diff)} goud` : `Tegenstanders +${gk(-diff)} goud`}</span></div><span class="tk e">${e.kills}</span></div>
    <div class="teams"><div><div class="tname a">Jouw team · ${gk(a.value)}</div>${a.players.map(prow).join('')}</div><div><div class="tname e">Tegenstanders · ${gk(e.value)}</div>${e.players.map(prow).join('')}</div></div></section>`;
}

function cardObj(d) {
  const o = d.obj, t = d.time;
  const timer = (at, name) => (t >= at ? `<b class="up">Nu</b><small>${name} kan er zijn</small>` : `<b>${fmt(at - t)}</b><small>tot ${name} (±)</small>`);
  return `<section class="card"><h2>Objectives</h2>
    <div class="objs"><div class="obj">${timer(o.dragon, 'draak')}<div class="drakes">${o.dragons.ally.map((x) => `<span class="a">${esc(x)}</span>`).join('')}${o.dragons.enemy.map((x) => `<span class="e">${esc(x)}</span>`).join('')}</div></div>
    <div class="obj">${timer(o.baron, 'Baron')}<div class="drakes">${o.barons.ally ? `<span class="a">${o.barons.ally}× Baron</span>` : ''}${o.barons.enemy ? `<span class="e">${o.barons.enemy}× Baron</span>` : ''}</div></div>
    <div class="obj"><b style="color:var(--blue)">${o.towers.ally}</b><small>torens gesloopt door jouw team</small></div>
    <div class="obj"><b style="color:var(--red)">${o.towers.enemy}</b><small>torens gesloopt door tegenstanders</small></div></div>
    ${d.tips && d.tips.length ? `<div class="tips">${d.tips.map((x) => `<div>💡 ${esc(x)}</div>`).join('')}</div>` : ''}</section>`;
}

// grafiek: verschil in itemgoud tussen de teams (vlak) en jouw CS tegenover je lane-tegenstander (lijnen)
function cardChart(d) {
  const h = d.hist || [];
  const W = 900, H = 220, P = { l: 44, r: 44, t: 14, b: 24 };
  if (h.length < 2) return `<section class="card span2"><h2>Verloop</h2><div class="empty" style="margin-top:40px">De grafiek verschijnt na de eerste minuut.</div></section>`;
  const t0 = h[0].t, t1 = Math.max(h[h.length - 1].t, t0 + 60);
  const X = (t) => P.l + ((t - t0) / (t1 - t0)) * (W - P.l - P.r);
  const dm = Math.max(1000, ...h.map((p) => Math.abs(p.diff)));
  const Y = (v) => P.t + (H - P.t - P.b) / 2 - (v / dm) * ((H - P.t - P.b) / 2);
  const cm = Math.max(10, ...h.map((p) => Math.max(p.cs, p.opp || 0)));
  const YC = (v) => H - P.b - (v / cm) * (H - P.t - P.b);
  const zero = Y(0);
  const line = h.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.diff).toFixed(1)}`).join('');
  const area = `${line}L${X(h[h.length - 1].t).toFixed(1)},${zero}L${X(h[0].t).toFixed(1)},${zero}Z`;
  const csl = h.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${YC(p.cs).toFixed(1)}`).join('');
  const hasOpp = h.some((p) => p.opp != null);
  const ocl = hasOpp ? h.filter((p) => p.opp != null).map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${YC(p.opp).toFixed(1)}`).join('') : '';
  const ticks = []; for (let m = Math.ceil(t0 / 300) * 5; m * 60 <= t1; m += 5) ticks.push(m);
  return `<section class="card span2"><h2>Verloop</h2>
    <div class="legend"><span><i style="background:var(--blue)"></i>itemgoud-verschil teams</span><span><i style="background:var(--gold2)"></i>jouw CS</span>${hasOpp ? '<span><i style="background:var(--red)"></i>CS tegenstander</span>' : ''}</div>
    <svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <defs><linearGradient id="ga" gradientUnits="userSpaceOnUse" x1="0" y1="${P.t}" x2="0" y2="${H - P.b}"><stop offset="0" stop-color="#4aa3ff" stop-opacity=".45"/><stop offset=".5" stop-color="#4aa3ff" stop-opacity=".05"/><stop offset=".5" stop-color="#ff5a6e" stop-opacity=".05"/><stop offset="1" stop-color="#ff5a6e" stop-opacity=".45"/></linearGradient></defs>
      ${ticks.map((m) => `<line x1="${X(m * 60)}" x2="${X(m * 60)}" y1="${P.t}" y2="${H - P.b}" stroke="rgba(255,255,255,.06)"/><text x="${X(m * 60)}" y="${H - 6}" fill="#8e9bb5" font-size="11" text-anchor="middle">${m}:00</text>`).join('')}
      <line x1="${P.l}" x2="${W - P.r}" y1="${zero}" y2="${zero}" stroke="rgba(255,255,255,.18)" stroke-dasharray="4 4"/>
      <text x="${P.l - 6}" y="${Y(dm) + 10}" fill="#4aa3ff" font-size="11" text-anchor="end">+${gk(dm)}</text>
      <text x="${P.l - 6}" y="${Y(-dm)}" fill="#ff5a6e" font-size="11" text-anchor="end">-${gk(dm)}</text>
      <text x="${W - P.r + 6}" y="${YC(cm) + 10}" fill="#f0d58c" font-size="11">${cm} cs</text>
      <path d="${area}" fill="url(#ga)"/><path d="${line}" fill="none" stroke="#4aa3ff" stroke-width="2.2" vector-effect="non-scaling-stroke"/>
      ${ocl ? `<path d="${ocl}" fill="none" stroke="#ff5a6e" stroke-width="1.6" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>` : ''}
      <path d="${csl}" fill="none" stroke="#f0d58c" stroke-width="2" vector-effect="non-scaling-stroke"/>
    </svg></section>`;
}

function cardFeed(d) {
  const f = d.feed || [];
  return `<section class="card"><h2>Gebeurtenissen</h2><div class="feed">${f.length ? f.map((e) => `<div class="ev ${esc(e.kind)}"><span class="t">${fmt(e.t)}</span>${e.icon ? `<span class="ic">${e.icon}</span>` : img(e.a)}<span class="grow">${esc(e.text)}</span>${e.icon ? '' : img(e.b)}</div>`).join('') : '<div class="muted">Nog niets gebeurd.</div>'}</div></section>`;
}

function renderGame(d) {
  const body = $('#body');
  body.className = '';
  body.innerHTML = `<main>${cardMe(d)}${cardLane(d)}${cardNext(d)}${cardScore(d)}${cardObj(d)}${cardChart(d)}${cardFeed(d)}</main>`;
  body.style.cssText = 'flex:1;min-height:0;display:flex';
  body.firstChild.style.flex = '1';
}

function renderIdle(d) {
  const body = $('#body');
  body.className = 'idle'; body.style.cssText = '';
  const r = d.recent || [];
  if (!r.length) { body.innerHTML = '<div class="empty"><div class="big">🎮</div>Start een game: zodra hij begint, verschijnen hier je live statistieken.<br><small>Nog geen eerdere games gevonden.</small></div>'; return; }
  const wr = (w, n) => (n ? Math.round((100 * w) / n) + '%' : '–');
  const tile = (v, l, cls = '') => `<div class="tile"><b class="${cls}">${v}</b><small>${l}</small></div>`;
  body.innerHTML = `<div class="tiles">
      ${tile(d.today.n ? `${d.today.w}–${d.today.n - d.today.w}` : '–', 'vandaag (winst–verlies)', d.today.n ? (d.today.w * 2 >= d.today.n ? 'up' : 'down') : '')}
      ${tile(d.l20 ? wr(d.l20.w, d.l20.n) : '–', `winrate laatste ${d.l20 ? d.l20.n : 0}`, d.l20 ? (d.l20.w * 2 >= d.l20.n ? 'up' : 'down') : '')}
      ${tile(d.l20 ? n1(d.l20.kda) : '–', 'KDA laatste 20')}
      ${tile(d.l20 ? n1(d.l20.csm) : '–', 'CS / min laatste 20')}
      ${tile(d.streak ? `${d.streak.n}× ${d.streak.win ? 'W' : 'L'}` : '–', d.streak && d.streak.win ? 'winstreak' : 'reeks', d.streak ? (d.streak.win ? 'up' : 'down') : '')}
    </div>
    <div class="card" style="flex:none;padding:10px 16px"><h2 style="margin:0">Laatste games<span class="r">dit scherm springt vanzelf naar live zodra je game begint</span></h2></div>
    <div class="games">${r.map((g, i) => `<div class="g ${g.win ? '' : 'l'}" style="animation-delay:${i * 40}ms">${img(g.img, g.name)}
      <div><div><span class="res ${g.win ? 'w' : 'l'}">${g.win ? 'WINST' : 'VERLIES'}</span> <b>${esc(g.name)}</b> <span class="muted">· ${g.k}/${g.d}/${g.a}${g.csm != null ? ` · ${n1(g.csm)} cs/m` : ''}</span></div>
        <div class="muted" style="font-size:12px">${ago(g.ts)} · ${g.min} min</div><div class="mi">${g.items.slice(0, 7).map((u) => img(u)).join('')}</div></div>
      ${g.oppImg ? `<div class="vso">${img(g.oppImg, g.opp)}vs</div>` : ''}</div>`).join('')}</div>`;
}

let last = null;
function render(d) {
  last = d;
  $('#head').innerHTML = header(d);
  if (!d) return;
  const m = d.inGame ? 'game' : 'idle';
  if (m !== mode) { document.body.classList.add('fresh'); clearTimeout(render.t); render.t = setTimeout(() => document.body.classList.remove('fresh'), 1200); }
  mode = m;
  if (d.inGame) renderGame(d); else renderIdle(d);
}

window.ls.onData(render);
// klok in de kop bijwerken als er geen game is
setInterval(() => { if (!last || !last.inGame) $('#head').innerHTML = header(last); }, 30000);
render(null);

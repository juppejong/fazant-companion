(async function () {
  const api = window.lpm;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Math.random().toString(36).slice(2, 10);

  const ROLES = ['', 'Top', 'Jungle', 'Mid', 'ADC', 'Support'];
  // Stat shards (offense / flex / defense). De ids kunnen na een patch veranderen; pas ze hier aan.
  const SHARD_ROWS = [
    { label: 'Offense', opts: [{ id: 5008, n: 'Adaptive' }, { id: 5005, n: 'Attack Speed' }, { id: 5007, n: 'Ability Haste' }] },
    { label: 'Flex', opts: [{ id: 5008, n: 'Adaptive' }, { id: 5010, n: 'Move Speed' }, { id: 5001, n: 'Health Scaling' }] },
    { label: 'Defense', opts: [{ id: 5011, n: 'Health' }, { id: 5013, n: 'Tenacity' }, { id: 5001, n: 'Health Scaling' }] },
  ];
  const FILTERS = [
    ['all', 'Alles'], ['final', 'Compleet'], ['boots', 'Boots'], ['start', 'Starters'], ['comp', 'Onderdelen'],
  ];

  let D = null;
  let presets = [];
  let selId = null;
  let pickerBlock = null, pickerFilter = 'all', pickerQ = '', pickerCats = new Set(), pickerHideActive = true;

  // ---------- instellingen, notities en geschiedenis ----------
  const DEFAULT_SETTINGS = {
    autoAccept: true, spellsAuto: true, riotKey: '', riotId: '', region: '', closeToTray: true, setupDone: false, lastVersion: '',
    // summoner spell-id's: 4 Flash, 12 Teleport, 11 Smite, 14 Ignite, 7 Heal
    roleSpells: { Top: [4, 12], Jungle: [4, 11], Mid: [4, 14], ADC: [4, 7], Support: [4, 14] },
    // algemene "max"-volgorde per champion (bewerkbaar in de Skills-tab)
    skillOrders: { '21': 'Q > W > E', '22': 'W > Q > E', '99': 'E > Q > W', '147': 'Q > W > E', '81': 'Q > W > E', '11': 'Q > E > W', '157': 'Q > E > W', '420': 'Q > W > E' },
  };
  const copy = (x) => JSON.parse(JSON.stringify(x));
  let settings = copy(DEFAULT_SETTINGS);
  let notes = {}, applylog = [], lastEnemyKeys = [];
  let settingsTimer, notesTimer;
  const saveSettings = () => { clearTimeout(settingsTimer); settingsTimer = setTimeout(() => api.storeSave('settings', settings), 300); };
  const saveNotes = () => { clearTimeout(notesTimer); notesTimer = setTimeout(() => api.storeSave('notes', notes), 300); };

  // Een matchup-preset kan de runes en/of items van een basis-preset "erven": pas je de basis aan, dan volgen alle matchups.
  const byId = (id) => presets.find((x) => x.id === id);
  function resolved(p) {
    const par = p.parentId ? byId(p.parentId) : null;
    if (!par) return p;
    const inh = p.inherit || {};
    return { ...p, runes: inh.runes ? par.runes : p.runes, items: inh.items ? par.items : p.items, spells: p.spells ?? par.spells };
  }
  const effSpells = (p) => { const s = resolved(p).spells; return s && s[0] && s[1] ? s : (settings.roleSpells[p.role] || null); };
  const spellImg = (id) => { const s = (D.spells || []).find((x) => x.id === id); return s ? `https://ddragon.leagueoflegends.com/cdn/${D.version}/img/spell/${s.img}` : ''; };

  // Bestaande matchup-presets die nog een exacte kopie van hun basis zijn, gaan de basis volgen.
  function migrate() {
    const sig = (x) => JSON.stringify([x.runes, x.items]);
    const bases = new Map();
    for (const b of presets) if (!b.vsKey && !b.parentId) { const k = `${b.championKey}|${b.role}|${sig(b)}`; if (!bases.has(k)) bases.set(k, b.id); }
    let changed = false;
    for (const p of presets) {
      if (!p.vsKey || p.parentId) continue;
      const id = bases.get(`${p.championKey}|${p.role}|${sig(p)}`);
      if (id) { p.parentId = id; p.inherit = { runes: true, items: true }; changed = true; }
    }
    if (changed) save();
  }

  function noteLines(p) {
    const out = [];
    const ck = p.championKey;
    if (!ck) return out;
    if (notes[ck + '|']) out.push(notes[ck + '|']);
    const vs = new Set(lastEnemyKeys);
    if (p.vsKey) vs.add(p.vsKey);
    for (const k of vs) if (notes[ck + '|' + k]) out.push(`${nameOf(k)}: ${notes[ck + '|' + k]}`);
    return out;
  }

  const cur = () => presets.find((p) => p.id === selId);
  const champ = (p) => D.champions.find((c) => c.key === p.championKey);
  const style = (id) => D.runes.find((s) => s.id === id);

  const setLsBtn = (on) => { const b = $('#lsBtn'); if (b) { b.classList.toggle('on', !!on); b.textContent = on ? '📺 Live scherm: aan' : '📺 Live scherm'; } };
  const itemImg = (id) => `https://ddragon.leagueoflegends.com/cdn/${D.version}/img/item/${id}.png`;
  const champImg = (id) => `https://ddragon.leagueoflegends.com/cdn/${D.version}/img/champion/${id}.png`;
  const runeImg = (icon) => `https://ddragon.leagueoflegends.com/cdn/img/${icon}`;

  function toast(msg, kind) {
    const t = $('#toast');
    t.innerHTML = `<span class="ti">${kind === 'err' ? '⚠' : kind === 'ok' ? '✓' : 'ℹ'}</span><span class="tm"></span><i class="tbar"></i>`;
    t.querySelector('.tm').textContent = String(msg).replace(/^⚠\s*/, '');
    t.className = 'hidden'; void t.offsetWidth; // animatie opnieuw starten
    t.className = (kind || '') + ' show';
    t.style.setProperty('--tdur', (kind === 'err' ? 8 : 4) + 's');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => t.classList.add('hidden'), kind === 'err' ? 8000 : 4000);
  }

  let saveTimer, dataBlocked = false; // dataBlocked: je presets konden niet geladen worden; dan schrijven we niets weg (anders zou een lege lijst je bestand overschrijven)
  function save() {
    if (dataBlocked) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => api.savePresets(presets), 250);
  }

  function newPreset() {
    return {
      id: uid(), name: 'Nieuwe preset', champion: '', championKey: '', vsChampion: '', vsKey: '', role: '',
      runes: { primaryStyleId: null, subStyleId: null, primary: [null, null, null, null], secondary: [], shards: [5008, 5010, 5001] },
      items: { blocks: [{ name: 'Start', ids: [] }, { name: 'Core', ids: [] }, { name: 'Situational', ids: [] }] },
    };
  }

  // ---------- champions (links) en presets van de gekozen champion (midden) ----------
  let selChamp = ''; // championKey van de champion die je bekijkt ('' = presets zonder champion)
  const keyOf = (p) => p.championKey || '';
  const nameOf = (k) => (k ? D.champions.find((c) => c.key === k)?.name || '?' : 'Overig');
  const firstOf = (k) => { const l = presets.filter((p) => keyOf(p) === k); return l.find((p) => !p.vsKey) || l[0]; };

  const isFav = (k) => (settings.favorites || []).includes(k);
  const favOnly = () => settings.favOnly !== false;

  // Favorieten-modus: alleen je favorieten (plus de champion die je nu bekijkt). Alle-modus: elke champion, favorieten bovenaan.
  function champKeys() {
    const q = (document.querySelector('#champSearch')?.value || '').trim().toLowerCase();
    let keys = favOnly() ? [...(settings.favorites || [])] : D.champions.map((c) => c.key);
    if (presets.some((p) => !keyOf(p))) keys.push(''); // presets zonder champion
    if (selChamp && !keys.includes(selChamp)) keys.push(selChamp);  // de gekozen/gedetecteerde champion blijft zichtbaar
    if (q) keys = keys.filter((k) => nameOf(k).toLowerCase().includes(q));
    return [...new Set(keys)].sort((a, b) => (a === '') - (b === '') || (!favOnly() ? isFav(b) - isFav(a) : 0) || nameOf(a).localeCompare(nameOf(b)));
  }

  let sideWR = {}, statMatches = [];
  async function loadSideWR() {
    const d = (await api.storeLoad('stats')) || { matches: {} };
    sideWR = {};
    statMatches = Object.values(d.matches || {}).sort((a, b) => b.ts - a.ts);
    if (!wasInGame) sendLiveIdle();
    for (const m of Object.values(d.matches || {})) { const k = String(m.champId); (sideWR[k] ||= { w: 0, n: 0 }).n++; if (m.win) sideWR[k].w++; }
    if (D) renderSide();
  }
  const starBtn = (k) => `<button class="star ${isFav(k) ? 'on' : ''}" data-act="fav" data-key="${k}" title="${isFav(k) ? 'Favoriet (klik om te verwijderen)' : 'Als favoriet instellen'}">${isFav(k) ? '★' : '☆'}</button>`;

  function renderSide() {
    document.querySelectorAll('[data-act="favmode"]').forEach((b) => b.classList.toggle('on', b.dataset.m === (favOnly() ? 'fav' : 'all')));
    const keys = champKeys();
    $('#side').innerHTML = keys.length ? keys.map((k) => {
      const c = D.champions.find((x) => x.key === k);
      const n = presets.filter((p) => keyOf(p) === k).length;
      const wr = sideWR[k];
      return `<div class="champ ${k === selChamp ? 'sel' : ''}" data-act="selchamp" data-key="${k}">
        ${c ? `<img src="${champImg(c.id)}" alt="">` : '<div class="ph"></div>'}<div class="cn">${esc(nameOf(k))}${wr && wr.n >= 3 ? `<small class="${wr.w / wr.n >= 0.5 ? 'wr-good' : 'wr-bad'}" title="Jouw winrate in ${wr.n} games">${Math.round(100 * wr.w / wr.n)}% · ${wr.n}g</small>` : ''}</div>${n ? `<div class="cnt">${n}</div>` : ''}${k ? starBtn(k) : ''}</div>`;
    }).join('') : `<div class="empty">${favOnly() ? 'Nog geen favorieten.<br>Kies “Alle” en klik op de ☆ bij een champion.' : 'Niets gevonden.'}</div>`;
  }

  const ROLE_ORDER = ['ADC', 'Mid', 'Top', 'Jungle', 'Support', ''];
  function renderList() {
    renderSide();
    const c = D.champions.find((x) => x.key === selChamp);
    $('#plistTitle').innerHTML = `${c ? `<img src="${champImg(c.id)}" alt="">` : ''}${esc(nameOf(selChamp))}${selChamp ? starBtn(selChamp) : ''}<button class="btn" style="margin-left:auto;padding:3px 10px;font-size:12px" data-act="bulkopen" data-old="" title="Vervang een item in alle presets van deze champion">Item vervangen</button>`;
    const q = $('#search').value.trim().toLowerCase();
    const mine = presets.filter((p) => keyOf(p) === selChamp);
    const shown = mine.filter((p) => !q || (p.name + ' ' + p.vsChampion + ' ' + p.role).toLowerCase().includes(q));
    if (!shown.length) {
      if (!mine.length && c && window.LPMT) {
        const T = window.LPMT, def = T.defaultRole(c);
        $('#list').innerHTML = `<div class="empty">Nog geen presets voor ${esc(c.name)}.
          <div class="starter"><div class="hint">Herkend als: <b>${esc(T.KIND_LABEL[T.classify(c)])}</b></div>
            <label>Rol<select id="starterRole">${ROLES.filter(Boolean).map((r) => `<option ${r === def ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
            <button class="btn gold" data-act="starter">Startpakket maken (5 presets)</button>
            <div class="hint">Standaard en vier situaties, plus alternatieve runes. <b>Runes en summoner spells komen van Riots eigen aanbeveling voor ${esc(c.name)}</b> (je League-client moet open staan). De items zijn gebaseerd op het type champion. Een startpunt, geen statistiek; pas het aan zoals jij speelt.</div></div>
          <div class="hint">Of maak zelf een preset met “+ Nieuw”.${presets.length ? '' : '<br><b>Heb je al presets op een andere pc?</b> Exporteer ze daar via ⚙ Opties en importeer ze hier via ⚙ Opties → Presets importeren.'}</div></div>`;
      } else {
        $('#list').innerHTML = `<div class="empty">${mine.length ? 'Niets gevonden.' : 'Nog geen presets voor deze champion.<br>Klik op “+ Nieuw”.'}</div>`;
      }
      return;
    }
    // groepeer per rol; algemene presets (zonder tegenstander) bovenaan
    const groups = ROLE_ORDER.map((r) => ({ r, list: shown.filter((p) => (p.role || '') === r) })).filter((g) => g.list.length);
    $('#list').innerHTML = groups.map((g) => {
      g.list.sort((a, b) => !!a.vsKey - !!b.vsKey || a.name.localeCompare(b.name));
      return `<div class="grp">${esc(g.r || 'Geen rol')}<span>${g.list.length}</span></div>` + g.list.map((p) => {
        const v = D.champions.find((x) => x.key === p.vsKey);
        return `<div class="item ${p.id === selId ? 'sel' : ''}" data-act="select" data-id="${p.id}">
          ${v ? `<img src="${champImg(v.id)}" alt="">` : (() => { const ks = runeById(p.runes && p.runes.primary && p.runes.primary[0]); return ks ? `<img class="ks" src="${runeImg(ks.r.icon)}" alt="">` : '<div class="ph"></div>'; })()}
          <div style="min-width:0"><div class="t">${esc(p.name)}</div>
          <div class="s">${p.vsChampion ? 'Tegen ' + esc(p.vsChampion) : 'Algemeen'}</div></div></div>`;
      }).join('');
    }).join('');
  }

  // ---------- champion toevoegen ----------
  let champQ = '', champPickerOpen = false;
  function renderChampPicker() {
    const box = $('#picker');
    if (!champPickerOpen) { box.classList.add('hidden'); return; }
    const q = champQ.toLowerCase();
    const list = D.champions.filter((c) => !q || c.name.toLowerCase().includes(q));
    box.classList.remove('hidden');
    box.innerHTML = `<div class="modal">
      <div class="modal-head"><strong style="color:var(--gold)">Champion toevoegen</strong>
        <input id="cq" value="${esc(champQ)}" placeholder="Zoek champion…"><button class="btn" data-act="pclose">Sluiten</button></div>
      <div class="pgrid">${list.map((c) => `<div class="pitem" data-act="champadd" data-key="${c.key}"><img src="${champImg(c.id)}" alt=""><div>${esc(c.name)}</div></div>`).join('')}</div>
    </div>`;
    const input = $('#cq'); input.focus(); input.setSelectionRange(input.value.length, input.value.length);
  }

  // ---------- editor ----------
  function runeButton(r, on, act, extra) {
    return `<button class="rune ${on ? 'on' : ''}" data-rune="${r.id}" data-act="${act}" data-id="${r.id}" ${extra || ''}><img src="${runeImg(r.icon)}" alt=""></button>`;
  }

  function renderRunes(p) {
    const r = p.runes;
    const prim = style(r.primaryStyleId);
    const sub = style(r.subStyleId);
    const primaryHtml = prim
      ? prim.slots.map((slot, i) => `<div class="rrow ${i === 0 ? 'key' : ''}">${slot.runes.map((ru) => runeButton(ru, r.primary[i] === ru.id, 'prune', `data-slot="${i}"`)).join('')}</div>`).join('')
      : '<div class="hint">Kies eerst een hoofdboom.</div>';
    const subHtml = sub
      ? sub.slots.slice(1).map((slot) => `<div class="rrow">${slot.runes.map((ru) => runeButton(ru, r.secondary.includes(ru.id), 'srune')).join('')}</div>`).join('')
      : '<div class="hint">Kies een tweede boom.</div>';
    const shardHtml = SHARD_ROWS.map((row, i) => `<div class="shard-row"><span class="lbl">${row.label}</span>${row.opts.map((o) => `<button class="chip ${r.shards[i] === o.id ? 'on' : ''}" data-shardtip="${esc(o.n)}" data-act="shard" data-row="${i}" data-id="${o.id}">${o.n}</button>`).join('')}</div>`).join('');
    const tabs = (list, activeId, act) => `<div class="tabs">${list.map((s) => `<button class="tab ${s.id === activeId ? 'on' : ''}" data-tree="${s.id}" data-act="${act}" data-id="${s.id}"><img src="${runeImg(s.icon)}" alt=""></button>`).join('')}</div>`;

    return `<div class="card"><h2>Runes</h2><div class="runes-grid">
      <div><div class="hint" style="margin:0 0 6px">Hoofdboom</div>${tabs(D.runes, r.primaryStyleId, 'pstyle')}${primaryHtml}</div>
      <div><div class="hint" style="margin:0 0 6px">Tweede boom (kies 2 runes uit verschillende rijen)</div>${tabs(D.runes.filter((s) => s.id !== r.primaryStyleId), r.subStyleId, 'sstyle')}${subHtml}
      <div style="margin-top:14px"><div class="hint" style="margin:0 0 4px">Stat shards</div>${shardHtml}</div></div>
    </div></div>`;
  }

  function renderItems(p) {
    const blocks = p.items.blocks.map((b, bi) => `
      <div class="block">
        <div class="block-head">
          <input value="${esc(b.name)}" data-input="blockname" data-b="${bi}" placeholder="Naam van blok">${b.ids.length ? `<span class="bgold" title="Totale prijs van dit blok">${b.ids.reduce((t, id) => t + (itemObj(id)?.total || 0), 0).toLocaleString('nl-NL')} goud</span>` : ''}
          <button class="btn danger" data-act="delblock" data-b="${bi}">Verwijder blok</button>
        </div>
        <div class="icons">
          ${b.ids.map((id, ii) => `<div class="icon" data-item="${id}" data-act="rmitem" data-b="${bi}" data-i="${ii}"><img src="${itemImg(id)}" alt=""></div>`).join('')}
          <button class="add" data-act="additem" data-b="${bi}" title="Item toevoegen">+</button>
        </div>
      </div>`).join('');
    return `<div class="card"><h2>Item set</h2>${blocks}<button class="btn" data-act="addblock">+ Blok toevoegen</button></div>`;
  }

  // Basis-preset volgen: toon een balk met knoppen en maak het onderdeel alleen-lezen zolang je het volgt.
  function lockWrap(p, part, html) {
    const par = p.parentId ? byId(p.parentId) : null;
    if (!par) return html;
    const label = part === 'runes' ? 'runes' : 'items';
    if (p.inherit && p.inherit[part]) {
      return `<div class="locked-wrap"><div class="inherit-bar">↳ Deze ${label} volgen “${esc(par.name)}” <button class="btn" data-act="detach" data-part="${part}">Eigen ${label} maken</button><button class="btn" data-act="gotoParent">Ga naar basis</button></div><div class="locked">${html}</div></div>`;
    }
    return `<div class="inherit-bar off">Eigen ${label} · <button class="btn" data-act="reinherit" data-part="${part}">Weer volgen: ${esc(par.name)}</button></div>${html}`;
  }

  function spellsCard(p) {
    const eff = effSpells(p) || [0, 0];
    const opts = (sel) => '<option value="0">—</option>' + (D.spells || []).map((s) => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
    const own = resolved(p).spells;
    return `<div class="card"><h2>Summoner spells</h2><div class="sp-row">
      ${[0, 1].map((i) => `${spellImg(eff[i]) ? `<img class="sp-icon" src="${spellImg(eff[i])}" alt="">` : ''}<label>Spell ${i + 1}<select data-input="spell${i + 1}">${opts(eff[i])}</select></label>`).join('')}
      ${p.spells ? '<button class="btn" data-act="resetspells">Terug naar standaard</button>' : ''}
    </div><div class="hint">${own && own[0] ? 'Eigen keuze voor deze preset (of van de basis).' : `Standaard voor de rol ${esc(p.role || '—')}. Wijzig je dit, dan geldt het alleen voor deze preset. Standaardwaarden per rol staan onder Opties.`}</div></div>`;
  }

  function noteCard(p) {
    if (!p.championKey) return '';
    const key = p.championKey + '|' + (p.vsKey || '');
    const title = p.vsChampion ? `Notitie: ${p.champion} tegen ${p.vsChampion}` : `Algemene notitie voor ${p.champion}`;
    return `<div class="card"><h2>${esc(title)}</h2>
      <textarea data-note="${esc(key)}" rows="3" style="width:100%" placeholder="bv. Zed gaat level 3 all-in, speel safe en bewaar je flash">${esc(notes[key] || '')}</textarea>
      <div class="hint">Verschijnt in champ select en in de overlay zodra deze matchup speelt.${p.vsChampion ? '' : ' Notities tegen een specifieke champion maak je in een preset met “Tegen” ingevuld.'}</div></div>`;
  }

  function renderPresetEditor() {
    const p = cur();
    const el = $('#editor');
    if (!p) {
      el.innerHTML = `<div class="empty" style="margin-top:80px;font-size:15px">Kies een preset links of maak een nieuwe aan.</div>`;
      return;
    }
    const e = resolved(p);
    el.innerHTML = `
      <div class="card"><div class="row">
        <label class="grow">Naam preset<input data-input="name" value="${esc(p.name)}"></label>
        <label class="grow">Champion (leeg = alle)<input data-input="champion" list="champs" value="${esc(p.champion)}" placeholder="bv. Ahri"></label>
        <label class="grow">Tegen (leeg = algemeen)<input data-input="vs" list="champs" value="${esc(p.vsChampion)}" placeholder="bv. Zed"></label>
        <label>Rol<select data-input="role">${ROLES.map((r) => `<option ${r === p.role ? 'selected' : ''} value="${r}">${r || '—'}</option>`).join('')}</select></label>
        <div class="actions">
          <button class="btn" data-act="child" title="Maakt een matchup-preset die de runes en items van deze preset volgt">+ Matchup</button>
          <button class="btn" data-act="dup">Dupliceren</button>
          <button class="btn danger" data-act="del">Verwijderen</button>
          <button class="btn gold big" data-act="apply">Toepassen in League</button>
        </div>
      </div></div>
      ${lockWrap(p, 'runes', renderRunes(e))}
      ${spellsCard(p)}
      ${lockWrap(p, 'items', renderItems(e))}
      ${noteCard(p)}`;
  }

  // ---------- tabs: Preset | Skills & combo's ----------
  let view = 'preset';
  const detailCache = {};
  let combos = {};
  let comboTimer;
  const saveCombos = () => { clearTimeout(comboTimer); comboTimer = setTimeout(() => api.saveCombos(combos), 250); };

  // Eigen startersset; bewerkbaar in de app. Alles hieronder is mijn algemene advies, geen statistiek.
  const DEFAULT_COMBOS = {
    '21': [ // Miss Fortune
      { title: 'Trade in lane', seq: 'Q (via minion) > AA > AA', tip: 'Gooi Q op een minion vlak voor de vijand zodat de kogel doorstuitert naar de champion. Wissel daarna van target voor de extra schade van Love Tap.' },
      { title: 'Uitkijken en kiten', seq: 'E > Q > AA > beweeg > AA', tip: 'E vertraagt vijanden, dus je kunt tussen je aanvallen door bewegen zonder dat ze je bereiken.' },
      { title: 'Teamfight', seq: 'E > R (kanaliseren)', tip: 'Wacht met R tot je team iemand vastzet of tot vijanden dicht op elkaar staan. Beweeg niet tijdens R en zorg dat je beschermd wordt.' },
    ],
    '22': [ // Ashe
      { title: 'Standaard trade', seq: 'W > AA > AA > AA', tip: 'W vertraagt, en aanvallen op vertraagde vijanden doen extra schade. Hou je afstand door na elke aanval te bewegen.' },
      { title: 'Burst met Q', seq: 'AA x4 (stacks) > Q > AA', tip: 'Bouw eerst je Focus-stacks met gewone aanvallen. Daarna geeft Q je veel aanvalssnelheid voor een korte burst.' },
      { title: 'Engage met R', seq: 'R (op afstand) > W > Q > AA', tip: 'R raakt van ver en stunt langer hoe verder hij reist. Gebruik hem op een vijand die jouw team kan bereiken.' },
    ],
    '99': [ // Lux
      { title: 'Root en burst', seq: 'Q > E > AA > R', tip: 'Q zet vast, E ligt daar al op en geeft de vertraging. Een aanval of spell laat de passive afgaan voor extra schade, daarna R als afmaker.' },
      { title: 'Poke in lane', seq: 'E > Q > AA', tip: 'Leg E neer op de plek waar de vijand naartoe loopt. Q als hij erin staat en blijf buiten bereik.' },
      { title: 'Teamfight', seq: 'W (op team) > Q op de carry > R door meerdere vijanden', tip: 'R heeft heel veel bereik, dus richt hem door de rij vijanden. Gebruik W om je team of jezelf te schilden.' },
    ],
    '147': [ // Seraphine
      { title: 'Poke en schild', seq: 'Q > E > W', tip: 'Q raakt een gebied, E vertraagt of zet vast. W geeft je team een schild en genezing als het erop aankomt.' },
      { title: 'Teamfight met R', seq: 'R door bondgenoten heen > E > Q', tip: 'R wordt langer door bondgenoten heen, dus start vanaf een rij van je team zodat de charm veel vijanden raakt. E en Q maken het af.' },
      { title: 'Noten', seq: 'Q > W > E', tip: 'Je passive laat je spells extra noten spelen. Wissel dus spells af in plaats van alleen één te herhalen.' },
    ],
    '81': [ // Ezreal
      { title: 'Standaard poke', seq: 'W > Q (detonatie) > AA', tip: 'Zet W op de vijand en raak hem daarna met Q, of met een gewone aanval, om de extra schade te activeren. Q verlaagt ook je andere cooldowns.' },
      { title: 'Veilig positioneren', seq: 'Q > Q > E (ontsnappen)', tip: 'Spam Q op afstand en bewaar E voor een ontsnapping of om een skillshot te ontwijken, niet om aan te vallen.' },
      { title: 'Afmaker', seq: 'R (verre afmaker) > W > Q', tip: 'R raakt over de hele map en kan een vluchtende vijand afmaken of een teamfight openen. Hou rekening met de lange cast.' },
    ],
    '11': [ // Master Yi
      { title: 'Engage op de carry', seq: 'Q > R > E > AA', tip: 'Q maakt je kort ontwijkbaar en brengt je bij de carry. Zet daarna R aan voor snelheid, en E voor extra schade met je aanvallen.' },
      { title: 'Overleven onder druk', seq: 'W (Meditate) > AA > Q op een ander doelwit', tip: 'W verlaagt de schade en geneest je. Gebruik hem als je focus krijgt, niet om aan te vallen.' },
      { title: 'Opruimen', seq: 'Q op de laatste speler > Q reset door kills', tip: 'Q-cooldown wordt korter door kills en assists. Bewaar hem voor het moment dat je meerdere vijanden achter elkaar kunt raken.' },
    ],
    '420': [ // Illaoi
      { title: 'Trade in lane', seq: 'E > W + AA > Q', tip: 'E trekt de geest van de vijand uit zijn lichaam. Raak die en je tentakels slaan hem. Gebruik daarna W met een gewone aanval en Q als de vijand dicht bij je staat.' },
      { title: 'All-in', seq: 'R > W > Q > AA', tip: 'R laat tentakels bij elke vijand die je raakt verschijnen. Volg direct met W, Q en aanvallen terwijl de tentakels meeslaan.' },
      { title: 'Teamfight', seq: 'E op de carry > R op meerdere vijanden > W', tip: 'Wacht met R tot minstens twee of drie vijanden dichtbij staan. Gebruik E op de gevaarlijkste vijand zodat de tentakels veel schade doen.' },
    ],
    '157': [ // Yasuo
      { title: 'Tornado bouwen', seq: 'Q > Q > E + Q', tip: 'Twee keer Q laadt de tornado. De derde Q, vlak na een E, geeft een Q met bereik waarmee je vijanden de lucht in slaat.' },
      { title: 'Combo met R', seq: 'E > Q (tornado) > R > Q', tip: 'R kan alleen op vijanden in de lucht. Gebruik de tornado of een knock-up van je team, en dan R.' },
      { title: 'Verdedigen', seq: 'W op skillshots > E door minions', tip: 'W blokkeert vijandelijke projectielen. Gebruik E door minions om aan te vallen of te ontsnappen.' },
    ],
  };

  const viewTabs = () => selChamp
    ? `<div class="vtabs"><button class="vtab ${view === 'preset' ? 'on' : ''}" data-act="view" data-v="preset">Preset</button><button class="vtab ${view === 'info' ? 'on' : ''}" data-act="view" data-v="info">Skills &amp; combo's</button></div>`
    : '';

  const clean = (s) => esc(String(s ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  const stat = (label, v) => (v && v !== '0' ? `<span class="stat">${label}: <b>${esc(v)}</b></span>` : '');

  function infoBody(c, d) {
    const key = c.key;
    const list = (combos[key] ||= []);
    const skills = d
      ? [{ k: 'P', name: d.passive.name, desc: d.passive.description, img: `https://ddragon.leagueoflegends.com/cdn/${D.version}/img/passive/${d.passive.image}` },
         ...d.spells.map((s, i) => ({
           k: 'QWER'[i], name: s.name, desc: s.description, img: `https://ddragon.leagueoflegends.com/cdn/${D.version}/img/spell/${s.image}`,
           stats: stat('Cooldown', s.cooldown ? s.cooldown + 's' : '') + stat('Kosten', s.cost && s.cost !== '0' ? s.cost + (d.partype ? ' ' + d.partype : '') : '') + stat('Bereik', Number(s.range) >= 5000 ? 'zeer groot' : s.range),
         }))]
      : [];
    const skillHtml = d
      ? skills.map((s) => `<div class="skill"><div class="skey">${s.k}</div><img src="${s.img}" alt=""><div class="sbody"><div class="sname">${esc(s.name)}</div><div class="sdesc">${clean(s.desc)}</div><div class="stats">${s.stats || ''}</div></div></div>`).join('')
      : '<div class="empty warn">Kon de skills niet laden (geen internet?).</div>';
    const tips = (arr) => (arr && arr.length ? `<ul>${arr.map((t) => `<li>${clean(t)}</li>`).join('')}</ul>` : '<div class="hint">Geen tips beschikbaar.</div>');
    const comboHtml = list.map((cb, i) => `<div class="combo">
        <div class="combo-head"><input data-combo="title" data-i="${i}" value="${esc(cb.title)}" placeholder="Naam combo"><button class="btn danger" data-act="delcombo" data-i="${i}">Verwijder</button></div>
        <input class="seq" data-combo="seq" data-i="${i}" value="${esc(cb.seq)}" placeholder="bv. Q > W > AA > E">
        <textarea data-combo="tip" data-i="${i}" rows="2" placeholder="Tip of uitleg">${esc(cb.tip)}</textarea></div>`).join('');
    return `<div class="card"><div class="row" style="align-items:center"><img src="${champImg(c.id)}" alt="" style="width:56px;height:56px;border-radius:50%;border:2px solid var(--gold)">
        <div><div style="font-size:20px;font-weight:700;color:var(--gold)">${esc(c.name)}</div><div class="hint" style="margin:0">${esc(d ? d.title : '')}${d && d.partype ? ' · ' + esc(d.partype) : ''}</div></div></div></div>
      <div class="card"><div class="row" style="align-items:end"><label class="grow">Skill-volgorde (wat je het eerst maxt)<input data-skill="${key}" value="${esc(settings.skillOrders[key] || '')}" placeholder="bv. Q > W > E"></label></div>
        <div class="hint">Wordt in de overlay getoond. Mijn invulling is een algemene richtlijn; pas hem aan naar jouw build.</div></div>
      <div class="card"><h2>Skills</h2>${skillHtml}</div>
      <div class="card"><h2>Combo's</h2>${comboHtml || '<div class="hint">Nog geen combos. Voeg er één toe.</div>'}
        <button class="btn" data-act="addcombo" style="margin-top:8px">+ Combo toevoegen</button>
        <div class="hint">Combo's zijn je eigen notities; de eerste voorbeelden zijn algemene tips van mij. Pas ze aan naar jouw speelstijl.</div></div>
      <div class="two"><div class="card"><h2>Tips als je ${esc(c.name)} speelt</h2>${tips(d && d.allytips)}</div>
      <div class="card"><h2>Tips tegen ${esc(c.name)}</h2>${tips(d && d.enemytips)}</div></div>`;
  }

  async function renderInfo() {
    const el = $('#editor');
    const key = selChamp;
    const c = D.champions.find((x) => x.key === key);
    if (!c) { el.innerHTML = viewTabs() + '<div class="empty" style="margin-top:60px">Kies eerst een champion.</div>'; return; }
    if (detailCache[key] === undefined) {
      el.innerHTML = viewTabs() + '<div class="empty" style="margin-top:60px">Laden…</div>';
      const r = await api.champDetail({ id: c.id, version: D.version });
      detailCache[key] = r.ok ? r.data : null;
      if (view !== 'info' || selChamp !== key) return; // je bent intussen al verder gegaan
    }
    el.innerHTML = viewTabs() + infoBody(c, detailCache[key]);
  }

  function renderEditor() {
    if (view === 'info' && selChamp) renderInfo();
    else { renderPresetEditor(); $('#editor').insertAdjacentHTML('afterbegin', viewTabs()); }
    const c = D && D.champions.find((x) => x.key === selChamp);
    const ek = selChamp + '|' + selId + '|' + view;
    if (ek !== renderEditor.last) { renderEditor.last = ek; const ed = $('#editor'); ed.classList.remove('enter'); void ed.offsetWidth; ed.classList.add('enter'); clearTimeout(renderEditor.t); renderEditor.t = setTimeout(() => ed.classList.remove('enter'), 900); }
    if (c) $('#editor').insertAdjacentHTML('afterbegin', `<div class="splash" style="background-image:url('https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${c.id}_0.jpg')"></div>`);
  }

  function renderAll() { renderList(); renderEditor(); }

  // ---------- item picker ----------
  function renderPicker() {
    const box = $('#picker');
    if (pickerBlock === null) { box.classList.add('hidden'); return; }
    const p = cur();
    const q = pickerQ.toLowerCase();
    const baseIds = new Set(D.items.filter((x) => x.id.length <= 4).map((x) => x.id));
    const match = (i) => {
      if (q &&!i.name.toLowerCase().includes(q)) return false;
      if (pickerHideActive && i.active) return false;
      if (i.id.length > 4 && baseIds.has(i.id.slice(-4))) return false; // variant van een ander spelmodus (bv. 323004 = Manamune)
      if (pickerCats.size && ![...pickerCats].every((k) => itemCats(i).some((c) => c.k === k))) return false;
      switch (pickerFilter) {
        case 'final': return !i.hasInto && i.total >= 1000;
        case 'boots': return i.tags.includes('Boots');
        case 'start': return i.tags.includes('Lane') || i.tags.includes('Jungle');
        case 'comp': return i.hasInto;
        default: return true;
      }
    };
    const items = D.items.filter(match).slice(0, 300);
    box.classList.remove('hidden');
    box.innerHTML = `<div class="modal">
      <div class="modal-head"><strong style="color:var(--gold)">Items toevoegen aan “${esc(p.items.blocks[pickerBlock]?.name)}”</strong>
        <input id="pq" value="${esc(pickerQ)}" placeholder="Zoek item…"><button class="btn gold" data-act="pclose">Klaar</button></div>
      <div class="chips">${FILTERS.map(([k, l]) => `<button class="chip ${k === pickerFilter ? 'on' : ''}" data-act="pfilter" data-k="${k}">${l}</button>`).join('')}
        <label class="chk" style="margin-left:auto"><input type="checkbox" id="hideActive" ${pickerHideActive ? 'checked' : ''}> Verberg items met een active</label></div>
      <div class="chips"><span class="hint" style="margin:0 4px 0 0;align-self:center">Wat doet het:</span>${ITEM_CATS.map(([k, l]) => `<button class="chip cat c-${k} ${pickerCats.has(k) ? 'on' : ''}" data-act="pcat" data-k="${k}">${l}</button>`).join('')}${pickerCats.size ? '<button class="chip" data-act="pcat" data-k="">✕ wis</button>' : ''}</div>
      <div class="hint" style="margin:0">${items.length} items · ga met je muis over een item voor uitleg</div>
      <div class="pgrid">${items.map((i) => `<div class="pitem" data-item="${i.id}" data-act="padd" data-id="${i.id}"><img src="${itemImg(i.id)}" alt="">${i.active ? '<span class="act-badge" title="Heeft een active">A</span>' : ''}<div>${esc(i.name)}</div><div class="pcost">${i.total}g</div></div>`).join('') || '<div class="empty">Geen items gevonden.</div>'}</div>
    </div>`;
    const input = $('#pq');
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }

  // ---------- rune-logica ----------
  function rowOfSub(r, runeId) {
    const sub = style(r.subStyleId);
    return sub ? sub.slots.findIndex((s) => s.runes.some((x) => x.id === runeId)) : -1;
  }

  function runePayload(p) {
    const r = p.runes;
    if (!r.primaryStyleId || !r.subStyleId || r.primary.some((x) => !x) || r.secondary.length !== 2) return null;
    const sec = [...r.secondary].sort((a, b) => rowOfSub(r, a) - rowOfSub(r, b));
    return { primaryStyleId: r.primaryStyleId, subStyleId: r.subStyleId, selectedPerkIds: [...r.primary, ...sec, ...r.shards] };
  }

  // ---------- overlay ----------
  let ovSent = false;
  const runeIcon = (id) => {
    for (const s of D.runes) for (const sl of s.slots) for (const r of sl.runes) if (r.id === id) return runeImg(r.icon);
    return '';
  };
  function overlayPayload(p0) {
    const p = resolved(p0);
    const r = p.runes;
    const sp = effSpells(p0);
    const sec = [...r.secondary].sort((a, b) => rowOfSub(r, a) - rowOfSub(r, b));
    return {
      title: p.name,
      sub: `${p.champion || 'Alle champions'}${p.vsChampion ? ' tegen ' + p.vsChampion : ''}${p.role ? ' · ' + p.role : ''}`,
      primary: r.primary.filter(Boolean).map(runeIcon),
      secondary: sec.map(runeIcon),
      shards: r.shards.map((id, i) => SHARD_ROWS[i].opts.find((o) => o.id === id)?.n || String(id)),
      blocks: p.items.blocks.filter((b) => b.ids.length).map((b) => ({ name: b.name || 'Items', icons: b.ids.map(itemImg) })),
      note: noteLines(p0).join('\n'),
      spells: sp ? sp.map(spellImg).filter(Boolean) : [],
      skillOrder: settings.skillOrders[p0.championKey] || '',
      buy: p.items.blocks.filter((b) => !/start|situat|onderde/i.test(b.name)).flatMap((b) => b.ids).slice(0, 6).map(itemImg),
    };
  }
  async function sendOverlay(p) { ovSent = true; await api.overlaySet(overlayPayload(p)); }
  const setOvBtn = (on) => { $('#ovBtn').textContent = 'Overlay: ' + (on ? 'aan' : 'uit'); };

  // ---------- toepassen in de client ----------
  let pageChoice = null;
  let pendingRec = null; // reserve-runes die wachten op een runepagina-keuze
  async function doRecommended(pageId, ctx) {
    pendingRec = ctx;
    const res = await api.applyRecommended({ ...ctx, pageId });
    if (res.needPage) return showPagePicker(res.needPage);
    pendingRec = null;
    toast(`Geen preset gevonden voor ${ctx.name}.\n` + [...res.messages, ...res.errors.map((e) => '⚠ ' + e)].join('\n'), res.ok ? 'ok' : 'err');
  }

  let applyTarget = null; // preset waar een openstaande runepagina-keuze bij hoort
  let appliedPreset = null; // laatst toegepaste preset (voor overlay en live-advies)
  async function doApply(pageId, preset, auto) {
    const p0 = preset || (pageId && applyTarget) || cur();
    const p = resolved(p0); // runes/items van de basis als deze preset die volgt
    applyTarget = p0;
    const btn = document.querySelector('[data-act="apply"]');
    if (btn) btn.disabled = true;
    const spells = settings.spellsAuto !== false ? effSpells(p0) : null;
    // alleen de gekozen set naar de client, anders loopt de winkel vol
    const res = await api.apply({ preset: p, runePayload: runePayload(p), presets: [p], pageId, onlyThis: true, spells, cleanSets: settings.cleanSets === true });
    if (btn) btn.disabled = false;
    if (res.needPage) { applyTarget = p0; return showPagePicker(res.needPage); }
    if (res.messages.length) {
      appliedPreset = p0;
      sendOverlay(p0); // overlay toont de laatst toegepaste preset
      applylog.push({ ts: Date.now(), presetId: p0.id, name: p0.name, champKey: p0.championKey });
      applylog = applylog.slice(-500);
      api.storeSave('applylog', applylog);
    }
    const prefix = auto ? `Automatisch geladen: “${p0.name}”\n` : '';
    toast(prefix + [...res.messages, ...res.errors.map((e) => '⚠ ' + e)].join('\n'), res.ok ? 'ok' : 'err');
  }

  // ---------- champ select: kies automatisch de beste preset ----------
  const POS = { Top: 'top', Jungle: 'jungle', Mid: 'middle', ADC: 'bottom', Support: 'utility' };
  const cName = (key) => D.champions.find((c) => c.key === String(key))?.name || '?';

  // Score: champion + tegenstander + rol. Tegenstander in je lane telt zwaarder dan ergens anders in het vijandelijke team.
  function bestPreset(cs) {
    const enemies = cs.enemies.filter((e) => e.championId);
    const lane = cs.myPosition ? enemies.find((e) => e.position === cs.myPosition) : null;
    const run = (anyRole) => {
      let best = null, bestScore = 0;
      for (const p of presets) {
        if (!p.championKey || p.championKey !== String(cs.myChampionId)) continue;
        const wrongRole = !!(p.role && cs.myPosition && POS[p.role] !== cs.myPosition);
        if (wrongRole && !anyRole) continue;
        let s = wrongRole ? 1 : 5;
        if (p.role && cs.myPosition && !wrongRole) s += 2;
        if (p.vsKey) {
          if (lane && String(lane.championId) === p.vsKey) s += 10;
          else if (enemies.some((e) => String(e.championId) === p.vsKey)) s += 6;
          else continue;
        }
        if (s > bestScore) { best = p; bestScore = s; }
      }
      return best;
    };
    // Geen preset voor jouw rol? Neem dan de beste van een andere rol, zodat je toch een item set hebt.
    return run(false) || run(true);
  }

  let lastApplied = null, candidate = null, candidateCount = 0, csBusy = false, lastShown = '';
  let manualId = '', manualChamp = ''; // handmatig gekozen preset voor de huidige champ select
  const manualPreset = (cs) => (manualId && manualChamp === String(cs.myChampionId) ? presets.find((p) => p.id === manualId) || null : null);
  function pickSelect(cs) {
    const mine = presets.filter((p) => p.championKey === String(cs.myChampionId));
    const fits = (p) => (!p.role || !cs.myPosition || POS[p.role] === cs.myPosition ? 1 : 0);
    mine.sort((a, b) => (fits(b) - fits(a)) || a.name.localeCompare(b.name));
    const lab = (p) => esc(p.name + (p.role ? ' · ' + p.role : '') + (p.vsChampion ? ' · vs ' + p.vsChampion : ''));
    const sel = manualPreset(cs)?.id;
    return '<select id="manualPick" title="Kies zelf een build voor deze game, of laat de app automatisch kiezen op basis van je tegenstander"><option value="">Automatisch (beste match)</option>' +
      mine.map((p) => '<option value="' + esc(p.id) + '"' + (sel === p.id ? ' selected' : '') + '>' + lab(p) + '</option>').join('') + '</select>';
  }
  async function pollChampSelect() {
    if (csBusy || !D) return;
    csBusy = true;
    try {
      const cs = await api.champSelect();
      const box = $('#cs');
      if (!cs.active || !cs.myChampionId) {
        box.classList.add('hidden'); lastApplied = null; candidate = null; lastShown = ''; lastEnemyKeys = []; manualId = ''; manualChamp = ''; return;
      }
      const lane = cs.myPosition ? cs.enemies.find((e) => e.position === cs.myPosition && e.championId) : null;
      const label = `${cName(cs.myChampionId)}${lane ? ' vs ' + cName(lane.championId) : ''}`;
      const man = manualPreset(cs);
      const pick = man || bestPreset(cs);
      lastEnemyKeys = cs.enemies.filter((e) => e.championId).map((e) => String(e.championId));
      const nl = noteLines({ championKey: String(cs.myChampionId), vsKey: '' });
      const noteHtml = nl.length ? `<div class="csnote">📝 ${esc(nl.join(' · '))}</div>` : '';
      const setBar = (h) => {
        if (document.activeElement && document.activeElement.id === 'manualPick' && box.contains(document.activeElement)) return; // niet herladen terwijl je kiest
        const html = `<div class="csrow">${h} ${pickSelect(cs)}</div>${noteHtml}`;
        if (box.innerHTML !== html) box.innerHTML = html;
      };
      // laat in de app jouw champion en de passende preset zien (alleen bij een wijziging, zodat je zelf kunt blijven bladeren)
      const shown = `${cs.myChampionId}|${pick ? pick.id : ''}`;
      if ($('#follow').checked && shown !== lastShown) {
        lastShown = shown;
        selChamp = String(cs.myChampionId);
        selId = pick ? pick.id : firstOf(selChamp)?.id ?? null;
        renderAll();
      }
      box.classList.remove('hidden');
      if (!pick) {
        csCtx = { cs, lane };
        const key = 'rec-' + cs.myChampionId;
        // reserve: aanbevolen runes van de client, ook pas na twee gelijke polls
        candidateCount = candidate === key ? candidateCount + 1 : 1;
        candidate = key;
        const useRec = $('#auto').checked && $('#rec').checked;
        let note = useRec ? ' · aanbevolen runes' : '';
        if (useRec && candidateCount >= 2 && lastApplied !== key) {
          lastApplied = key;
          await doRecommended(undefined, { championId: cs.myChampionId, position: cs.myPosition, name: `${cName(cs.myChampionId)} aanbevolen` });
        }
        if (lastApplied === key) note += ' ✓';
        setBar(`Champ select: <b>${esc(label)}</b> · geen preset${note} <button class="btn" data-act="makefor">Maak preset</button>`);
        return;
      }
      const manTag = man ? ' <span class="hint">(handmatig gekozen)</span>' : '';
      const otherRole = man ? '' : pick.role && cs.myPosition && POS[pick.role] !== cs.myPosition ? ` <span class="hint">(preset voor ${esc(pick.role)}, geen eigen preset voor jouw rol)</span>` : '';
      setBar(`Champ select: <b>${esc(label)}</b> → <b>${esc(pick.name)}</b>${manTag}${otherRole}${lastApplied === pick.id ? ' ✓' : ''}`);
      // pas pas toe als dezelfde preset twee polls achter elkaar de beste is (voorkomt gewisselde runes bij hoveren)
      candidateCount = candidate === pick.id ? candidateCount + 1 : 1;
      candidate = pick.id;
      if ($('#auto').checked && candidateCount >= 2 && lastApplied !== pick.id) {
        lastApplied = pick.id;
        await doApply(undefined, pick, true);
        setBar(`Champ select: <b>${esc(label)}</b> → <b>${esc(pick.name)}</b> ✓`);
      }
    } finally { csBusy = false; }
  }
  let csCtx = null;

  function showPagePicker(pages) {
    pageChoice = pages;
    const box = $('#picker');
    box.classList.remove('hidden');
    box.innerHTML = `<div class="modal" style="height:auto;max-width:520px">
      <strong style="color:var(--gold)">Je client heeft geen vrije runepagina</strong>
      <div class="hint">Kies welke pagina de app mag gebruiken. <span class="warn">Die pagina wordt overschreven en hernoemd naar “FC: …”.</span> Hij wordt daarna steeds opnieuw gebruikt voor je presets; je andere pagina's blijven ongemoeid.</div>
      ${pages.map((pg) => `<button class="btn" style="text-align:left" data-act="pickpage" data-id="${esc(pg.id)}">${esc(pg.name)}</button>`).join('')}
      <button class="btn" data-act="pclose">Annuleren</button></div>`;
  }

  // ---------- live game: volgend item en advies op basis van het vijandelijke team ----------
  // Ruwe lijsten uit eigen kennis; bedoeld als hint, niet als waarheid.
  const HEALERS = new Set(['Soraka', 'Yuumi', 'Nami', 'Sona', 'Aatrox', 'Warwick', 'Vladimir', 'Swain', 'Dr. Mundo', 'Sylas', 'Olaf', 'Briar', 'Nunu & Willump', 'Mordekaiser', 'Fiora']);
  const HARDCC = new Set(['Leona', 'Nautilus', 'Amumu', 'Sejuani', 'Malphite', 'Morgana', 'Lissandra', 'Skarner', 'Rell', 'Alistar', 'Blitzcrank', 'Thresh', 'Maokai', 'Zac', 'Ornn', 'Rammus', 'Ashe', 'Vi', 'Sion', 'Braum', 'Janna', 'Taric', 'Elise', 'Syndra', 'Fiddlesticks', 'Cassiopeia', 'Veigar', 'Lux']);
  const TIP_DEFS = [
    { test: (s) => s.magicShare >= 0.6, why: (s) => `Veel magic damage (±${Math.round(s.magicShare * 100)}%): overweeg magic resist`, ids: [3156, 3102, 3139, 3111] },
    { test: (s) => s.magicShare <= 0.35, why: (s) => `Vooral AD (±${Math.round((1 - s.magicShare) * 100)}%): overweeg armor`, ids: [3047, 3026, 3110, 3143] },
    { test: (s) => s.healers >= 2, why: (s) => `${s.healers} vijanden met veel healing: anti-heal`, ids: [3033, 3123, 3165, 3075] },
    { test: (s) => s.tanks >= 2, why: (s) => `${s.tanks} tanks: penetratie of %HP-schade`, ids: [3036, 6694, 3135, 3071] },
    { test: (s) => s.cc >= 3, why: (s) => `${s.cc} vijanden met veel CC: tenacity`, ids: [3111, 3139] },
  ];
  const itemObj = (id) => D.items.find((i) => i.id === String(id));

  // ---------- iteminfo en categorieën ----------
  // Categorieën op basis van wat een item doet (tags uit Data Dragon). Een item kan in meerdere categorieën vallen.
  const ITEM_CATS = [
    ['mana', 'Mana', ['Mana', 'ManaRegen']],
    ['health', 'Health', ['Health', 'HealthRegen']],
    ['ad', 'Kracht (AD)', ['Damage']],
    ['ap', 'Ability Power (AP)', ['SpellDamage']],
    ['burst', 'Burst / penetratie', ['ArmorPenetration', 'MagicPenetration']],
    ['as', 'Aanvalssnelheid', ['AttackSpeed', 'OnHit']],
    ['crit', 'Crit', ['CriticalStrike']],
    ['haste', 'Ability haste', ['AbilityHaste', 'CooldownReduction']],
    ['armor', 'Armor', ['Armor']],
    ['mr', 'Magic resist', ['SpellBlock', 'MagicResist']],
    ['vamp', 'Levensroof', ['LifeSteal', 'SpellVamp']],
    ['speed', 'Snelheid', ['NonbootsMovement', 'Boots']],
  ];
  const itemCats = (it) => ITEM_CATS.filter(([, , tags]) => (it.tags || []).some((t) => tags.includes(t))).map(([k, l]) => ({ k, l }));
  const STAT_NL = {
    'Attack Damage': 'Aanvalsschade (AD)', 'Ability Power': 'Ability Power (AP)', 'Attack Speed': 'Aanvalssnelheid', 'Critical Strike Chance': 'Kans op crit',
    'Move Speed': 'Bewegingssnelheid', 'Life Steal': 'Levensroof', 'Magic Resist': 'Magic resist', 'Base Health Regen': 'Health-herstel',
    'Base Mana Regen': 'Mana-herstel', 'Heal and Shield Power': 'Kracht van heals en shields', 'Magic Penetration': 'Magic penetratie',
    'Armor Penetration': 'Armor penetratie', 'Lethality': 'Lethality (burst tegen armor)', 'Ability Haste': 'Ability haste (kortere cooldowns)',
  };
  const STAT_SHORT = { 'Attack Damage': 'AD', 'Ability Power': 'AP', 'Attack Speed': 'AS', 'Critical Strike Chance': 'crit', 'Ability Haste': 'AH', 'Move Speed': 'MS', 'Magic Resist': 'MR', 'Life Steal': 'lifesteal', 'Lethality': 'lethality', 'Magic Penetration': 'mpen' };
  const descCache = new Map();
  // Beschrijving uit Data Dragon omzetten naar veilige HTML (alleen tekst, <br> en spans met een class).
  function itemDesc(it) {
    if (descCache.has(it.id)) return descCache.get(it.id);
    const doc = new DOMParser().parseFromString('<div>' + (it.desc || '') + '</div>', 'text/html');
    const root = doc.body.firstChild;
    const stats = [];
    const st = root.querySelector('stats');
    if (st) {
      const parts = st.innerHTML.split(/<br\s*\/?>/i);
      for (const part of parts) {
        const d = doc.createElement('div'); d.innerHTML = part;
        const txt = d.textContent.trim(); if (!txt) continue;
        const m = txt.match(/^([\d.]+%?)\s+(.+)$/);
        stats.push(m ? { v: m[1], name: m[2].trim() } : { v: '', name: txt });
      }
      st.remove();
    }
    const walk = (n) => {
      if (n.nodeType === 3) return esc(n.textContent);
      if (n.nodeType !== 1) return '';
      const t = n.tagName.toLowerCase();
      if (t === 'br') return '<br>';
      const inner = [...n.childNodes].map(walk).join('');
      return t === 'li' ? '<br>• ' + inner : `<span class="dd-${t.replace(/[^a-z]/g, '')}">${inner}</span>`;
    };
    let body = [...root.childNodes].map(walk).join('').replace(/^(\s*<br>)+|(<br>\s*)+$/g, '').replace(/(<br>\s*){3,}/g, '<br><br>');
    // lege mainText-wrapper kan nog <br>'s aan het begin hebben
    body = body.replace(/^<span class="dd-maintext">(\s*<br>)+/, '<span class="dd-maintext">').replace(/(<br>\s*)+(?=(<\/span>\s*)*$)/, '');
    const out = { stats, body };
    descCache.set(it.id, out);
    return out;
  }
  const shortStats = (id) => { const it = itemObj(id); if (!it) return ''; return itemDesc(it).stats.filter((x) => x.v).slice(0, 3).map((x) => `${x.v} ${STAT_SHORT[x.name] || x.name}`).join(' · '); };
  function itemTipHtml(id) {
    const it = itemObj(id);
    if (!it) return `<div class="tt-name">Item ${esc(id)}</div><div class="hint">Bestaat niet meer in deze patch.</div>`;
    const d = itemDesc(it);
    const cats = itemCats(it);
    const from = (it.from || []).map((c) => itemObj(c)).filter(Boolean);
    return `<div class="tt-head"><img src="${itemImg(it.id)}" alt=""><div><div class="tt-name">${esc(it.name)}</div><div class="tt-cost">${it.total} goud${from.length ? ' · gemaakt van ' + from.map((c) => esc(c.name)).join(', ') : ''}</div></div></div>
      ${it.active ? '<div class="tt-warn">⚠ Heeft een active: je moet hem indrukken om te gebruiken</div>' : ''}
      ${cats.length ? `<div class="tt-cats">${cats.map((c) => `<span class="tt-cat c-${c.k}">${esc(c.l)}</span>`).join('')}</div>` : ''}
      ${d.stats.length ? `<div class="tt-stats">${d.stats.map((x) => `<div><b>${esc(x.v)}</b> ${esc(STAT_NL[x.name] || x.name)}</div>`).join('')}</div>` : ''}
      ${d.body.replace(/<[^>]+>|\s/g, '') ? `<div class="tt-body">${d.body}</div>` : ''}
      ${it.plain ? `<div class="tt-plain">${esc(it.plain)}</div>` : ''}`;
  }
  // ---------- rune-uitleg ----------
  const TREE_NL = {
    8000: 'Precision: blijvende schade, aanvalssnelheid en lange gevechten.',
    8100: 'Domination: burst-schade, snel een champion afmaken en jagen.',
    8200: 'Sorcery: sterkere abilities, poke, mana en snelheid.',
    8400: 'Resolve: taaiheid, health, shields en overleven.',
    8300: 'Inspiration: handige trucs, extra goud, items en summoner spells.',
  };
  const SHARD_NL = {
    Adaptive: '+9 AD of +15 AP (wat je champion het meest gebruikt). Meer schade, ook voor poke en burst.',
    'Attack Speed': '+10% aanvalssnelheid: sneller auto-attacken.',
    'Ability Haste': '+8 ability haste: je abilities zijn sneller weer klaar.',
    'Move Speed': '+2% bewegingssnelheid: makkelijker ontwijken en achtervolgen.',
    'Health Scaling': '+10 tot 180 health, groeit mee met je level.',
    Health: '+65 health meteen: sterker in de vroege lane.',
    Tenacity: '+15% tenacity en slow-weerstand: korter vastgezet door stuns en slows.',
  };
  function richText(html) {
    const doc = new DOMParser().parseFromString('<div>' + (html || '') + '</div>', 'text/html');
    const walk = (n) => {
      if (n.nodeType === 3) return esc(n.textContent);
      if (n.nodeType !== 1) return '';
      const t = n.tagName.toLowerCase();
      if (t === 'br') return '<br>';
      if (t === 'hr') return '<br>';
      const inner = [...n.childNodes].map(walk).join('');
      if (t === 'b' || t === 'strong') return '<b>' + inner + '</b>';
      if (t === 'i') return '<span class="dd-rules">' + inner + '</span>';
      if (t.includes('keyword')) return '<span class="dd-attention">' + inner + '</span>';
      return inner;
    };
    return [...doc.body.firstChild.childNodes].map(walk).join('').replace(/(<br>\s*){3,}/g, '<br><br>').replace(/^(\s*<br>)+|(<br>\s*)+$/g, '');
  }
  function runeById(id) {
    for (const st of D.runes) for (const [si, sl] of st.slots.entries()) for (const r of sl.runes) if (r.id === Number(id)) return { r, st, si };
    return null;
  }
  function runeTipHtml(id) {
    const x = runeById(id);
    if (!x) return '<div class="hint">Onbekende rune.</div>';
    const slotName = x.si === 0 ? 'Keystone (hoofdrune)' : `Rij ${x.si}`;
    return `<div class="tt-head"><img src="${runeImg(x.r.icon)}" alt=""><div><div class="tt-name">${esc(x.r.name)}</div><div class="tt-cost">${esc(x.st.name)} · ${slotName}</div></div></div>
      <div class="tt-stats">${richText(x.r.shortDesc)}</div><div class="tt-body">${richText(x.r.longDesc)}</div>`;
  }
  function treeTipHtml(id) {
    const st = style(Number(id));
    if (!st) return '';
    const keys = st.slots[0].runes.map((r) => esc(r.name)).join(', ');
    return `<div class="tt-head"><img src="${runeImg(st.icon)}" alt=""><div class="tt-name">${esc(st.name)}</div></div><div class="tt-body">${esc(TREE_NL[st.id] || '')}<br><br><span class="hint">Keystones: ${keys}</span></div>`;
  }

  // zwevende uitleg bij elk element met data-item
  const tipBox = document.createElement('div'); tipBox.id = 'itemtip'; tipBox.className = 'hidden'; document.body.appendChild(tipBox);
  let tipFor = null;
  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest && e.target.closest('[data-item],[data-rune],[data-tree],[data-shardtip]');
    if (!el || !D) { if (tipFor) { tipFor = null; tipBox.classList.add('hidden'); } return; }
    if (el === tipFor) return;
    tipFor = el; tipBox.innerHTML = el.dataset.item ? itemTipHtml(el.dataset.item) : el.dataset.rune ? runeTipHtml(el.dataset.rune) : el.dataset.tree ? treeTipHtml(el.dataset.tree)
      : `<div class="tt-name">${esc(el.dataset.shardtip)}</div><div class="tt-body">${esc(SHARD_NL[el.dataset.shardtip] || '')}</div>`; tipBox.classList.remove('hidden');
    const r = el.getBoundingClientRect(), w = tipBox.offsetWidth, h = tipBox.offsetHeight;
    let x = r.right + 10, y = r.top;
    if (x + w > innerWidth - 8) x = Math.max(8, r.left - w - 10);
    if (y + h > innerHeight - 8) y = Math.max(8, innerHeight - h - 8);
    tipBox.style.left = x + 'px'; tipBox.style.top = y + 'px';
  });
  document.addEventListener('click', () => { tipFor = null; tipBox.classList.add('hidden'); }, true);
  const liveChamp = (name) => {
    const n = String(name || '').toLowerCase();
    return D.champions.find((c) => c.name.toLowerCase() === n) || D.champions.find((c) => c.id.toLowerCase() === n.replace(/[^a-z]/g, ''));
  };

  function liveTips(champs) {
    const atk = champs.reduce((a, c) => a + (c.info?.attack || 0), 0);
    const mag = champs.reduce((a, c) => a + (c.info?.magic || 0), 0);
    const s = {
      magicShare: atk + mag ? mag / (atk + mag) : 0.5,
      healers: champs.filter((c) => HEALERS.has(c.name)).length,
      tanks: champs.filter((c) => (c.tags || []).includes('Tank')).length,
      cc: champs.filter((c) => HARDCC.has(c.name)).length,
    };
    if (champs.length < 3) return []; // te weinig info
    return TIP_DEFS.filter((t) => t.test(s)).map((t) => ({
      why: t.why(s),
      icons: t.ids.filter((id) => itemObj(id)).map((id) => ({ url: itemImg(id), name: itemObj(id).name })),
    }));
  }

  let liveSig = '', wasInGame = false, liveSnap = null, livelog = [];
  // goudinkomen schatten: tel alleen stijgingen tussen twee metingen (uitgeven telt niet), neem de laatste ~90 seconden
  let goldLast = null, goldLog = [];
  function goldRate(time, gold) {
    if (goldLast && time < goldLast.t) { goldLog = []; goldLast = null; } // nieuwe game
    if (goldLast && time > goldLast.t) {
      const d = gold - goldLast.g;
      if (d > 0 && d < 1500) goldLog.push({ t: time, d });
    }
    goldLast = { t: time, g: gold };
    goldLog = goldLog.filter((x) => x.t > time - 90);
    if (!goldLog.length) return 0;
    const span = Math.max(20, time - goldLog[0].t + 2);
    return goldLog.reduce((a, x) => a + x.d, 0) / Math.min(90, span);
  }
  // wat kost dit item nog, rekening houdend met onderdelen die je al hebt
  function remainingCost(id, ownedList) {
    const it = itemObj(id);
    if (!it) return 0;
    if (!it.from || !it.from.length) return it.total;
    let cost = it.total;
    for (const cid of it.from.map(String)) {
      const i = ownedList.indexOf(cid);
      if (i >= 0) { ownedList.splice(i, 1); const c = itemObj(cid); cost -= c ? c.total : 0; }
    }
    return Math.max(0, cost);
  }
  // ---------- live: terug-melding, sterke momenten en gegevens voor het rapport na de game ----------
  let spikes = [], prevLevel = 0, prevOwned = null, rec = null;
  const RICH_GOLD = 1300; // zoveel goud op zak telt als "veel goud niet uitgegeven"
  const fmtT = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  function addSpike(text, kind, t) { spikes.push({ text, kind: kind || 'spike', until: t + 12 }); spikes = spikes.slice(-3); }

  // wat kun je nu kopen: het volgende item, of anders het duurste onderdeel ervan dat je kunt betalen
  function buyAdvice(g, nid, ownedList) {
    const it = itemObj(nid);
    if (!it) return null;
    const cost = remainingCost(nid, [...ownedList]);
    if (cost <= g.gold) return { name: it.name, img: itemImg(nid), full: true };
    const have = [...ownedList];
    const parts = (it.from || []).map(String).filter((c) => { const i = have.indexOf(c); if (i >= 0) { have.splice(i, 1); return false; } return true; })
      .map((c) => itemObj(c)).filter((c) => c && remainingCost(c.id, [...ownedList]) <= g.gold && c.total >= 700)
      .sort((a, b) => b.total - a.total);
    if (parts.length) return { name: parts[0].name, img: itemImg(parts[0].id), part: it.name };
    return null;
  }

  function trackGame(g, preset, order, oppLevel) {
    if (!rec || g.time < rec.lastT - 5) {
      rec = { ts: Date.now() - g.time * 1000, champ: g.me.champion, champKey: '', preset: preset ? preset.name : '', order, done: {}, cs: {}, lvl6: null,
        rich: [], richStart: null, richMax: 0, deaths: [], kills: [], lastT: 0, last: null, result: '', opp: '', oppLevelBehind: 0, samples: [] };
    }
    const t = g.time; rec.lastT = t;
    if (preset && !rec.preset) { rec.preset = preset.name; rec.order = order; }
    if (order && order.length) rec.order = order;
    for (const id of g.me.items.map(String)) if (!(id in rec.done) && itemObj(id) && itemObj(id).total >= 900) rec.done[id] = t;
    for (const m of [10, 15, 20]) if (rec.cs[m] == null && t >= m * 60) rec.cs[m] = g.me.cs;
    if (rec.lvl6 == null && g.level >= 6) rec.lvl6 = t;
    if (g.gold >= RICH_GOLD && !g.me.isDead) { if (rec.richStart == null) { rec.richStart = t; rec.richMax = 0; } rec.richMax = Math.max(rec.richMax, g.gold); }
    else if (rec.richStart != null) { const dur = t - rec.richStart; if (dur >= 45) rec.rich.push({ t: rec.richStart, dur, gold: rec.richMax }); rec.richStart = null; }
    if (!rec.samples.length || t - rec.samples[rec.samples.length - 1].t >= 60) rec.samples.push({ t, cs: g.me.cs, lvl: g.level, opp: oppLevel || 0 });
    // Namen in de events zijn soms met #TAG, soms zonder: vergelijk alleen het deel voor de #, zonder hoofdletters.
    const nm = (x) => String(x || '').split('#')[0].trim().toLowerCase();
    const mine = new Set([g.myName, ...(g.myNames || []), ...(g.me.names || [])].map(nm).filter(Boolean));
    const champOf = (name) => { const p = g.players.find((x) => [x.name, ...(x.names || [])].some((n) => nm(n) === nm(name))); return p ? p.champion : name; };
    for (const e of g.events) {
      if (e.n === 'ChampionKill' && mine.has(nm(e.victim)) && !rec.deaths.some((x) => x.id === e.id)) rec.deaths.push({ id: e.id, t: e.t, by: champOf(e.killer) });
      if (e.n === 'ChampionKill' && mine.has(nm(e.killer)) && !rec.kills.some((x) => x.id === e.id)) rec.kills.push({ id: e.id, t: e.t });
      if (e.n === 'GameEnd' && e.result) rec.result = e.result;
    }
    // reserve: zegt het scorebord dat je vaker dood bent gegaan dan de events laten zien, tel het moment nu
    while (rec.deaths.length < g.me.d) rec.deaths.push({ id: 'sb' + rec.deaths.length, t, by: '' });
    rec.last = { t, k: g.me.k, d: g.me.d, a: g.me.a, cs: g.me.cs, ward: g.me.ward, level: g.level, items: g.me.items.map(String) };
  }

  async function finishGame() {
    if (!rec || !rec.last || rec.lastT < 240) { rec = null; return; } // korter dan 4 minuten (remake/oefenen): geen rapport
    if (rec.richStart != null && rec.lastT - rec.richStart >= 45) rec.rich.push({ t: rec.richStart, dur: rec.lastT - rec.richStart, gold: rec.richMax });
    const r = { ...rec, id: uid() }; delete r.richStart; delete r.richMax;
    rec = null;
    reports.unshift(r); reports = reports.slice(0, 30);
    await api.storeSave('reports', reports);
    reportSel = r.id; statsOpen = true; statsTab = 'report'; statsData = null; renderStats();
    toast('Je rapport van de laatste game staat klaar (Statistieken → Rapport na de game).', 'ok');
  }

  async function pollLive() {
    if (!D) return;
    const g = await api.live();
    const box = $('#live');
    if (!g || !g.me) {
      if (liveSig) { liveSig = ''; api.overlayLive(null); }
      box.classList.add('hidden');
      if (!lsIdleSent && !wasInGame) sendLiveIdle();
      if (wasInGame) { // game afgelopen
        wasInGame = false; spikes = []; prevLevel = 0; prevOwned = null; lsHist = []; sendLiveIdle();
        finishGame();
        // onthoud wie je lane-tegenstander was, zodat de game uit de client (die geen tegenstanders kent) kan worden aangevuld
        if (liveSnap && liveSnap.oppKey) { livelog.push(liveSnap); livelog = livelog.slice(-200); api.storeSave('livelog', livelog); }
        liveSnap = null;
        if (settings.autoStats !== false) {
          setTimeout(async () => { // na een korte pauze: de client en Riot hebben even nodig om de game te verwerken
            if (statsBusy) return;
            const c = await api.statsCollect({ livelog });
            let added = c.ok ? c.added : 0;
            if (settings.riotKey) { const r = await api.statsRefresh({ count: 5 }); if (r.ok) added = Math.max(added, r.added); }
            statsData = null;
            if (added) toast(`Statistieken bijgewerkt: ${added} nieuwe game(s).`, 'ok');
            if (statsOpen) renderStats();
          }, 90000);
        }
      }
      return;
    }
    wasInGame = true;
    const mine = liveChamp(g.me.champion);
    const enemies = g.players.filter((p) => p.team !== g.me.team).map((e) => ({ e, c: liveChamp(e.champion) })).filter((x) => x.c);
    lastEnemyKeys = enemies.map((x) => x.c.key);
    const laneOpp = g.me.position ? enemies.find(({ e }) => e.position === g.me.position) : null;
    if (mine) liveSnap = { ts: Date.now(), champKey: mine.key, oppKey: laneOpp ? laneOpp.c.key : '' };

    // welke preset hoort bij deze game: de laatst toegepaste voor dezelfde champion, anders de beste match
    let preset = appliedPreset && mine && appliedPreset.championKey === mine.key ? appliedPreset : null;
    if (!preset && mine) {
      preset = bestPreset({ myChampionId: Number(mine.key), myPosition: g.me.position || '', enemies: enemies.map(({ e, c }) => ({ championId: Number(c.key), position: e.position || '' })) });
    }
    let next = null, done = false, queue = [], order = [], alert = null;
    const rate = goldRate(g.time, g.gold);
    const ownedList = g.me.items.map(String);
    if (preset) {
      order = resolved(preset).items.blocks.filter((b) => !/start|situat|onderde/i.test(b.name)).flatMap((b) => b.ids.map(String));
      const owned = new Set(ownedList);
      // items die al in een gekocht item zijn opgegaan (bv. Executioner's in Mortal Reminder) tellen als gekocht
      const addParts = (id, depth) => { for (const f of (itemObj(id)?.from || [])) if (depth < 4 && !owned.has(String(f))) { owned.add(String(f)); addParts(String(f), depth + 1); } };
      for (const id of ownedList) addParts(id, 0);
      const todo = order.filter((id) => !owned.has(id));
      const nid = todo[0];
      if (nid) {
        const it = itemObj(nid);
        const cost = remainingCost(nid, [...ownedList]);
        const missing = it ? Math.max(0, cost - g.gold) : 0;
        const eta = missing && rate > 1 ? missing / rate : null;
        next = { name: it ? it.name : 'Item ' + nid, img: itemImg(nid), missing, cost, eta, stats: shortStats(nid) };
        queue = todo.slice(0, 3).map((id, i) => i === 0 ? next : { name: itemObj(id)?.name || id, img: itemImg(id), missing: 0, eta: null });
        // terug-melding: je hebt genoeg goud voor het item of een flink onderdeel ervan
        const adv = buyAdvice(g, nid, ownedList);
        if (adv) alert = { ...adv, dead: g.me.isDead, text: (g.me.isDead ? 'Je bent dood: koop nu ' : 'Genoeg goud: terug voor ') + adv.name + (adv.part ? ` (deel van ${adv.part})` : '') };
      } else if (order.length) done = true;
    }

    // sterke momenten: levels en afgemaakte items
    const oppLevel = laneOpp ? laneOpp.e.level : 0;
    if (prevLevel && g.level > prevLevel) {
      const vs = oppLevel && oppLevel < g.level ? ` · ${laneOpp.c.name} is nog level ${oppLevel}` : '';
      const txt = { 2: 'Level 2: een extra ability', 3: 'Level 3: al je basis-abilities, sterk moment voor een gevecht', 6: 'Level 6: je ult is beschikbaar', 11: 'Level 11: ult rank 2', 16: 'Level 16: ult rank 3' }[g.level];
      if (txt) addSpike(txt + vs, 'level', g.time);
      else if (vs && g.level <= 9) addSpike(`Level ${g.level}${vs}`, 'level', g.time);
    }
    prevLevel = g.level;
    if (prevOwned) {
      for (const id of new Set(ownedList)) {
        const it = itemObj(id);
        if (prevOwned.has(id) || !it || it.total < 2000 || it.hasInto && !order.includes(id)) continue;
        addSpike(`${it.name} klaar: sterk moment (${shortStats(id)})`, 'item', g.time);
      }
    }
    prevOwned = new Set(ownedList);
    spikes = spikes.filter((x) => x.until > g.time);
    trackGame(g, preset, order, oppLevel);

    const tips = liveTips(enemies.map((x) => x.c));
    const clock = fmtT(g.time);

    box.classList.remove('hidden');
    const nextTxt = next ? ` · volgende: <b>${esc(next.name)}</b> (${next.missing ? `nog ${next.missing} goud` : 'kopen!'})` : done ? ' · build compleet' : '';
    box.innerHTML = `<div class="csrow">In game <b>${clock}</b>${preset ? ' · ' + esc(preset.name) : ' · geen preset'}${nextTxt}</div>${tips.map((t) => `<div class="csnote">${esc(t.why)}</div>`).join('')}`;

    const spikeOut = spikes.map((x) => ({ text: x.text, kind: x.kind }));
    const sig = JSON.stringify([next && next.name, next && next.missing, done, tips.map((t) => t.why), Math.floor(g.time / 10), alert && alert.text, spikeOut]);
    if (sig !== liveSig) { liveSig = sig; api.overlayLive({ clock, next, done, tips, items: queue, alert, spikes: spikeOut }); }
    sendLiveGame(g, { mine, laneOpp, preset, next, done, queue, alert, spikes: spikeOut, tips, rate });
  }

  // ---------- live scherm (tweede scherm) ----------
  let lsHist = [], lsIdleSent = false;
  const itemsValue = (ids) => ids.reduce((a, id) => a + (itemObj(String(id))?.total || 0), 0);
  const DRAGONS = { Fire: 'Infernal', Water: 'Ocean', Earth: 'Mountain', Air: 'Cloud', Hextech: 'Hextech', Chemtech: 'Chemtech', Elder: 'Elder' };
  function sendLiveGame(g, x) {
    const nm = (s) => String(s || '').split('#')[0].trim().toLowerCase();
    const byName = (name) => g.players.find((p) => [p.name, ...(p.names || [])].some((q) => nm(q) === nm(name)));
    const champ = (p) => { const c = liveChamp(p.champion); return { name: c ? c.name : p.champion, img: c ? champImg(c.id) : '' }; };
    const myTeam = g.me.team;
    const pl = (p) => ({ ...champ(p), level: p.level || 1, k: p.k || 0, d: p.d || 0, a: p.a || 0, cs: p.cs || 0, ward: p.ward || 0, isDead: p.isDead, respawn: Math.ceil(p.respawn || 0), isMe: p.isMe, pos: p.position,
      isOpp: !!(x.laneOpp && p === x.laneOpp.e), value: itemsValue(p.items || []), items: (p.items || []).filter((id) => itemObj(String(id))).map((id) => ({ img: itemImg(id), name: itemObj(String(id)).name })) });
    const team = (side) => { const ps = g.players.filter((p) => (side ? p.team === myTeam : p.team !== myTeam)); return { kills: ps.reduce((a, p) => a + (p.k || 0), 0), value: ps.reduce((a, p) => a + itemsValue(p.items || []), 0), players: ps.map(pl) }; };
    const ally = team(true), enemy = team(false);
    // grafiek: elke 30 seconden je CS en het verschil in itemwaarde tussen de teams
    if (lsHist.length && g.time < lsHist[lsHist.length - 1].t - 5) lsHist = [];
    if (!lsHist.length || g.time - lsHist[lsHist.length - 1].t >= 30) lsHist.push({ t: g.time, cs: g.me.cs, diff: ally.value - enemy.value, opp: x.laneOpp ? x.laneOpp.e.cs || 0 : null });
    // gebeurtenissen en objectives
    const feed = [], obj = { dragon: 300, baron: 1200, dragons: { ally: [], enemy: [] }, barons: { ally: 0, enemy: 0 }, towers: { ally: 0, enemy: 0 } };
    for (const e of g.events) {
      const k = byName(e.killer), side = k ? (k.team === myTeam ? 'ally' : 'enemy') : '';
      if (e.n === 'ChampionKill') {
        const v = byName(e.victim);
        const meK = k && k.isMe, meV = v && v.isMe, meA = (e.assisters || []).some((a) => { const p = byName(a); return p && p.isMe; });
        feed.push({ t: e.t, kind: meV ? 'death' : meK || meA ? 'mine' : side, text: `${k ? champ(k).name : 'Toren/minions'} → ${v ? champ(v).name : e.victim}`, a: k ? champ(k).img : '', b: v ? champ(v).img : '' });
      } else if (e.n === 'DragonKill') {
        const kind = DRAGONS[e.dragon] || e.dragon || 'draak';
        if (side) obj.dragons[side].push(kind);
        obj.dragon = e.t + 300;
        feed.push({ t: e.t, kind: side, text: `${side === 'ally' ? 'Jouw team' : 'Tegenstanders'}: ${kind} drake${e.stolen ? ' (gestolen!)' : ''}`, icon: '🐉' });
      } else if (e.n === 'BaronKill') {
        if (side) obj.barons[side]++;
        obj.baron = e.t + 360;
        feed.push({ t: e.t, kind: side, text: `${side === 'ally' ? 'Jouw team' : 'Tegenstanders'}: Baron Nashor${e.stolen ? ' (gestolen!)' : ''}`, icon: '👑' });
      } else if (e.n === 'TurretKilled' || e.n === 'InhibKilled') {
        if (side && e.n === 'TurretKilled') obj.towers[side]++;
        feed.push({ t: e.t, kind: side, text: `${side === 'ally' ? 'Jouw team' : side ? 'Tegenstanders' : 'Minions'}: ${e.n === 'TurretKilled' ? 'toren' : 'inhibitor'} gesloopt`, icon: '🏰' });
      } else if (e.n === 'HeraldKill' || e.n === 'HordeKill') {
        feed.push({ t: e.t, kind: side, text: `${side === 'ally' ? 'Jouw team' : 'Tegenstanders'}: ${e.n === 'HeraldKill' ? 'Rift Herald' : 'Voidgrub'}`, icon: '🪲' });
      } else if (e.n === 'Ace') feed.push({ t: e.t, kind: side, text: 'Ace! Een heel team ligt dood', icon: '💀' });
      else if (e.n === 'FirstBlood') feed.push({ t: e.t, kind: side, text: 'First blood', icon: '🩸' });
    }
    // je gemiddelde op deze champion (uit je opgeslagen games)
    let avg = null;
    if (x.mine) { const list = statMatches.filter((m) => String(m.champId) === x.mine.key); if (list.length) { const s = summ(list); avg = { n: s.n, wr: (100 * s.w) / s.n, csm: s.csm, kda: s.kda, kpa: s.kpa }; } }
    const mins = Math.max(g.time / 60, 0.5);
    lsIdleSent = false;
    api.liveScreen({
      inGame: true, clock: fmtT(g.time), time: g.time, gold: g.gold, rate: Math.round((x.rate || 0) * 60), level: g.level,
      me: { ...pl(g.me), csm: g.me.cs / mins, kp: ally.kills ? (g.me.k + g.me.a) / ally.kills : null, kda: (g.me.k + g.me.a) / Math.max(1, g.me.d) },
      opp: x.laneOpp ? pl(x.laneOpp.e) : null, avg,
      preset: x.preset ? x.preset.name : '', next: x.next, queue: x.queue, done: x.done, alert: x.alert, spikes: x.spikes, tips: (x.tips || []).map((t) => t.why),
      ally, enemy, hist: lsHist, feed: feed.slice(-12).reverse(), obj,
    });
  }
  function sendLiveIdle() {
    if (!D) return;
    lsIdleSent = true;
    const recent = statMatches.slice(0, 12).map((m) => {
      const c = D && D.champions.find((x) => x.key === String(m.champId)), o = m.opp && D && D.champions.find((x) => x.key === String(m.opp));
      return { win: m.win, name: c ? c.name : m.champName, img: c ? champImg(c.id) : '', opp: o ? o.name : '', oppImg: o ? champImg(o.id) : '', k: m.k, d: m.d, a: m.a,
        csm: m.v >= 2 ? m.cs / durMin(m) : null, ts: m.ts, min: Math.round(durMin(m)), items: (m.items || []).filter((id) => itemObj(String(id))).map((id) => itemImg(id)) };
    });
    const day = new Date(); day.setHours(0, 0, 0, 0);
    const today = statMatches.filter((m) => m.ts >= day.getTime());
    const l20 = statMatches.slice(0, 20);
    let streak = 0; for (const m of statMatches) { if (m.win === statMatches[0].win) streak++; else break; }
    const s20 = l20.length ? summ(l20) : null;
    api.liveScreen({ inGame: false, recent, today: { w: today.filter((m) => m.win).length, n: today.length }, l20: s20 && { w: s20.w, n: s20.n, kda: s20.kda, csm: s20.csm }, streak: statMatches.length ? { n: streak, win: statMatches[0].win } : null });
  }

  // ---------- opties ----------
  function renderOpts() {
    const spOpts = (sel) => (D.spells || []).map((s) => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
    $('#roleSpells').innerHTML = ['Top', 'Jungle', 'Mid', 'ADC', 'Support'].map((r) => {
      const v = settings.roleSpells[r] || [4, 14];
      return `<div class="rsrow"><span>${r}</span><select data-rs="${r}" data-slot="0">${spOpts(v[0])}</select><select data-rs="${r}" data-slot="1">${spOpts(v[1])}</select></div>`;
    }).join('');
    $('#accept').checked = settings.autoAccept !== false;
    $('#spellsAuto').checked = settings.spellsAuto !== false;
    $('#autoStats').checked = settings.autoStats !== false;
    $('#cleanSets').checked = settings.cleanSets === true;
    $('#riotKey').value = settings.riotKey || '';
    $('#riotId').value = settings.riotId || '';
    $('#region').value = settings.region || '';
    $('#closeToTray').checked = settings.closeToTray !== false;
    api.appInfo().then((i) => {
      $('#autostart').checked = i.autostart;
      $('#autostart').disabled = !i.packaged; // alleen in de geïnstalleerde versie
      $('#autostart').parentElement.title = i.packaged ? '' : 'Werkt alleen in de geïnstalleerde versie';
      $('#aboutVer').textContent = `Versie ${i.version}.`;
      $('#dataDir').textContent = i.dataDir;
    });
  }

  // ---------- eerste keer starten: uitleg en eigen gegevens invullen (ook voor vrienden met een eigen account) ----------
  async function showWizard() {
    const info = await api.appInfo();
    const dflt = await api.defaultPresets();
    const dp = dflt.ok ? dflt.bundle.presets.filter(validPreset) : [];
    const dnames = [...new Set(dp.map((p) => p.champion))].sort();
    const box = $('#picker');
    box.classList.remove('hidden');
    box.innerHTML = `<div class="modal" style="height:auto;max-width:560px;gap:12px">
      <strong style="color:var(--gold);font-size:18px">Welkom bij Fazant Champions</strong>
      <div>Beheer je runes, items en summoner spells per champion en matchup, en laad ze automatisch in champ select. Open de League-client en de app herkent je automatisch.</div>
      <div class="card" style="margin:0">
        <h2>Statistieken (optioneel)</h2>
        <div class="hint" style="margin:0 0 8px"><b>Je hoeft hier niets in te vullen.</b> Je naam en regio haalt de app zelf uit de League-client zodra die open staat. De app bewaart je games uit de client (de laatste ±20 en elke nieuwe), zonder sleutel. Een Riot API-sleutel geeft extra: tot 100 games, tegenstanders en kill participation.</div>
        <label>Riot API-sleutel (optioneel)<input id="wizKey" type="password" placeholder="RGAPI-…" autocomplete="off" value="${esc(settings.riotKey || '')}"></label>
        <button class="btn" data-act="riotsite" style="margin-top:8px">Sleutel aanmaken op developer.riotgames.com</button>
        <div class="hint">Elke speler maakt zijn eigen gratis sleutel (Riot-account, inloggen, “Regenerate API Key”). Hij verloopt na 24 uur; plak dan een nieuwe in bij Opties.</div></div>
      ${dp.length ? `<label class="chk" style="align-items:flex-start"><input type="checkbox" id="wizDefaults" checked style="margin-top:3px"><span><b>Standaardpresets laden</b> (${dp.length} presets voor ${esc(dnames.join(', '))}). Handig om meteen te beginnen; je kunt ze daarna aanpassen of verwijderen.</span></label>` : ''}
      <div class="hint"><b>Presets van een andere pc of vriend?</b> Importeer ze na het afronden via ⚙ Opties → Presets importeren.</div>
      <label class="chk"><input type="checkbox" id="wizAccept" checked> Match automatisch accepteren</label>
      <label class="chk"><input type="checkbox" id="wizAuto" ${info.autostart ? 'checked' : ''} ${info.packaged ? '' : 'disabled'}> Starten met Windows (op de achtergrond)</label>
      <div class="hint">Alle gegevens (presets, instellingen, sleutel) blijven op deze pc. Fazant Champions isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.</div>
      <div class="row" style="justify-content:flex-end"><button class="btn" data-act="wizskip">Later invullen</button><button class="btn gold" data-act="wizdone">Klaar</button></div></div>`;
  }

  // ---------- statistieken (Riot API, jouw eigen games) ----------
  let statsOpen = false, statsMsg = '', statsBusy = false, statsData = null;
  let statsTab = 'overview', statsDetail = '';
  let reports = [], reportSel = '';
  let statsFilter = { queue: 'all', role: 'all', champ: 'all', period: 'all', min: '1' };
  const QUEUE_GROUPS = { ranked: [420, 440], normal: [400, 430, 490], swift: [480] };
  const QUEUE_LABEL = { all: 'Alle wachtrijen', ranked: 'Ranked', normal: 'Normal', swift: 'Swiftplay' };
  const ROLE_LABEL = { TOP: 'Top', JUNGLE: 'Jungle', MIDDLE: 'Mid', BOTTOM: 'ADC', UTILITY: 'Support' };
  const STAT_TABS = [['overview', 'Overzicht'], ['trends', 'Trends'], ['games', 'Games'], ['champs', 'Champions'], ['matchups', 'Matchups'], ['items', 'Items & runes'], ['presets', 'Presets'], ['report', 'Rapport na de game']];
  let statsTrend = 'csm', gamesShown = 20;

  const pct = (w, n) => (n ? Math.round((100 * w) / n) : 0);
  const wrCls = (w, n) => (n < 5 ? '' : w / n >= 0.55 ? 'wr-good' : w / n < 0.45 ? 'wr-bad' : '');
  const f1 = (x) => (x == null ? '–' : x.toFixed(1));
  const durMin = (m) => (m.dur > 20000 ? m.dur / 1000 : m.dur) / 60;
  const runeName = (id) => { for (const s of D.runes) for (const sl of s.slots) for (const r of sl.runes) if (r.id === id) return r.name; return `Rune ${id}`; };
  const spellName = (id) => (D.spells || []).find((s) => s.id === id)?.name || `Spell ${id}`;

  // Samenvatting van een lijst games. Velden uit nieuwere games (v >= 2) tellen alleen mee waar ze bestaan.
  function summ(list) {
    const s = { n: list.length, w: 0, k: 0, d: 0, a: 0, cs: 0, mins: 0, kp: 0, kpN: 0, dur: 0, dmg: 0, vis: 0, gold: 0, solo: 0, soloN: 0, cs10: 0, cs10N: 0 };
    for (const m of list) {
      s.w += m.win ? 1 : 0; s.k += m.k; s.d += m.d; s.a += m.a; s.dur += durMin(m);
      if (m.v >= 2) { s.cs += m.cs; s.mins += durMin(m); s.dmg += m.dmg; s.vis += m.vision; s.gold += m.gold || 0; if (m.kp != null) { s.kp += m.kp; s.kpN++; } }
      if (m.v >= 2 && m.src !== 'client') { s.solo += m.soloKills || 0; s.soloN++; if (m.cs10) { s.cs10 += m.cs10; s.cs10N++; } }
    }
    s.gpm = s.mins ? s.gold / s.mins : null;
    s.soloPg = s.soloN ? s.solo / s.soloN : null;
    s.cs10a = s.cs10N ? s.cs10 / s.cs10N : null;
    s.kda = (s.k + s.a) / Math.max(s.d, 1);
    s.csm = s.mins ? s.cs / s.mins : null;
    s.kpa = s.kpN ? (100 * s.kp) / s.kpN : null;
    s.dpm = s.mins ? s.dmg / s.mins : null;
    s.vpm = s.mins ? s.vis / s.mins : null;
    s.avgDur = s.n ? s.dur / s.n : 0;
    return s;
  }
  function group(list, keyFn) {
    const m = new Map();
    for (const x of list) { const k = keyFn(x); if (k == null || k === '') continue; if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
    return [...m.entries()].map(([k, l]) => ({ ...summ(l), k, list: l })); // k = de groepssleutel (summ heeft zelf ook een "k" voor kills)
  }
  const tbl = (heads, rows) => (rows.length
    ? `<table class="t"><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`
    : '<div class="hint">Nog geen gegevens.</div>');
  const wrCell = (g) => `<span class="${wrCls(g.w, g.n)}">${pct(g.w, g.n)}%</span>`;

  // koppel elke game aan de laatst toegepaste preset voor die champion kort voor de start
  function presetOf(m) {
    let best = null;
    for (const l of applylog) {
      if (l.champKey !== String(m.champId)) continue;
      if (l.ts <= m.ts + 180000 && m.ts - l.ts <= 45 * 60000 && (!best || l.ts > best.ts)) best = l;
    }
    return best ? best.name : null;
  }

  function itemGroups(ms) {
    const map = new Map();
    for (const m of ms) for (const id of new Set(m.items || [])) {
      const it = itemObj(id);
      if (!it || it.total < 1000) continue; // alleen echte items, geen wards en onderdelen
      if (!map.has(String(id))) map.set(String(id), []);
      map.get(String(id)).push(m);
    }
    return [...map.entries()].map(([k, l]) => ({ ...summ(l), k, list: l }));
  }

  function insights(ms) {
    const out = [];
    const all = summ(ms);
    if (all.n < 5) return ['Er zijn minimaal 5 games nodig voor inzichten. Haal er meer op met “Vernieuwen via Riot”.'];
    let streak = 0; const kind = ms[0].win;
    for (const m of ms) { if (m.win === kind) streak++; else break; }
    out.push(`Huidige reeks: <b>${streak}</b> ${kind ? 'gewonnen' : 'verloren'}.`);
    const W = ms.filter((m) => m.win), L = ms.filter((m) => !m.win);
    if (W.length >= 3 && L.length >= 3) {
      const sw = summ(W), sl = summ(L);
      out.push(`In gewonnen games ga je gemiddeld <b>${f1(sw.d / sw.n)}</b>× dood, in verloren games <b>${f1(sl.d / sl.n)}</b>×.`);
      out.push(`Gewonnen games duren gemiddeld <b>${Math.round(sw.avgDur)}</b> min, verloren games <b>${Math.round(sl.avgDur)}</b> min.`);
      if (sw.csm && sl.csm) out.push(`CS per minuut: <b>${f1(sw.csm)}</b> in wins tegen <b>${f1(sl.csm)}</b> in losses.`);
    }
    const mu = group(ms.filter((m) => m.opp), (m) => `${nameOf(String(m.champId))} vs ${nameOf(String(m.opp))}`).filter((g) => g.n >= 3);
    if (mu.length) {
      const by = [...mu].sort((a, b) => a.w / a.n - b.w / b.n);
      const worst = by[0], best = by[by.length - 1];
      if (worst.w / worst.n < 0.5) out.push(`Moeilijkste matchup: <b>${esc(worst.k)}</b> (${pct(worst.w, worst.n)}% in ${worst.n} games). Een preset en notitie hiervoor kan helpen.`);
      if (best.w / best.n > 0.5) out.push(`Beste matchup: <b>${esc(best.k)}</b> (${pct(best.w, best.n)}% in ${best.n} games).`);
    }
    const ig = itemGroups(ms).filter((g) => g.n >= 5);
    if (ig.length) {
      const by = [...ig].sort((a, b) => b.w / b.n - a.w / a.n);
      const top = by[0], low = by[by.length - 1];
      if (top.w / top.n > all.w / all.n + 0.05) out.push(`Games waarin je <b>${esc(itemObj(top.k).name)}</b> afmaakt, win je vaker (${pct(top.w, top.n)}% in ${top.n} games). Let op: dat kan ook komen doordat je al aan het winnen bent.`);
      if (low.w / low.n < all.w / all.n - 0.05) out.push(`Met <b>${esc(itemObj(low.k).name)}</b> win je minder vaak (${pct(low.w, low.n)}% in ${low.n} games).`);
    }
    const withP = ms.filter((m) => presetOf(m)), without = ms.filter((m) => !presetOf(m));
    if (withP.length >= 5 && without.length >= 5) {
      const a = summ(withP), b = summ(without);
      out.push(`Met een door de app toegepaste preset win je <b>${pct(a.w, a.n)}%</b> (${a.n} games), zonder <b>${pct(b.w, b.n)}%</b> (${b.n} games).`);
    }
    return out;
  }

  function filteredMatches() {
    const f = statsFilter;
    let ms = Object.values((statsData && statsData.matches) || {}).filter((m) => m.role).sort((a, b) => b.ts - a.ts);
    if (f.queue !== 'all') ms = ms.filter((m) => QUEUE_GROUPS[f.queue].includes(m.queue));
    if (f.role !== 'all') ms = ms.filter((m) => m.role === f.role);
    if (f.champ !== 'all') ms = ms.filter((m) => String(m.champId) === f.champ);
    if (f.period !== 'all') { const t = Date.now() - Number(f.period) * 864e5; ms = ms.filter((m) => m.ts >= t); }
    return ms;
  }

  const tile = (label, value, sub) => `<div class="tile"><div class="tv">${value}</div><div class="tl">${label}</div>${sub ? `<div class="ts">${sub}</div>` : ''}</div>`;

  // ---------- kleine grafiek-bouwstenen (SVG, zonder bibliotheek) ----------
  const champIcon = (key, cls = 'mini') => { const c = D.champions.find((x) => x.key === String(key)); return c ? `<img class="${cls}" src="${champImg(c.id)}" alt="" title="${esc(c.name)}">` : ''; };
  const wrBar = (w, n) => `<div class="wrbar" title="${pct(w, n)}%"><i class="${n < 3 ? '' : w / n >= 0.5 ? 'good' : 'bad'}" style="width:${pct(w, n)}%"></i></div>`;
  const ago = (ts) => { const m = Math.round((Date.now() - ts) / 60000); return m < 60 ? `${m} min geleden` : m < 1440 ? `${Math.round(m / 60)} uur geleden` : (Math.round(m / 1440) === 1 ? '1 dag geleden' : `${Math.round(m / 1440)} dagen geleden`); };
  function donut(w, n) {
    const p = n ? w / n : 0, r = 52, c = 2 * Math.PI * r;
    return `<svg class="donut" viewBox="0 0 130 130"><circle cx="65" cy="65" r="${r}" class="d-bg"/>
      <circle cx="65" cy="65" r="${r}" class="d-l" stroke-dasharray="${c}" stroke-dashoffset="0"/>
      <circle cx="65" cy="65" r="${r}" class="d-w" stroke-dasharray="${c * p} ${c}" transform="rotate(-90 65 65)"/>
      <text x="65" y="63" class="d-p">${Math.round(p * 100)}%</text><text x="65" y="83" class="d-s">${w}W ${n - w}L</text></svg>`;
  }
  // lijngrafiek: punten per game (groen = winst, rood = verlies), een lopend gemiddelde en je gemiddelde als stippellijn
  function lineChart(pts, { fmt = f1, win = 5, ref = null, refLabel = '', yMin = null, yMax = null, dots = true } = {}) {
    const vals = pts.map((p) => p.v).filter((v) => v != null && isFinite(v));
    if (vals.length < 2) return '<div class="hint">Te weinig games met deze gegevens.</div>';
    const W = 900, H = 210, L = 40, R = 10, T = 12, B = 22;
    let lo = yMin ?? Math.min(...vals), hi = yMax ?? Math.max(...vals);
    if (hi - lo < 1e-6) { hi += 1; lo -= 1; }
    const pad = (hi - lo) * 0.08; if (yMin == null) lo -= pad; if (yMax == null) hi += pad;
    const x = (i) => L + (pts.length === 1 ? 0 : (i * (W - L - R)) / (pts.length - 1));
    const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => { const v = lo + (hi - lo) * f; return `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="g"/><text x="${L - 6}" y="${y(v) + 4}" class="ax">${fmt(v)}</text>`; }).join('');
    const avg = []; for (let i = 0; i < pts.length; i++) { const s = pts.slice(Math.max(0, i - win + 1), i + 1).map((p) => p.v).filter((v) => v != null && isFinite(v)); avg.push(s.length ? s.reduce((a, b) => a + b, 0) / s.length : null); }
    const path = avg.map((v, i) => (v == null ? '' : `${x(i)},${y(v)}`)).filter(Boolean);
    const area = `M${L},${y(lo)} L${path.join(' L')} L${x(pts.length - 1)},${y(lo)} Z`;
    const mean = ref ?? vals.reduce((a, b) => a + b, 0) / vals.length;
    const dot = dots ? pts.map((p, i) => (p.v == null || !isFinite(p.v) ? '' : `<circle cx="${x(i)}" cy="${y(p.v)}" r="3.2" class="${p.win ? 'dw' : 'dl'}"><title>${esc(p.label || '')}: ${fmt(p.v)}</title></circle>`)).join('') : '';
    return `<svg class="lc" viewBox="0 0 ${W} ${H}">${grid}
      <path d="${area}" class="ar"/><polyline points="${path.join(' ')}" class="ln"/>
      <line x1="${L}" x2="${W - R}" y1="${y(mean)}" y2="${y(mean)}" class="mn"/><text x="${W - R}" y="${y(mean) - 5}" class="mnl">${refLabel || 'gemiddeld ' + fmt(mean)}</text>
      ${dot}<text x="${L}" y="${H - 5}" class="ax" text-anchor="start">ouder</text><text x="${W - R}" y="${H - 5}" class="ax" text-anchor="end">nieuwste</text></svg>`;
  }
  const hbars = (rows) => (rows.length ? `<div class="hbars">${rows.map((g) => `<div class="hb"><span class="hb-l">${g.label}</span>${wrBar(g.w, g.n)}<span class="hb-v ${wrCls(g.w, g.n)}">${pct(g.w, g.n)}%</span><span class="hb-n">${g.n} g</span></div>`).join('')}</div>` : '<div class="hint">Nog geen gegevens.</div>');

  const QUEUE_NAMES = { 420: 'Ranked Solo', 440: 'Ranked Flex', 400: 'Draft', 430: 'Blind', 490: 'Quickplay', 480: 'Swiftplay', 450: 'ARAM', 700: 'Clash' };
  const METRICS = {
    csm: ['CS per minuut', (m) => (m.v >= 2 ? m.cs / durMin(m) : null), f1],
    kda: ['KDA', (m) => (m.k + m.a) / Math.max(1, m.d), f1],
    deaths: ['Doodgegaan', (m) => m.d, (v) => v.toFixed(1)],
    dpm: ['Schade per minuut', (m) => (m.v >= 2 ? m.dmg / durMin(m) : null), (v) => String(Math.round(v))],
    gpm: ['Goud per minuut', (m) => (m.v >= 2 && m.gold ? m.gold / durMin(m) : null), (v) => String(Math.round(v))],
    vpm: ['Vision per minuut', (m) => (m.v >= 2 ? m.vision / durMin(m) : null), (v) => v.toFixed(2)],
    kp: ['Kill participation', (m) => (m.kp != null && m.src !== 'client' ? 100 * m.kp : null), (v) => Math.round(v) + '%'],
    cs10: ['CS op 10 min', (m) => (m.src !== 'client' && m.cs10 ? m.cs10 : null), (v) => String(Math.round(v))],
  };
  const gameLabel = (m) => `${nameOf(String(m.champId))} · ${m.k}/${m.d}/${m.a} · ${new Date(m.ts).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })}`;

  // één game als kaartje (Games-tab en overzicht)
  function gameRow(m) {
    const mins = durMin(m);
    const kda = (m.k + m.a) / Math.max(1, m.d);
    const items = (m.items || []).slice(0, 7).map((id) => `<img data-item="${id}" src="${itemImg(id)}" alt="">`).join('');
    return `<div class="gm ${m.win ? 'w' : 'l'}">
      <div class="gm-res"><b>${m.win ? 'Winst' : 'Verlies'}</b><span>${esc(QUEUE_NAMES[m.queue] || 'Queue ' + m.queue)}</span><span>${Math.round(mins)} min</span><span class="hint" style="margin:0">${ago(m.ts)}</span></div>
      <div class="gm-ch">${champIcon(m.champId, 'gm-ic')}<div><b>${esc(nameOf(String(m.champId)))}</b><span>${esc(ROLE_LABEL[m.role] || m.role)}</span></div></div>
      <div class="gm-kda"><b>${m.k} / <span class="wr-bad">${m.d}</span> / ${m.a}</b><span class="${kda >= 3 ? 'wr-good' : kda < 1.5 ? 'wr-bad' : ''}">${f1(kda)} KDA</span></div>
      <div class="gm-st"><span>${m.v >= 2 ? `${m.cs} CS (${f1(m.cs / mins)})` : '–'}</span><span>${m.v >= 2 && m.dmg ? Math.round(m.dmg / 1000) + 'k schade' : ''}</span><span>${m.kp != null && m.src !== 'client' ? Math.round(100 * m.kp) + '% KP' : ''}</span></div>
      <div class="gm-it">${items}</div>
      <div class="gm-vs">${m.opp ? `<span class="hint" style="margin:0">tegen</span>${champIcon(m.opp, 'gm-ic sm')}` : ''}</div></div>`;
  }

  function statsGames(ms) {
    const shown = ms.slice(0, gamesShown);
    return `<div class="card" style="margin:0"><h2>Je games (${ms.length})</h2>${shown.map(gameRow).join('') || '<div class="hint">Geen games.</div>'}
      ${ms.length > shown.length ? `<button class="btn" data-act="gamesmore" style="margin-top:8px">Meer tonen (${ms.length - shown.length} over)</button>` : ''}
      <div class="hint">Ga met je muis over een item voor uitleg.</div></div>`;
  }

  function statsOverview(ms) {
    const s = summ(ms);
    if (!s.n) return '<div class="card" style="margin:0"><h2>Overzicht</h2><div class="hint">Nog geen games. Klik op “Vernieuwen via Riot”, of speel een game terwijl de app open staat.</div></div>';
    const W = summ(ms.filter((m) => m.win)), Lo = summ(ms.filter((m) => !m.win));
    let streak = 0; for (const m of ms) { if (m.win === ms[0].win) streak++; else break; }
    const form = ms.slice(0, 20).reverse().map((m) => `<span class="fm ${m.win ? 'w' : 'l'}" title="${esc(gameLabel(m))}">${champIcon(m.champId, 'fm-ic')}</span>`).join('');
    const last10 = summ(ms.slice(0, 10));
    const vs = (a, b, fmt = f1) => (a == null || b == null || !W.n || !Lo.n ? '' : `winst ${fmt(a)} · verlies ${fmt(b)}`);
    const chron = [...ms].reverse();
    const roll = chron.map((m, i) => { const sl = chron.slice(Math.max(0, i - 9), i + 1); return { v: (100 * sl.filter((x) => x.win).length) / sl.length, win: m.win, label: gameLabel(m) }; });
    const top = group(ms, (m) => String(m.champId)).sort((a, b) => b.n - a.n || b.w / b.n - a.w / a.n).slice(0, 4);
    const roles = group(ms, (m) => m.role).sort((a, b) => b.n - a.n).map((g) => ({ ...g, label: esc(ROLE_LABEL[g.k] || g.k) }));
    const weeks = group(ms, (m) => { const d = new Date(m.ts); const mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7)); mon.setHours(0, 0, 0, 0); return mon.getTime(); })
      .sort((a, b) => a.k - b.k).slice(-8);
    const wk = weeks.map((g) => `<div class="wk"><div class="wkbar"><div class="wkfill ${g.w / g.n >= 0.5 ? 'good' : 'bad'}" style="height:${pct(g.w, g.n)}%"></div></div><div class="wkp">${pct(g.w, g.n)}%</div><div class="wkl">${new Date(g.k).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' })}<br>${g.n} g</div></div>`).join('');
    return `<div class="hero card" style="margin:0">
        ${donut(s.w, s.n)}
        <div class="hero-mid"><div class="hero-kda"><b>${f1(s.k / s.n)}</b> / <b class="wr-bad">${f1(s.d / s.n)}</b> / <b>${f1(s.a / s.n)}</b></div>
          <div class="hero-sub"><span class="${s.kda >= 3 ? 'wr-good' : ''}">${f1(s.kda)} KDA</span> · ${s.n} games · ${streak >= 2 ? `<b class="${ms[0].win ? 'wr-good' : 'wr-bad'}">${streak} ${ms[0].win ? 'gewonnen' : 'verloren'} op rij</b>` : 'geen reeks'} · laatste 10: <b class="${wrCls(last10.w, last10.n)}">${last10.w}W ${last10.n - last10.w}L</b></div>
          <div class="form">${form}</div></div>
        <div class="hero-top">${top.map((g) => `<div class="tc">${champIcon(g.k, 'tc-ic')}<div class="tc-b"><b>${esc(nameOf(g.k))}</b><span>${g.n} games · <span class="${wrCls(g.w, g.n)}">${pct(g.w, g.n)}%</span> · ${f1(g.kda)} KDA</span>${wrBar(g.w, g.n)}</div></div>`).join('')}</div></div>
      <div class="tiles">
        ${tile('CS / min', f1(s.csm), vs(W.csm, Lo.csm))}${tile('CS op 10 min', s.cs10a == null ? '–' : Math.round(s.cs10a), 'doel: 70+')}
        ${tile('Kill participation', s.kpa == null ? '–' : Math.round(s.kpa) + '%', vs(W.kpa, Lo.kpa, (v) => Math.round(v) + '%'))}
        ${tile('Schade / min', s.dpm == null ? '–' : Math.round(s.dpm), vs(W.dpm, Lo.dpm, (v) => String(Math.round(v))))}
        ${tile('Goud / min', s.gpm == null ? '–' : Math.round(s.gpm), vs(W.gpm, Lo.gpm, (v) => String(Math.round(v))))}
        ${tile('Doodgegaan', f1(s.d / s.n), vs(W.d / Math.max(W.n, 1), Lo.d / Math.max(Lo.n, 1)))}
        ${tile('Vision / min', s.vpm == null ? '–' : s.vpm.toFixed(2))}${tile('Solo kills', s.soloPg == null ? '–' : f1(s.soloPg), 'per game')}
        ${tile('Gem. duur', Math.round(s.avgDur) + ' min', vs(W.avgDur, Lo.avgDur, (v) => Math.round(v) + 'm'))}</div>
      <div class="card" style="margin:0"><h2>Je vorm: winrate over de laatste 10 games, game voor game</h2>
        ${lineChart(roll, { fmt: (v) => Math.round(v) + '%', win: 1, ref: 50, refLabel: '50%', yMin: 0, yMax: 100 })}</div>
      <div class="cols2"><div class="card" style="margin:0"><h2>Winrate per rol</h2>${hbars(roles)}</div>
        <div class="card" style="margin:0"><h2>Winrate per week</h2><div class="wks">${wk || '<span class="hint">Nog geen gegevens.</span>'}</div></div></div>
      <div class="card" style="margin:0"><h2>Laatste games</h2>${ms.slice(0, 5).map(gameRow).join('')}<button class="btn" data-act="statstab" data-t="games" style="margin-top:8px">Alle games bekijken</button></div>
      <div class="card" style="margin:0"><h2>Inzichten</h2><ul class="insights">${insights(ms).map((t) => `<li>${t}</li>`).join('')}</ul>
        <div class="hint">Eenvoudige tellingen uit jouw eigen games. Kleine aantallen zeggen weinig; let op het aantal games dat erbij staat.</div></div>`;
  }

  function statsTrends(ms) {
    const chron = [...ms].reverse();
    const [label, fn, fmt] = METRICS[statsTrend] || METRICS.csm;
    const pts = chron.map((m) => ({ v: fn(m), win: m.win, label: gameLabel(m) }));
    const valid = pts.filter((p) => p.v != null && isFinite(p.v));
    const half = Math.floor(valid.length / 2);
    const avgOf = (a) => (a.length ? a.reduce((x, p) => x + p.v, 0) / a.length : null);
    const old = avgOf(valid.slice(0, half)), recent = avgOf(valid.slice(half));
    const better = statsTrend === 'deaths' ? recent < old : recent > old;
    const trendTxt = old == null || recent == null || half < 3 ? '' : `Eerste helft van deze games: <b>${fmt(old)}</b> · tweede helft: <b class="${better ? 'wr-good' : 'wr-bad'}">${fmt(recent)}</b> ${better ? '▲ je wordt beter' : '▼ iets minder dan eerst'}`;
    const winV = avgOf(valid.filter((p) => p.win)), lossV = avgOf(valid.filter((p) => !p.win));
    const days = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
    const byDay = [1, 2, 3, 4, 5, 6, 0].map((d) => ({ ...summ(ms.filter((m) => new Date(m.ts).getDay() === d)), label: days[d] })).filter((g) => g.n);
    const slots = [['Ochtend (6–12)', 6, 12], ['Middag (12–18)', 12, 18], ['Avond (18–24)', 18, 24], ['Nacht (0–6)', 0, 6]];
    const byHour = slots.map(([l, a, b]) => ({ ...summ(ms.filter((m) => { const h = new Date(m.ts).getHours(); return h >= a && h < b; })), label: l })).filter((g) => g.n);
    // sessies: games die binnen 1 uur na elkaar beginnen; hoeveelste game van de avond
    const nth = new Map(); let prev = null, idx = 0;
    for (const m of chron) { idx = prev && m.ts - (prev.ts + durMin(prev) * 60000) < 3600000 ? idx + 1 : 1; nth.set(m, idx); prev = m; }
    const bySess = [['1e game', 1, 1], ['2e game', 2, 2], ['3e game', 3, 3], ['4e of later', 4, 99]].map(([l, a, b]) => ({ ...summ(ms.filter((m) => nth.get(m) >= a && nth.get(m) <= b)), label: l })).filter((g) => g.n);
    return `<div class="card" style="margin:0"><div class="row" style="align-items:center;gap:8px;flex-wrap:wrap"><h2 style="margin:0">Trend: ${esc(label)}</h2>
        <div class="chips">${Object.entries(METRICS).map(([k, [l]]) => `<button class="chip ${statsTrend === k ? 'on' : ''}" data-act="statstrend" data-k="${k}">${esc(l)}</button>`).join('')}</div></div>
        ${lineChart(pts, { fmt })}
        <div class="lc-legend"><span><i class="lg-w"></i> winst</span><span><i class="lg-l"></i> verlies</span><span><i class="lg-ln"></i> gemiddelde van 5 games</span><span><i class="lg-mn"></i> je gemiddelde</span></div>
        <div class="hint">${trendTxt}${winV != null && lossV != null ? `${trendTxt ? '<br>' : ''}In gewonnen games gemiddeld <b>${fmt(winV)}</b>, in verloren games <b>${fmt(lossV)}</b>.` : ''}</div></div>
      <div class="cols3"><div class="card" style="margin:0"><h2>Per dag van de week</h2>${hbars(byDay)}</div>
        <div class="card" style="margin:0"><h2>Per tijd van de dag</h2>${hbars(byHour)}</div>
        <div class="card" style="margin:0"><h2>Hoeveelste game achter elkaar</h2>${hbars(bySess)}<div class="hint">Win je minder na een paar games op rij? Dan is het tijd voor een pauze.</div></div></div>`;
  }

  function champTiles(d) {
    const s = summ(d);
    const pts = [...d].reverse().map((m) => ({ v: METRICS.csm[1](m), win: m.win, label: gameLabel(m) }));
    return `<div class="tiles six">${tile('Games', s.n)}${tile('Winrate', `<span class="${wrCls(s.w, s.n)}">${pct(s.w, s.n)}%</span>`, `${s.w}W ${s.n - s.w}L`)}
      ${tile('KDA', f1(s.kda), `${f1(s.k / s.n)} / ${f1(s.d / s.n)} / ${f1(s.a / s.n)}`)}${tile('CS / min', f1(s.csm))}
      ${tile('Schade / min', s.dpm == null ? '–' : Math.round(s.dpm))}${tile('Kill participation', s.kpa == null ? '–' : Math.round(s.kpa) + '%')}</div>
      ${d.length >= 4 ? '<div style="margin-top:10px"><div class="tl">CS per minuut per game</div>' + lineChart(pts, { fmt: f1 }) + '</div>' : ''}`;
  }
  function statsChamps(ms) {
    const rows = group(ms, (m) => String(m.champId)).sort((a, b) => b.n - a.n);
    let html = `<div class="card" style="margin:0"><h2>Per champion</h2>${tbl(['Champion', 'Games', 'Winrate', 'KDA', 'CS/min', 'KP', 'Schade/min'],
      rows.map((g) => [`${champIcon(g.k)} <a class="lnk" data-act="statchamp" data-id="${g.k}">${esc(nameOf(g.k))}</a>`, g.n, wrCell(g) + wrBar(g.w, g.n), f1(g.kda), f1(g.csm), g.kpa == null ? '–' : Math.round(g.kpa) + '%', g.dpm == null ? '–' : Math.round(g.dpm)]))}
      <div class="hint">Klik op een champion voor details.</div></div>`;
    const d = statsDetail && ms.filter((m) => String(m.champId) === statsDetail);
    if (d && d.length) {
      const roles = group(d, (m) => ROLE_LABEL[m.role] || m.role).sort((a, b) => b.n - a.n);
      const keys = group(d, (m) => { const id = (m.perks && m.perks.selected && m.perks.selected[0]) || m.keystone; return id ? runeName(id) : ''; }).sort((a, b) => b.n - a.n);
      const sp = group(d, (m) => (m.spells && m.spells[0] ? [...m.spells].sort((x, y) => x - y).map(spellName).join(' + ') : '')).sort((a, b) => b.n - a.n);
      const mu = group(d.filter((m) => m.opp), (m) => String(m.opp)).sort((a, b) => b.n - a.n).slice(0, 12);
      html += `<div class="card" style="margin:0"><h2 class="cd-h">${champIcon(statsDetail, 'tc-ic')} ${esc(nameOf(statsDetail))} in detail</h2>${champTiles(d)}<div class="cols2" style="margin-top:12px">
        <div>${tbl(['Rol', 'Games', 'Winrate'], roles.map((g) => [esc(g.k), g.n, wrCell(g)]))}
          <div style="height:10px"></div>${tbl(['Keystone', 'Games', 'Winrate'], keys.map((g) => [esc(g.k), g.n, wrCell(g)]))}
          <div style="height:10px"></div>${tbl(['Summoner spells', 'Games', 'Winrate'], sp.map((g) => [esc(g.k), g.n, wrCell(g)]))}</div>
        <div>${tbl(['Tegen', 'Games', 'Winrate', 'KDA'], mu.map((g) => [champIcon(g.k) + ' ' + esc(nameOf(g.k)), g.n, wrCell(g) + wrBar(g.w, g.n), f1(g.kda)]))}</div></div></div>`;
    }
    return html;
  }

  function statsMatchups(ms) {
    const min = Number(statsFilter.min) || 1;
    const rows = group(ms.filter((m) => m.opp), (m) => `${m.champId}|${m.opp}`).filter((g) => g.n >= min).sort((a, b) => b.n - a.n || a.w / a.n - b.w / b.n);
    return `<div class="card" style="margin:0"><div class="row" style="align-items:center"><h2 style="margin:0">Matchups</h2>
      <label style="flex-direction:row;align-items:center;gap:6px">Minimaal <select data-sf="min">${['1', '2', '3', '5'].map((v) => `<option value="${v}" ${statsFilter.min === v ? 'selected' : ''}>${v}</option>`).join('')}</select> games</label></div>
      ${tbl(['Matchup', 'Games', 'Winrate', 'KDA', 'CS/min', 'Preset'], rows.map((g) => {
        const [c, o] = g.k.split('|');
        const has = presets.some((p) => p.championKey === c && p.vsKey === o);
        const bad = g.n >= 3 && g.w / g.n < 0.5 && !has;
        return [`${champIcon(c)} ${esc(nameOf(c))} <span class="hint" style="margin:0">vs</span> ${champIcon(o)} ${esc(nameOf(o))}`, g.n, wrCell(g) + wrBar(g.w, g.n), f1(g.kda), f1(g.csm), has ? '✓' : bad ? '<span class="warn">geen preset</span>' : '–'];
      }))}
      <div class="hint">“geen preset” staat bij matchups die je onder de 50% speelt (vanaf 3 games) en waarvoor je nog geen eigen preset hebt.<br>
      Matchups komen uit je Riot API-sleutel, of uit games die je speelt terwijl de app open staat (dan ziet de app je lane-tegenstander tijdens de game). Games alleen uit de client hebben geen tegenstander.</div></div>`;
  }

  function statsItems(ms) {
    const all = summ(ms);
    const ig = itemGroups(ms).filter((g) => g.n >= 2).sort((a, b) => b.n - a.n).slice(0, 15);
    const keys = group(ms, (m) => { const id = (m.perks && m.perks.selected && m.perks.selected[0]) || m.keystone; return id ? runeName(id) : ''; }).sort((a, b) => b.n - a.n).slice(0, 10);
    const sp = group(ms, (m) => (m.spells && m.spells[0] ? [...m.spells].sort((x, y) => x - y).map(spellName).join(' + ') : '')).sort((a, b) => b.n - a.n).slice(0, 8);
    const diff = (g) => { const d = Math.round(100 * (g.w / g.n - all.w / Math.max(all.n, 1))); return `<span class="${d > 0 ? 'wr-good' : d < 0 ? 'wr-bad' : ''}">${d > 0 ? '+' : ''}${d}</span>`; };
    return `<div class="cols2"><div class="card" style="margin:0"><h2>Items aan het einde van de game</h2>${tbl(['Item', 'Games', 'Winrate', 'Verschil'],
        ig.map((g) => [`<img class="mini" data-item="${g.k}" src="${itemImg(g.k)}" alt=""> ${esc(itemObj(g.k).name)}`, g.n, wrCell(g) + wrBar(g.w, g.n), diff(g)]))}
        <div class="hint">“Verschil” is in procentpunten ten opzichte van je gemiddelde winrate. Het eindinventaris zegt niet in welke volgorde je kocht, en wie wint, bouwt ook meer items af.</div></div>
      <div><div class="card" style="margin:0 0 14px"><h2>Keystones</h2>${tbl(['Keystone', 'Games', 'Winrate'], keys.map((g) => [esc(g.k), g.n, wrCell(g)]))}</div>
        <div class="card" style="margin:0"><h2>Summoner spells</h2>${tbl(['Spells', 'Games', 'Winrate'], sp.map((g) => [esc(g.k), g.n, wrCell(g)]))}</div></div></div>`;
  }

  function statsPresets(ms) {
    const tagged = ms.map((m) => ({ ...m, preset: presetOf(m) }));
    const rows = group(tagged.filter((m) => m.preset), (m) => m.preset).sort((a, b) => b.n - a.n).slice(0, 25);
    const withP = summ(tagged.filter((m) => m.preset)), without = summ(tagged.filter((m) => !m.preset));
    return `<div class="card" style="margin:0"><h2>Met of zonder preset van de app</h2>${tbl(['', 'Games', 'Winrate', 'KDA'], [
        ['Preset toegepast door de app', withP.n, wrCell(withP), f1(withP.kda)], ['Geen preset toegepast', without.n, wrCell(without), f1(without.kda)]])}</div>
      <div class="card" style="margin:0"><h2>Per preset</h2>${tbl(['Preset', 'Games', 'Winrate', 'KDA', 'CS/min'], rows.map((g) => [esc(g.k), g.n, wrCell(g), f1(g.kda), f1(g.csm)]))}
        <div class="hint">Een game telt voor een preset als de app die tot 45 minuten voor de start heeft toegepast. Games van vóór je de app gebruikte hebben dus geen preset.</div></div>`;
  }

  // ---------- rapport na de game ----------
  function reportResult(r) {
    if (r.result) return r.result === 'Win' ? true : r.result === 'Lose' ? false : null;
    const m = Object.values((statsData && statsData.matches) || {}).find((x) => Math.abs(x.ts - r.ts) < 5 * 60000 && liveChamp(r.champ) && String(x.champId) === liveChamp(r.champ).key);
    return m ? !!m.win : null;
  }
  function reportTips(r) {
    const good = [], work = [];
    const mins = r.last.t / 60;
    const csm = r.last.cs / mins;
    const cs10 = r.cs[10];
    if (cs10 != null) {
      if (cs10 >= 70) good.push(`Sterke farm: <b>${cs10}</b> CS op 10 minuten.`);
      else work.push(`Je had <b>${cs10}</b> CS op 10 minuten. Een goed doel is 70 of meer (bijna elke minion). Elke 15 gemiste minions is ongeveer een Long Sword aan goud.`);
    }
    const richTot = r.rich.reduce((a, x) => a + x.dur, 0);
    if (richTot >= 90) work.push(`Je liep in totaal <b>${fmtT(richTot)}</b> rond met ${RICH_GOLD}+ goud op zak. Dat goud doet pas iets als je het uitgeeft: ga terug zodra de overlay “Genoeg goud” laat zien.`);
    else if (r.lastT > 900) good.push('Je gaf je goud netjes op tijd uit.');
    const early = r.deaths.filter((d) => d.t < 600).length;
    if (early >= 2) work.push(`Je ging <b>${early}×</b> dood vóór 10 minuten. Elke dood kost je goud, XP en tijd in lane; speel safer tot je eerste kernitem klaar is.`);
    else if (r.lastT >= 600 && early === 0 && r.deaths.length >= r.last.d) good.push('Geen enkele keer dood in de eerste 10 minuten.');
    const core = (r.order || []).map((id) => ({ id, it: itemObj(id) })).filter((x) => x.it && x.it.total >= 2200);
    const first = core.find((x) => x.id in r.done);
    if (first) {
      const t = r.done[first.id];
      if (t > 900) work.push(`Je eerste kernitem (${esc(first.it.name)}) was pas klaar op <b>${fmtT(t)}</b>. Met betere farm en op tijd teruggaan lukt dat vaak rond 10–12 minuten.`);
      else if (t <= 720) good.push(`${esc(first.it.name)} al klaar op <b>${fmtT(t)}</b>.`);
    } else if (core.length && r.lastT > 900) work.push(`Je hebt geen enkel kernitem uit je build afgemaakt (${esc(core[0].it.name)} stond als eerste).`);
    if (r.lvl6 != null && r.lvl6 > 600) work.push(`Je was pas op <b>${fmtT(r.lvl6)}</b> level 6. In een solo lane is ±7–8 minuten normaal; meer minions = meer XP.`);
    const behind = r.samples.filter((x) => x.opp && x.opp > x.lvl).length, ahead = r.samples.filter((x) => x.opp && x.opp < x.lvl).length;
    if (behind >= 4 && behind > ahead) work.push(`Je lag ${behind} minuten achter in level op je lane-tegenstander.`);
    else if (ahead >= 4 && ahead > behind) good.push(`Je lag ${ahead} minuten voor in level op je lane-tegenstander.`);
    if (csm >= 7) good.push(`${f1(csm)} CS per minuut over de hele game.`);
    return { good, work };
  }
  function statsReport() {
    if (!reports.length) return '<div class="card" style="margin:0"><h2>Rapport na de game</h2><div class="hint">Nog geen rapporten. Speel een game terwijl de app open staat; daarna verschijnt hier automatisch een rapport.</div></div>';
    const r = reports.find((x) => x.id === reportSel) || reports[0];
    const win = reportResult(r);
    const mins = r.last.t / 60;
    const tips = reportTips(r);
    const opts = reports.map((x) => { const w = reportResult(x); return `<option value="${x.id}" ${x.id === r.id ? 'selected' : ''}>${new Date(x.ts).toLocaleString('nl-NL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${esc(x.champ)}${x.preset ? ' · ' + esc(x.preset) : ''}${w === true ? ' · winst' : w === false ? ' · verlies' : ''}</option>`; }).join('');
    const planned = (r.order || []).filter((id, i, a) => a.indexOf(id) === i);
    const itemRow = (id, t, plannedItem) => { const it = itemObj(id); return `<div class="rp-item ${t == null ? 'miss' : ''}"><img data-item="${id}" src="${itemImg(id)}" alt=""><div><b>${esc(it ? it.name : id)}</b><span>${t == null ? 'niet afgemaakt' : 'klaar op ' + fmtT(t)}${plannedItem ? '' : ' · niet in je build'}</span></div></div>`; };
    const extra = Object.entries(r.done).filter(([id]) => !planned.includes(id) && itemObj(id) && itemObj(id).total >= 2000 && !itemObj(id).hasInto).sort((a, b) => a[1] - b[1]);
    return `<div class="card" style="margin:0"><div class="row" style="align-items:center;gap:10px"><h2 style="margin:0">Rapport na de game</h2><select id="reportSel">${opts}</select></div>
      <div class="hint" style="margin:6px 0 0">${esc(r.champ)}${r.preset ? ' met preset <b>' + esc(r.preset) + '</b>' : ' zonder preset'} · ${new Date(r.ts).toLocaleString('nl-NL')}</div></div>
      <div class="tiles">
        ${tile('Uitslag', win === true ? '<span class="wr-good">Winst</span>' : win === false ? '<span class="wr-bad">Verlies</span>' : '?', win == null ? 'nog niet bekend' : '')}
        ${tile('Duur', fmtT(r.last.t))}${tile('K / D / A', `${r.last.k}/${r.last.d}/${r.last.a}`, 'KDA ' + f1((r.last.k + r.last.a) / Math.max(1, r.last.d)))}
        ${tile('CS', r.last.cs, f1(r.last.cs / mins) + ' per minuut')}${tile('CS op 10 min', r.cs[10] ?? '–', 'doel: 70+')}
        ${tile('Level 6', r.lvl6 != null ? fmtT(r.lvl6) : '–')}${tile('Ward score', r.last.ward)}</div>
      <div class="cols2"><div class="card" style="margin:0"><h2>Wat ging goed</h2><ul class="insights">${tips.good.map((t) => `<li>${t}</li>`).join('') || '<li class="hint">Niets opvallends.</li>'}</ul></div>
        <div class="card" style="margin:0"><h2>Hier valt winst te halen</h2><ul class="insights">${tips.work.map((t) => `<li>${t}</li>`).join('') || '<li>Niets opvallends: goed gespeeld!</li>'}</ul></div></div>
      <div class="cols2"><div class="card" style="margin:0"><h2>Je build: wanneer was elk item klaar</h2>${planned.length ? planned.map((id) => itemRow(id, r.done[id] ?? null, true)).join('') : '<div class="hint">Geen preset gebruikt.</div>'}${extra.map(([id, t]) => itemRow(id, t, false)).join('')}</div>
        <div><div class="card" style="margin:0 0 14px"><h2>Goud laten liggen</h2>${r.rich.length ? r.rich.map((x) => `<div class="rp-line">Vanaf <b>${fmtT(x.t)}</b>: ${fmtT(x.dur)} rondgelopen met tot <b>${x.gold}</b> goud</div>`).join('') : '<div class="hint">Nooit lang met veel goud rondgelopen. Goed zo.</div>'}</div>
          <div class="card" style="margin:0"><h2>Doodgegaan</h2>${r.deaths.length ? r.deaths.map((d) => `<div class="rp-line"><b>${fmtT(d.t)}</b>${d.by ? ' door ' + esc(liveChamp(d.by)?.name || d.by) : ''}</div>`).join('') : r.last.d ? `<div class="hint">${r.last.d}× dood. De tijden zijn in dit oudere rapport niet bewaard.</div>` : '<div class="hint">Geen enkele keer dood!</div>'}</div></div></div>
      <div class="hint">Dit rapport is gemaakt uit wat de app tijdens de game zag (elke 2 seconden). Ga met je muis over een item voor uitleg.</div>`;
  }

  async function renderStats() {
    if (!statsOpen) return;
    if (!statsData) statsData = (await api.storeLoad('stats')) || { matches: {} };
    const everything = Object.values(statsData.matches || {}).filter((m) => m.role);
    const ms = filteredMatches();
    const champOpts = group(everything, (m) => String(m.champId)).sort((a, b) => b.n - a.n);
    const sel = (key, opts) => `<select data-sf="${key}">${opts.map(([v, l]) => `<option value="${v}" ${String(statsFilter[key]) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    const body = { overview: statsOverview, trends: statsTrends, games: statsGames, champs: statsChamps, matchups: statsMatchups, items: statsItems, presets: statsPresets, report: statsReport }[statsTab](ms);

    const box = $('#picker');
    box.classList.remove('hidden');
    const keepScroll = box.querySelector('.modal')?.scrollTop || 0;
    box.innerHTML = `<div class="modal wide">
      <div class="modal-head"><strong style="color:var(--gold)">Statistieken</strong>
        <select id="statsCount"><option value="20">Laatste 20 games</option><option value="50">Laatste 50 games</option><option value="100">Laatste 100 games</option></select>
        <button class="btn gold" data-act="statsrefresh" ${statsBusy ? 'disabled' : ''}>Vernieuwen via Riot</button>
        <button class="btn" data-act="pclose">Sluiten</button></div>
      <div id="statsMsg" class="hint" style="margin:0">${esc(statsMsg)}</div>
      <div class="filters">
        ${sel('queue', Object.entries(QUEUE_LABEL))}
        ${sel('role', [['all', 'Alle rollen'], ...Object.entries(ROLE_LABEL)])}
        ${sel('champ', [['all', 'Alle champions'], ...champOpts.map((g) => [g.k, nameOf(g.k)])])}
        ${sel('period', [['all', 'Alle tijd'], ['7', 'Laatste 7 dagen'], ['30', 'Laatste 30 dagen'], ['90', 'Laatste 90 dagen']])}
        <span class="hint" style="margin:0">${ms.length} van ${everything.length} games</span></div>
      <div class="vtabs" style="margin:0">${STAT_TABS.map(([k, l]) => `<button class="vtab ${statsTab === k ? 'on' : ''}" data-act="statstab" data-t="${k}">${l}</button>`).join('')}</div>
      ${body}</div>`;
    const modal = box.querySelector('.modal'); if (modal) modal.scrollTop = keepScroll;
  }

  // ---------- patch-waarschuwing en item vervangen ----------
  let patchIssues = null, patchOpen = false;
  function usedItemIds() {
    const m = new Map();
    for (const p of presets) {
      if (p.parentId && p.inherit && p.inherit.items) continue; // die volgen een basis
      for (const b of p.items.blocks) for (const id of b.ids) m.set(String(id), (m.get(String(id)) || 0) + 1);
    }
    return m;
  }

  async function checkPatch() {
    if (dataBlocked) return; // de foutmelding over het laden van je presets moet zichtbaar blijven
    const used = usedItemIds();
    const have = new Set(D.items.map((i) => i.id));
    const prev = await api.dataPrevious(D.version);
    const prevName = new Map((prev ? prev.items : []).map((i) => [i.id, i]));
    const missing = [...used.keys()].filter((id) => !have.has(id)).map((id) => ({ id, name: prevName.get(id)?.name || 'Item ' + id, uses: used.get(id) }));
    const changed = [];
    for (const id of used.keys()) {
      const o = prevName.get(id), n = D.items.find((i) => i.id === id);
      if (o && n && (o.total !== n.total || o.name !== n.name)) changed.push({ id, from: o, to: n, uses: used.get(id) });
    }
    patchIssues = { missing, changed };
    const newPatch = !!settings.lastVersion && settings.lastVersion !== D.version;
    if (!settings.lastVersion) { settings.lastVersion = D.version; saveSettings(); }
    const showChanged = newPatch ? changed.length : 0;
    const b = $('#banner');
    if (!missing.length && !showChanged) { b.classList.add('hidden'); return; }
    b.classList.remove('hidden');
    b.innerHTML = `<div class="grow">⚠ Patch <b>${esc(D.version)}</b>: ${missing.length ? `<b>${missing.length}</b> item(s) in je presets bestaan niet meer` : ''}${missing.length && showChanged ? ' · ' : ''}${showChanged ? `<b>${showChanged}</b> item(s) zijn gewijzigd (prijs of naam)` : ''}.</div>
      <button class="btn" data-act="patchdetails">Details</button><button class="btn" data-act="patchok">Begrepen</button>`;
  }

  function renderPatchDetails() {
    if (!patchOpen || !patchIssues) return;
    const { missing, changed } = patchIssues;
    const box = $('#picker');
    box.classList.remove('hidden');
    box.innerHTML = `<div class="modal wide">
      <div class="modal-head"><strong style="color:var(--gold)">Patch ${esc(D.version)}</strong><button class="btn" data-act="pclose" style="margin-left:auto">Sluiten</button></div>
      <div class="card" style="margin:0"><h2>Items die niet meer bestaan</h2>${missing.length ? `<table class="t"><tr><th>Item</th><th>In presets</th><th></th></tr>${missing.map((m) => `<tr><td>${esc(m.name)}</td><td>${m.uses}</td><td><button class="btn" data-act="bulkopen" data-old="${m.id}">Vervangen…</button></td></tr>`).join('')}</table>` : '<div class="hint">Geen. 👍</div>'}</div>
      <div class="card" style="margin:0"><h2>Gewijzigde items</h2>${changed.length ? `<table class="t"><tr><th>Item</th><th>Prijs</th><th>In presets</th></tr>${changed.map((c) => `<tr><td>${esc(c.to.name)}${c.from.name !== c.to.name ? ` <span class="hint">(was ${esc(c.from.name)})</span>` : ''}</td><td>${c.from.total}g → ${c.to.total}g</td><td>${c.uses}</td></tr>`).join('')}</table><div class="hint">Alleen prijs en naam worden vergeleken. Bekijk de patch notes voor stat-wijzigingen.</div>` : '<div class="hint">Geen wijzigingen in prijs of naam.</div>'}</div></div>`;
  }

  let bulk = null; // { old, all, sel, q }
  function renderBulk() {
    if (!bulk) return;
    const used = [...usedItemIds().entries()].map(([id, n]) => ({ id, n, name: itemObj(id)?.name || `Item ${id} (bestaat niet meer)` })).sort((a, b) => a.name.localeCompare(b.name));
    const q = bulk.q.toLowerCase();
    const grid = D.items.filter((i) => !q || i.name.toLowerCase().includes(q)).slice(0, 120);
    const box = $('#picker');
    box.classList.remove('hidden');
    box.innerHTML = `<div class="modal wide">
      <div class="modal-head"><strong style="color:var(--gold)">Item vervangen in presets</strong><button class="btn" data-act="pclose" style="margin-left:auto">Sluiten</button></div>
      <div class="row"><label class="grow">Vervang<select id="bulkOld"><option value="">— kies een item —</option>${used.map((u) => `<option value="${u.id}" ${u.id === bulk.old ? 'selected' : ''}>${esc(u.name)} (${u.n}×)</option>`).join('')}</select></label>
        <label>Waar<select id="bulkScope"><option value="champ" ${bulk.all ? '' : 'selected'}>Alleen ${esc(nameOf(selChamp))}</option><option value="all" ${bulk.all ? 'selected' : ''}>Alle champions</option></select></label>
        <button class="btn gold" data-act="bulkgo">Vervangen${bulk.sel ? ` door ${esc(itemObj(bulk.sel)?.name || '')}` : ''}</button></div>
      <input id="bq" value="${esc(bulk.q)}" placeholder="Zoek het nieuwe item…">
      <div class="pgrid">${grid.map((i) => `<div class="pitem ${i.id === bulk.sel ? 'sel' : ''}" data-item="${i.id}" data-act="bulkpick" data-id="${i.id}"><img src="${itemImg(i.id)}" alt=""><div>${esc(i.name)}</div></div>`).join('')}</div>
      <div class="hint">Presets die hun items van een basis volgen, passen vanzelf mee zodra de basis verandert.</div></div>`;
    const input = $('#bq'); input.focus(); input.setSelectionRange(input.value.length, input.value.length);
  }

  // Startpakket voor één champion: runes en summoner spells uit de aanbevelingen van de League-client (als die draait).
  async function makePack(c, role) {
    let rec = [];
    try { rec = await api.recommendedPages({ championId: Number(c.key), position: POS[role] || 'middle' }); } catch {}
    return window.LPMT.buildPack(c, role, D, uid, rec);
  }

  // Voegt een presetbestand (export of standaardpresets) toe aan wat je al hebt; overschrijft niets.
  const validPreset = (p) => p && typeof p.id === 'string' && typeof p.name === 'string' && p.runes && p.items && Array.isArray(p.items.blocks);
  function mergeBundle(b) {
    const have = new Set(presets.map((p) => p.id));
    let fresh = b.presets.filter(validPreset);
    let replaced = 0;
    if (b.replace === true) {
      // update-bestand: presets met hetzelfde id worden vervangen
      for (const p of fresh) {
        const i = presets.findIndex((x) => x.id === p.id);
        if (i >= 0) { presets[i] = { vsChampion: '', vsKey: '', ...p }; replaced++; }
      }
    }
    fresh = fresh.filter((p) => !have.has(p.id));
    for (const p of fresh) presets.push({ vsChampion: '', vsKey: '', ...p });
    let extras = 0;
    for (const [k, v] of Object.entries(b.combos || {})) if (!combos[k] && Array.isArray(v)) { combos[k] = v; extras++; }
    for (const [k, v] of Object.entries(b.notes || {})) if (typeof v === 'string' && !(k in notes)) { notes[k] = v; extras++; }
    const bs = b.settings || {};
    if (Array.isArray(bs.favorites)) settings.favorites = [...new Set([...(settings.favorites || []), ...bs.favorites.map(String)])];
    if (bs.skillOrders && typeof bs.skillOrders === 'object') Object.assign(settings.skillOrders, bs.skillOrders);
    if (!(settings.favorites || []).length) settings.favOnly = false;
    migrate(); save(); saveCombos(); saveNotes(); saveSettings();
    if (!selChamp || !presets.some((p) => keyOf(p) === selChamp)) { selChamp = champKeys().find((k) => k && presets.some((p) => keyOf(p) === k)) ?? selChamp; selId = firstOf(selChamp)?.id ?? null; }
    renderAll(); renderOpts();
    return { added: fresh.length, replaced, extras };
  }

  // ---------- acties ----------
  const act = {
    new() {
      const p = newPreset();
      if (selChamp) { p.championKey = selChamp; p.champion = nameOf(selChamp); }
      presets.unshift(p); selId = p.id; save(); renderAll();
      document.querySelector('[data-input="name"]')?.select();
    },
    select(el) { selId = el.dataset.id; selChamp = keyOf(cur()); renderAll(); },
    selchamp(el) { selChamp = el.dataset.key; selId = firstOf(selChamp)?.id ?? null; renderAll(); },
    async starter() {
      const c = D.champions.find((x) => x.key === selChamp);
      if (!c) return;
      const role = $('#starterRole')?.value || window.LPMT.defaultRole(c);
      const pack = await makePack(c, role);
      presets.unshift(...pack);
      if (!isFav(c.key)) (settings.favorites ||= []).push(c.key);
      save(); saveSettings();
      selId = pack[0].id; renderAll();
      toast(`${pack.length} startpresets gemaakt voor ${c.name} (${role}).\n${pack.riot ? 'Runes en summoner spells komen van Riots aanbeveling voor deze champion.' : '⚠ Je League-client gaf geen aanbeveling: de runes zijn op type champion gebaseerd. Open de client en maak het pakket opnieuw voor champion-specifieke runes.'}`, pack.riot ? 'ok' : 'err');
    },
    async exportdata() {
      const bundle = {
        format: 'fazant-champions', version: 1, exported: new Date().toISOString(),
        presets, combos, notes,
        settings: { favorites: settings.favorites || [], skillOrders: settings.skillOrders, roleSpells: settings.roleSpells }, // geen sleutel of Riot ID
      };
      const r = await api.exportData(bundle);
      if (r.canceled) return;
      toast(r.ok ? `${presets.length} presets geëxporteerd naar:\n${r.file}` : '⚠ Exporteren mislukt: ' + r.error, r.ok ? 'ok' : 'err');
    },
    async importdata() {
      const r = await api.importData();
      if (r.canceled) return;
      const b = r.bundle;
      if (!r.ok || !b || b.format !== 'fazant-champions' || !Array.isArray(b.presets)) return toast('⚠ ' + (r.error || 'Dit is geen presetbestand van Fazant Champions.'), 'err');
      const valid = b.presets.filter(validPreset);
      const have = new Set(presets.map((p) => p.id));
      const fresh = valid.filter((p) => !have.has(p.id));
      if (!confirm(`Dit bestand bevat ${valid.length} presets, waarvan ${fresh.length} nieuw voor jou.\n${b.replace === true ? "Dit is een update-bestand: presets die je al hebt met hetzelfde id worden vervangen door de nieuwe versie." : "De nieuwe worden toegevoegd; niets wat je al hebt wordt overschreven."} Doorgaan?`)) return;
      if (b.replace !== true) {
        const norm = (p) => JSON.stringify({ ...p, vsChampion: p.vsChampion || '', vsKey: p.vsKey || '' });
        const diff = valid.filter((p) => { const o = presets.find((x) => x.id === p.id); return o && norm(o) !== norm({ ...o, ...p }); });
        if (diff.length && confirm(diff.length + ' preset(s) uit dit bestand heb je al, maar in een andere versie:\n' + diff.slice(0, 8).map((p) => '- ' + p.name).join('\n') + (diff.length > 8 ? '\n...' : '') + '\n\nVervangen door de versie uit het bestand? (Annuleren = je eigen versie houden)')) b.replace = true;
      }
      const r2 = mergeBundle(b);
      act.pclose();
      toast(`${r2.added} presets geïmporteerd${r2.replaced ? `, ${r2.replaced} bijgewerkt` : ''}${r2.extras ? `, plus ${r2.extras} combo's of notities` : ''}.`, 'ok');
    },
    // Standaardpresets die met de app meekomen (voor nieuwe gebruikers of om ze later opnieuw toe te voegen)
    async loaddefaults() {
      const d = await api.defaultPresets();
      if (!d.ok) return toast('⚠ Standaardpresets niet gevonden: ' + d.error, 'err');
      const r2 = mergeBundle(d.bundle);
      act.pclose();
      $('#opts').classList.add('hidden');
      toast(r2.added ? `${r2.added} standaardpresets toegevoegd.` : 'Je hebt alle standaardpresets al.', r2.added ? 'ok' : 'err');
    },
    // alle matchup-presets ("vs ...") weg; de algemene presets blijven. De app maakt bij het opslaan automatisch een back-up.
    clearall() {
      const vs = presets.filter((p) => p.vsKey || p.vsChampion);
      if (!vs.length) return toast('Je hebt geen matchup-presets.', 'err');
      if (!confirm(`${vs.length} matchup-presets ("tegen ...") verwijderen?
Je ${presets.length - vs.length} algemene presets, combo's, notities, skill-volgordes en favorieten blijven staan.
Er wordt eerst automatisch een back-up gemaakt in de gegevensmap (map "backup").`)) return;
      const gone = new Set(vs.map((p) => p.id));
      presets = presets.filter((p) => !gone.has(p.id));
      for (const p of presets) if (p.parentId && gone.has(p.parentId)) { delete p.parentId; delete p.inherit; }
      if (gone.has(selId)) selId = firstOf(selChamp)?.id ?? null;
      save(); renderAll();
      $('#opts').classList.add('hidden');
      toast(`${vs.length} matchup-presets verwijderd, ${presets.length} algemene over.
Maak een eigen matchup met "+ Matchup" in de editor.`, 'ok');
    },
    opendata() { api.openDataDir(); },
    riotsite() { api.openExternal('https://developer.riotgames.com/'); },
    wizskip() {
      settings.setupDone = true;
      if (!(settings.favorites || []).length) settings.favOnly = false; // nog geen favorieten: toon alle champions
      saveSettings(); act.pclose(); renderAll();
    },
    async wizdone() {
      settings.riotKey = $('#wizKey').value.trim();
      settings.autoAccept = $('#wizAccept').checked;
      settings.setupDone = true;
      if (!(settings.favorites || []).length) settings.favOnly = false; // nieuwe gebruiker: eerst alle champions tonen
      saveSettings();
      if ($('#wizDefaults') && $('#wizDefaults').checked) { // standaardpresets laden (voegt ook de favorieten toe)
        const d = await api.defaultPresets();
        if (d.ok) mergeBundle(d.bundle);
      }
      if (!$('#wizAuto').disabled) await api.setAutostart($('#wizAuto').checked);
      if (!selChamp) selChamp = D.champions[0].key; // nieuwe gebruiker: begin bij de eerste champion in plaats van een lege "Overig"
      act.pclose(); renderOpts(); renderAll();
      toast('Klaar! Zet in de lijst links een ☆ bij je champions om ze als favoriet te tonen.', 'ok');
    },
    async starterall() {
      $('#opts').classList.add('hidden');
      let champs = 0, total = 0, withoutRiot = 0;
      for (const k of [...(settings.favorites || [])]) {
        if (presets.some((p) => keyOf(p) === k)) continue;
        const c = D.champions.find((x) => x.key === k);
        if (!c) continue;
        const pack = await makePack(c, window.LPMT.defaultRole(c));
        presets.unshift(...pack); champs++; total += pack.length; if (!pack.riot) withoutRiot++;
      }
      if (champs) { save(); renderAll(); }
      toast(champs ? `Startpakket gemaakt voor ${champs} champion(s) (${total} presets).${withoutRiot ? `\n⚠ ${withoutRiot} zonder Riot-aanbeveling (client dicht?).` : ''}` : 'Al je favorieten hebben al presets.', champs ? (withoutRiot ? 'err' : 'ok') : 'err');
    },
    fav(el) {
      const k = el.dataset.key;
      const fav = settings.favorites || (settings.favorites = []);
      const i = fav.indexOf(k);
      if (i >= 0) fav.splice(i, 1); else fav.push(k);
      saveSettings(); renderList();
    },
    favmode(el) { settings.favOnly = el.dataset.m === 'fav'; saveSettings(); renderSide(); },
    view(el) { view = el.dataset.v; renderEditor(); },
    addcombo() { (combos[selChamp] ||= []).push({ title: 'Nieuwe combo', seq: '', tip: '' }); saveCombos(); renderEditor(); },
    delcombo(el) { combos[selChamp].splice(Number(el.dataset.i), 1); saveCombos(); renderEditor(); },
    async livescreen() { const on = await api.liveScreenToggle(); setLsBtn(on); if (on) toast('Live scherm geopend. Sleep het naar je tweede scherm; de app onthoudt waar het staat.', 'ok'); },
    async overlay() {
      if (!ovSent && cur()) await sendOverlay(cur()); // eerste keer: laat de geselecteerde preset zien
      const on = await api.overlayToggle();
      setOvBtn(on);
      if (on) toast('Overlay aan.\nCtrl+Alt+O: aan/uit · Ctrl+Alt+M: verplaatsen.\nWerkt alleen als League in borderless of windowed staat.', 'ok');
    },
    addchamp() { champQ = ''; champPickerOpen = true; renderChampPicker(); },
    champadd(el) {
      const key = el.dataset.key;
      champPickerOpen = false; renderChampPicker();
      if (!presets.some((p) => keyOf(p) === key)) {
        const p = newPreset(); p.championKey = key; p.champion = nameOf(key); p.name = `${p.champion} - Standaard`;
        presets.unshift(p); save();
      }
      selChamp = key; selId = firstOf(key)?.id ?? null; renderAll();
    },
    dup() {
      const p = JSON.parse(JSON.stringify(cur())); p.id = uid(); p.name += ' (kopie)';
      presets.splice(presets.indexOf(cur()) + 1, 0, p); selId = p.id; save(); renderAll();
    },
    del() {
      const p = cur();
      const kids = presets.filter((x) => x.parentId === p.id);
      if (!confirm(`Preset “${p.name}” verwijderen?${kids.length ? `\n${kids.length} matchup-preset(s) volgen deze preset; die behouden hun huidige runes en items.` : ''}`)) return;
      for (const c of kids) { // volgers worden zelfstandig met een kopie van de huidige gegevens
        if (c.inherit && c.inherit.runes) c.runes = copy(p.runes);
        if (c.inherit && c.inherit.items) c.items = copy(p.items);
        delete c.parentId; delete c.inherit;
      }
      presets = presets.filter((x) => x !== p); selId = firstOf(selChamp)?.id ?? null; save(); renderAll();
    },
    child() {
      const p = cur();
      const root = p.parentId && byId(p.parentId) ? byId(p.parentId) : p;
      const c = newPreset();
      Object.assign(c, { champion: root.champion, championKey: root.championKey, role: root.role, parentId: root.id, inherit: { runes: true, items: true }, name: `${root.champion} ${root.role || ''} vs ?`.replace('  ', ' ') });
      c.runes = copy(root.runes); c.items = copy(root.items);
      presets.unshift(c); selChamp = keyOf(c); selId = c.id; save(); renderAll();
      document.querySelector('[data-input="vs"]')?.focus();
    },
    detach(el) { // eigen runes/items maken: kopie van de basis en dan zelf bewerken
      const p = cur(), par = byId(p.parentId), part = el.dataset.part;
      p[part] = copy(par[part]); p.inherit[part] = false; save(); renderEditor();
    },
    reinherit(el) {
      const p = cur(), part = el.dataset.part;
      if (!confirm(`Je eigen ${part === 'runes' ? 'runes' : 'items'} worden vervangen door die van de basis. Doorgaan?`)) return;
      p.inherit[part] = true; save(); renderEditor();
    },
    gotoParent() { const p = cur(); if (p.parentId && byId(p.parentId)) { selId = p.parentId; renderAll(); } },
    resetspells() { cur().spells = null; save(); renderEditor(); },
    opts() { $('#opts').classList.toggle('hidden'); },
    stats() { statsOpen = true; statsData = null; renderStats(); },
    statstab(el) { statsTab = el.dataset.t; renderStats(); },
    statchamp(el) { statsDetail = el.dataset.id; renderStats(); },
    statstrend(el) { statsTrend = el.dataset.k; renderStats(); },
    gamesmore() { gamesShown += 20; renderStats(); },
    async statsrefresh() {
      if (statsBusy) return;
      statsBusy = true; statsMsg = 'Games uit je League-client ophalen…'; renderStats();
      const n = Number($('#statsCount')?.value) || 20;
      const c = await api.statsCollect({ livelog }); // werkt zonder API-sleutel
      let msg = c.ok ? `League-client: ${c.added} nieuwe game(s)${c.enriched ? `, ${c.enriched} met tegenstander aangevuld` : ''}.` : '⚠ ' + c.error;
      if (settings.riotKey) {
        statsMsg = msg + ' Riot ophalen…'; renderStats();
        const r = await api.statsRefresh({ count: n });
        msg += r.ok ? ` Riot: ${r.added} game(s) nieuw of aangevuld.` : ` ⚠ Riot: ${r.error}`;
      } else {
        msg += ' Zonder API-sleutel zie je de laatste ±20 games uit je client; de sleutel is optioneel (meer games, tegenstanders en kill participation).';
      }
      statsBusy = false; statsData = null; statsMsg = msg;
      renderStats();
    },
    patchdetails() { patchOpen = true; renderPatchDetails(); },
    patchok() { settings.lastVersion = D.version; saveSettings(); if (!patchIssues || !patchIssues.missing.length) $('#banner').classList.add('hidden'); else checkPatch(); },
    bulkopen(el) { patchOpen = false; bulk = { old: el.dataset.old || '', all: false, sel: '', q: '' }; renderBulk(); },
    bulkpick(el) { bulk.sel = el.dataset.id; renderBulk(); },
    bulkgo() {
      if (!bulk.old || !bulk.sel) return toast('Kies eerst het item dat je wilt vervangen én het nieuwe item.', 'err');
      let n = 0;
      for (const p of presets) {
        if (!bulk.all && keyOf(p) !== selChamp) continue;
        if (p.parentId && p.inherit && p.inherit.items) continue; // volgt een basis
        for (const b of p.items.blocks) b.ids = b.ids.map((id) => (String(id) === bulk.old ? (n++, bulk.sel) : id));
      }
      save(); bulk = null; $('#picker').classList.add('hidden'); renderAll(); checkPatch();
      toast(n ? `${n}× vervangen.` : 'Dat item kwam in dit bereik niet voor.', n ? 'ok' : 'err');
    },
    pstyle(el) {
      const r = cur().runes; const id = Number(el.dataset.id);
      if (r.primaryStyleId !== id) { r.primaryStyleId = id; r.primary = [null, null, null, null]; }
      if (r.subStyleId === id) { r.subStyleId = null; r.secondary = []; }
      save(); renderEditor();
    },
    prune(el) { cur().runes.primary[Number(el.dataset.slot)] = Number(el.dataset.id); save(); renderEditor(); },
    sstyle(el) {
      const r = cur().runes; const id = Number(el.dataset.id);
      if (r.subStyleId !== id) { r.subStyleId = id; r.secondary = []; }
      save(); renderEditor();
    },
    srune(el) {
      const r = cur().runes; const id = Number(el.dataset.id);
      if (r.secondary.includes(id)) r.secondary = r.secondary.filter((x) => x !== id);
      else {
        const row = rowOfSub(r, id);
        r.secondary = r.secondary.filter((x) => rowOfSub(r, x) !== row);
        r.secondary.push(id);
        if (r.secondary.length > 2) r.secondary.shift();
      }
      save(); renderEditor();
    },
    shard(el) { cur().runes.shards[Number(el.dataset.row)] = Number(el.dataset.id); save(); renderEditor(); },
    addblock() { cur().items.blocks.push({ name: 'Nieuw blok', ids: [] }); save(); renderEditor(); },
    delblock(el) { cur().items.blocks.splice(Number(el.dataset.b), 1); save(); renderEditor(); },
    rmitem(el) { cur().items.blocks[Number(el.dataset.b)].ids.splice(Number(el.dataset.i), 1); save(); renderEditor(); },
    additem(el) { pickerBlock = Number(el.dataset.b); pickerQ = ''; pickerFilter = 'all'; renderPicker(); },
    padd(el) {
      cur().items.blocks[pickerBlock].ids.push(el.dataset.id); save(); renderEditor();
      el.style.background = 'var(--panel2)'; setTimeout(() => (el.style.background = ''), 150); // korte feedback
    },
    pfilter(el) { pickerFilter = el.dataset.k; renderPicker(); },
    pcat(el) { const k = el.dataset.k; if (!k) pickerCats.clear(); else if (pickerCats.has(k)) pickerCats.delete(k); else pickerCats.add(k); renderPicker(); },
    apply() { return doApply(undefined, cur(), false); },
    makefor() {
      const { cs, lane } = csCtx;
      const p = newPreset();
      p.champion = cName(cs.myChampionId); p.championKey = String(cs.myChampionId);
      if (lane) { p.vsChampion = cName(lane.championId); p.vsKey = String(lane.championId); }
      p.name = p.vsChampion ? `${p.champion} vs ${p.vsChampion}` : p.champion;
      // volg de bijpassende basis-preset als die er is
      const base = presets.find((x) => !x.vsKey && !x.parentId && x.championKey === p.championKey && (!cs.myPosition || POS[x.role] === cs.myPosition));
      if (base) {
        Object.assign(p, { role: base.role, parentId: base.id, inherit: { runes: true, items: true } });
        p.runes = copy(base.runes); p.items = copy(base.items);
        if (p.vsChampion) p.name = `${p.champion} ${base.role} vs ${p.vsChampion}`;
      }
      presets.unshift(p); selChamp = p.championKey; selId = p.id; save(); renderAll();
    },
    pickpage(el) {
      pageChoice = null; $('#picker').classList.add('hidden');
      return pendingRec ? doRecommended(el.dataset.id, pendingRec) : doApply(el.dataset.id);
    },
    pclose() {
      pendingRec = null; pickerBlock = null; champPickerOpen = false; statsOpen = false; patchOpen = false; bulk = null;
      $('#picker').classList.add('hidden'); renderPicker();
    },
  };

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.optwrap')) $('#opts').classList.add('hidden'); // opties-menu sluit bij een klik erbuiten
    const el = e.target.closest('[data-act]');
    if (el && act[el.dataset.act]) act[el.dataset.act](el);
    else if (e.target.id === 'picker') act.pclose();
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'reportSel') { reportSel = t.value; renderStats(); return; }
    if (t.id === 'hideActive') { pickerHideActive = t.checked; renderPicker(); return; }
    if (t.id === 'accept') { settings.autoAccept = t.checked; saveSettings(); }
    else if (t.id === 'spellsAuto') { settings.spellsAuto = t.checked; saveSettings(); }
    else if (t.dataset.rs) { settings.roleSpells[t.dataset.rs][Number(t.dataset.slot)] = Number(t.value); saveSettings(); }
    else if (t.id === 'autoStats') { settings.autoStats = t.checked; saveSettings(); }
    else if (t.id === 'cleanSets') { settings.cleanSets = t.checked; saveSettings(); }
    else if (t.id === 'region') { settings.region = t.value; saveSettings(); }
    else if (t.id === 'closeToTray') { settings.closeToTray = t.checked; saveSettings(); }
    else if (t.id === 'autostart') { api.setAutostart(t.checked).then((on) => { t.checked = on; }); }
    else if (t.dataset.sf) { statsFilter[t.dataset.sf] = t.value; if (t.dataset.sf === 'champ') statsDetail = t.value === 'all' ? '' : t.value; renderStats(); }
    else if (t.id === 'manualPick') {
      manualId = t.value;
      const p = presets.find((x) => x.id === manualId);
      manualChamp = p ? p.championKey : '';
      lastApplied = null; candidate = null; candidateCount = 0; lastShown = '';
      t.blur();
      if (p && $('#auto').checked) { lastApplied = p.id; doApply(undefined, p, true); }
      pollChampSelect();
    }
    else if (t.id === 'bulkOld') { bulk.old = t.value; }
    else if (t.id === 'bulkScope') { bulk.all = t.value === 'all'; }
  });

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'search') return renderList();
    if (t.id === 'champSearch') return renderSide();
    if (t.id === 'pq') { pickerQ = t.value; return renderPicker(); }
    if (t.id === 'cq') { champQ = t.value; return renderChampPicker(); }
    if (t.id === 'bq') { bulk.q = t.value; return renderBulk(); }
    if (t.id === 'riotKey') { settings.riotKey = t.value.trim(); saveSettings(); return; }
    if (t.id === 'riotId') { settings.riotId = t.value.trim(); saveSettings(); return; }
    if (t.dataset.combo) { combos[selChamp][Number(t.dataset.i)][t.dataset.combo] = t.value; saveCombos(); return; }
    if (t.dataset.note !== undefined) { if (t.value) notes[t.dataset.note] = t.value; else delete notes[t.dataset.note]; saveNotes(); return; }
    if (t.dataset.skill !== undefined) { settings.skillOrders[t.dataset.skill] = t.value; saveSettings(); return; }
    const p = cur(); if (!p || !t.dataset.input) return;
    switch (t.dataset.input) {
      case 'spell1': case 'spell2': {
        const a = Number($('[data-input="spell1"]').value) || 0, b = Number($('[data-input="spell2"]').value) || 0;
        p.spells = a && b ? [a, b] : null; break;
      }
      case 'name': p.name = t.value; renderList(); break;
      case 'role': p.role = t.value; renderList(); break;
      case 'blockname': p.items.blocks[Number(t.dataset.b)].name = t.value; break;
      case 'vs': {
        const c = D.champions.find((x) => x.name.toLowerCase() === t.value.trim().toLowerCase());
        p.vsChampion = c ? c.name : t.value.trim(); p.vsKey = c ? c.key : ''; renderList(); break;
      }
      case 'champion': {
        const c = D.champions.find((x) => x.name.toLowerCase() === t.value.trim().toLowerCase());
        p.champion = c ? c.name : t.value.trim(); p.championKey = c ? c.key : ''; selChamp = p.championKey; renderList(); break;
      }
    }
    save();
  });

  // ---------- snel zoeken (Ctrl+K) ----------
  let palIdx = 0, palItems = [];
  function palCommands(q) {
    q = q.trim().toLowerCase();
    const cmds = [
      { ic: '📊', t: 'Statistieken openen', s: 'Overzicht, trends en games', run: () => act.stats() },
      { ic: '📝', t: 'Rapport van je laatste game', s: 'Wat ging goed en wat kan beter', run: () => { statsOpen = true; statsTab = 'report'; statsData = null; renderStats(); } },
      { ic: '🖥', t: 'Overlay aan of uit', s: 'Ctrl+Alt+O', run: () => $('#ovBtn').click() },
      { ic: '📺', t: 'Live scherm (tweede scherm)', s: 'Live statistieken', run: () => $('#lsBtn').click() },
      { ic: '⚙', t: 'Opties', s: 'Instellingen, import en export', run: () => $('#opts').classList.remove('hidden') },
      { ic: '＋', t: 'Nieuwe preset', s: selChamp ? 'Voor ' + nameOf(selChamp) : '', run: () => act.new() },
    ].filter((c) => !q || c.t.toLowerCase().includes(q));
    const champs = D.champions.filter((c) => q && c.name.toLowerCase().includes(q)).slice(0, 6)
      .map((c) => ({ img: champImg(c.id), t: c.name, s: `${presets.filter((p) => p.championKey === c.key).length} presets${sideWR[c.key] ? ` · ${Math.round(100 * sideWR[c.key].w / sideWR[c.key].n)}% winrate in ${sideWR[c.key].n} games` : ''}`, run: () => { selChamp = c.key; selId = firstOf(c.key)?.id || null; renderAll(); } }));
    const pres = presets.filter((p) => q && (p.name + ' ' + (p.vsChampion || '')).toLowerCase().includes(q)).slice(0, 8)
      .map((p) => { const c = D.champions.find((x) => x.key === p.championKey); return { img: c ? champImg(c.id) : '', t: p.name, s: 'Preset' + (p.vsChampion ? ' tegen ' + p.vsChampion : ''), run: () => { selChamp = keyOf(p); selId = p.id; view = 'preset'; renderAll(); } }; });
    return [...(champs.length ? [{ h: 'Champions' }, ...champs] : []), ...(pres.length ? [{ h: 'Presets' }, ...pres] : []), ...(cmds.length ? [{ h: 'Acties' }, ...cmds] : [])];
  }
  function renderPalette(q) {
    palItems = palCommands(q).filter((x) => !x.h);
    palIdx = Math.min(palIdx, Math.max(0, palItems.length - 1));
    let i = -1;
    $('#pal-list').innerHTML = palCommands(q).map((x) => x.h ? `<div class="pal-h">${x.h}</div>` : (i++, `<div class="pal-it ${i === palIdx ? 'on' : ''}" data-pi="${i}">${x.img ? `<img src="${x.img}" alt="">` : `<span class="pal-ic">${x.ic}</span>`}<div><b>${esc(x.t)}</b><span>${esc(x.s || '')}</span></div></div>`)).join('') || '<div class="pal-h">Niets gevonden</div>';
  }
  function openPalette() {
    if (!D) return;
    const p = $('#palette');
    p.innerHTML = '<div class="pal"><input id="pal-in" placeholder="Zoek een champion, preset of actie…" autocomplete="off"><div id="pal-list"></div><div class="pal-foot"><kbd>↑</kbd><kbd>↓</kbd> kiezen · <kbd>Enter</kbd> openen · <kbd>Esc</kbd> sluiten</div></div>';
    p.classList.remove('hidden'); palIdx = 0; renderPalette('');
    const inp = $('#pal-in'); inp.focus();
    inp.addEventListener('input', () => { palIdx = 0; renderPalette(inp.value); });
    p.onclick = (e) => { const it = e.target.closest('.pal-it'); if (it) { palIdx = Number(it.dataset.pi); runPalette(); } else if (e.target === p) closePalette(); };
  }
  const closePalette = () => $('#palette').classList.add('hidden');
  function runPalette() { const x = palItems[palIdx]; closePalette(); if (x) x.run(); }
  act.palette = openPalette;
  // vensters: alleen bij het openen een animatie, niet bij elke nieuwe weergave
  new MutationObserver(() => { const p = $('#picker'); const open = !p.classList.contains('hidden'); if (open && !p.dataset.open) { p.dataset.open = '1'; p.classList.add('opening'); setTimeout(() => p.classList.remove('opening'), 400); } else if (!open) delete p.dataset.open; })
    .observe($('#picker'), { attributes: true, attributeFilter: ['class'] });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); return $('#palette').classList.contains('hidden') ? openPalette() : closePalette(); }
    if (!$('#palette').classList.contains('hidden')) {
      if (e.key === 'Escape') return closePalette();
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); palIdx = (palIdx + (e.key === 'ArrowDown' ? 1 : -1) + palItems.length) % Math.max(1, palItems.length); renderPalette($('#pal-in').value); $('#palette .pal-it.on')?.scrollIntoView({ block: 'nearest' }); return; }
      if (e.key === 'Enter') { e.preventDefault(); return runPalette(); }
      return;
    }
    if (e.key === 'Escape' && (pickerBlock !== null || champPickerOpen || statsOpen || patchOpen || bulk)) act.pclose();
  });

  // ---------- status ----------
  async function poll() {
    const s = await api.status();
    $('#status').className = 'pill ' + (s.connected ? 'on' : 'off');
    $('#statusText').textContent = s.connected ? `Verbonden met League-client · ${s.name}` : 'League-client niet gevonden';
  }

  // ---------- start ----------
  $('#editor').innerHTML = '<div class="empty" style="margin-top:80px">Data laden…</div>';
  poll(); setInterval(poll, 4000);
  const res = await api.loadData();
  if (!res.ok) { $('#editor').innerHTML = `<div class="empty warn" style="margin-top:80px">Kon data niet laden: ${esc(res.error)}</div>`; return; }
  D = res.data;
  const dl = document.createElement('datalist'); dl.id = 'champs';
  dl.innerHTML = D.champions.map((c) => `<option value="${esc(c.name)}">`).join('');
  document.body.appendChild(dl);
  const pr = await api.loadPresets();
  presets = pr.presets || [];
  if (!pr.ok) { // niet stil starten met een lege lijst: laat zien wat er mis is en bescherm het bestand
    dataBlocked = true;
    const b = $('#banner');
    b.classList.remove('hidden');
    b.innerHTML = `<div class="grow">⚠ <b>Je presets konden niet worden geladen</b> (${esc(pr.error || 'onbekende fout')}). Er wordt niets opgeslagen, zodat je bestand niet wordt overschreven. Bestand: <code>${esc(pr.path)}</code></div><button class="btn" onclick="location.reload()">Opnieuw proberen</button>`;
  }
  presets.forEach((p) => { p.vsChampion ??= ''; p.vsKey ??= ''; });
  combos = await api.loadCombos();
  let seeded = false;
  for (const k of Object.keys(DEFAULT_COMBOS)) if (!combos[k]) { combos[k] = JSON.parse(JSON.stringify(DEFAULT_COMBOS[k])); seeded = true; }
  if (seeded) saveCombos();
  const st = await api.storeLoad('settings');
  if (st) settings = { ...copy(DEFAULT_SETTINGS), ...st, roleSpells: { ...DEFAULT_SETTINGS.roleSpells, ...(st.roleSpells || {}) }, skillOrders: { ...DEFAULT_SETTINGS.skillOrders, ...(st.skillOrders || {}) } };
  notes = (await api.storeLoad('notes')) || {};
  applylog = (await api.storeLoad('applylog')) || [];
  livelog = (await api.storeLoad('livelog')) || [];
  reports = (await api.storeLoad('reports')) || [];
  setTimeout(() => api.statsCollect({ livelog }).then(loadSideWR, loadSideWR), 8000);
  loadSideWR(); // bij het starten alvast nieuwe games uit de client bewaren
  migrate();
  renderOpts();
  // eerste keer: de champions waarvoor je al presets hebt worden je favorieten
  if (!Array.isArray(settings.favorites)) { settings.favorites = [...new Set(presets.map(keyOf).filter(Boolean))]; saveSettings(); }
  selChamp = champKeys().find((k) => k) ?? '';
  selId = firstOf(selChamp)?.id ?? null;
  renderAll();
  api.onStatsProgress((p) => { statsMsg = `Games ophalen… ${p.done}/${p.total}`; const m = $('#statsMsg'); if (statsOpen && m) m.textContent = statsMsg; });
  checkPatch();
  setInterval(pollLive, 2000);
  api.onLiveScreenState((on) => setLsBtn(on));
  // bestaande gebruiker (heeft al presets of een sleutel): geen wizard; een nieuwe gebruiker krijgt hem één keer te zien
  if (!settings.setupDone && (presets.length || settings.riotKey)) { settings.setupDone = true; saveSettings(); }
  if (!settings.setupDone) showWizard();
  api.onOverlayState(setOvBtn); // sneltoets Ctrl+Alt+O werkt de knop bij
  try { $('#follow').checked =localStorage.getItem('follow') !== '0'; } catch {}
  $('#follow').addEventListener('change', (e) => { try { localStorage.setItem('follow', e.target.checked ? '1' : '0'); } catch {} });
  try { $('#auto').checked = localStorage.getItem('auto') !== '0'; } catch {}
  $('#auto').addEventListener('change', (e) => { try { localStorage.setItem('auto', e.target.checked ? '1' : '0'); } catch {} });
  try { $('#rec').checked = localStorage.getItem('rec') !== '0'; } catch {}
  $('#rec').addEventListener('change', (e) => { try { localStorage.setItem('rec', e.target.checked ? '1' : '0'); } catch {} });
  setInterval(pollChampSelect, 2000);
})();

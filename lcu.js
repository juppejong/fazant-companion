// Verbinding met de lokale League Client API (LCU). Geen Electron-afhankelijkheden, dus los testbaar met node.
const https = require('https');
const fs = require('fs');
const { execFile } = require('child_process');

let creds = null;
let lastProcScan = 0;

const LOCKFILES = [
  'C:\\Riot Games\\League of Legends\\lockfile',
  'D:\\Riot Games\\League of Legends\\lockfile',
  'E:\\Riot Games\\League of Legends\\lockfile',
  'C:\\Program Files\\Riot Games\\League of Legends\\lockfile',
  'C:\\Program Files (x86)\\Riot Games\\League of Legends\\lockfile',
];

function fromLockfile() {
  for (const f of LOCKFILES) {
    try {
      const [, , port, password] = fs.readFileSync(f, 'utf8').trim().split(':');
      if (port && password) return { port: Number(port), password };
    } catch {}
  }
  return null;
}

function fromProcess() {
  // Fallback voor een afwijkende installatiemap; maximaal 1x per 20 sec omdat PowerShell traag is.
  if (Date.now() - lastProcScan < 20000) return Promise.resolve(null);
  lastProcScan = Date.now();
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-Command', "(Get-CimInstance Win32_Process -Filter \"name='LeagueClientUx.exe'\" | Select-Object -First 1).CommandLine"],
      { windowsHide: true, timeout: 8000 },
      (err, out) => {
        if (err) return resolve(null);
        const port = /--app-port=(\d+)/.exec(out);
        const token = /--remoting-auth-token=([\w-]+)/.exec(out);
        resolve(port && token ? { port: Number(port[1]), password: token[1] } : null);
      }
    );
  });
}

async function findCreds() {
  return fromLockfile() || (await fromProcess());
}

function raw(c, method, endpoint, body) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const req = https.request(
      {
        host: '127.0.0.1',
        port: c.port,
        path: endpoint,
        method,
        rejectUnauthorized: false, // de client gebruikt een eigen zelfgetekend certificaat
        headers: {
          Authorization: 'Basic ' + Buffer.from('riot:' + c.password).toString('base64'),
          Accept: 'application/json',
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
        },
        timeout: 6000,
      },
      (res) => {
        let text = '';
        res.on('data', (d) => (text += d));
        res.on('end', () => {
          let data = text;
          try { data = text ? JSON.parse(text) : null; } catch {}
          resolve({ status: res.statusCode, data });
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

const NOT_FOUND = 'League-client niet gevonden. Start de client en probeer opnieuw.';

async function lcu(method, endpoint, body) {
  if (!creds) creds = await findCreds();
  if (!creds) throw new Error(NOT_FOUND);
  try {
    return await raw(creds, method, endpoint, body);
  } catch {
    creds = await findCreds();
    if (!creds) throw new Error(NOT_FOUND);
    return raw(creds, method, endpoint, body);
  }
}

let regionCache = '';
async function getStatus() {
  try {
    const r = await lcu('GET', '/lol-summoner/v1/current-summoner');
    if (r.status === 200 && r.data) {
      if (!regionCache) {
        const reg = await lcu('GET', '/riotclient/region-locale');
        if (reg.status === 200 && reg.data) regionCache = String(reg.data.region || '').toUpperCase();
      }
      return { connected: true, name: r.data.gameName || r.data.displayName || 'Onbekend', tag: r.data.tagLine || '', region: regionCache };
    }
    return { connected: false, name: '' };
  } catch {
    creds = null;
    return { connected: false, name: '' };
  }
}

function fail(what, r) {
  const detail = r && r.data && r.data.message ? r.data.message : `HTTP ${r && r.status}`;
  return new Error(`${what} mislukt: ${detail}`);
}

// Zet de preset in één vaste runepagina ("LPM: ...") zodat je andere pagina's nooit overschreven worden.
// Geeft { needPage: [...] } terug als er geen vrije pagina is en de gebruiker er eerst één moet kiezen.
async function applyRunes(preset, rp, pageId) {
  const body = {
    name: `FC: ${preset.name}`.slice(0, 25),
    primaryStyleId: rp.primaryStyleId,
    subStyleId: rp.subStyleId,
    selectedPerkIds: rp.selectedPerkIds,
    current: true,
  };
  const list = await lcu('GET', '/lol-perks/v1/pages');
  if (list.status !== 200) throw fail('Runepagina\'s ophalen', list);
  // 1) pagina die de gebruiker net gekozen heeft, 2) eerdere LPM-pagina, 3) nieuwe pagina als er plek is
  const chosen = pageId && list.data.find((p) => p.isEditable && String(p.id) === String(pageId));
  // Riot maakt bij het kiezen van een champion een tijdelijke aanbevolen pagina aan die in de client geselecteerd blijft. Schrijf daarom in die pagina,
  // dan is jouw preset ook echt de geselecteerde.
  const temp = list.data.find((p) => p.isTemporary && p.isEditable);
  const mine = chosen || temp || list.data.find((p) => p.isEditable && /^(FC|LPM)/.test(p.name)); // "LPM" = pagina van de oude naam van de app
  let r;
  if (mine) {
    r = await lcu('PUT', `/lol-perks/v1/pages/${mine.id}`, body);
  } else {
    r = await lcu('POST', '/lol-perks/v1/pages', body);
    if (r.status >= 400) {
      return { needPage: list.data.filter((p) => p.isEditable).map((p) => ({ id: p.id, name: p.name })) };
    }
  }
  if (r.status >= 400) throw fail('Runes toepassen', r);
  // oude app-pagina's opruimen zodat er maar één FC-pagina is (die je andere pagina's blijven ongemoeid)
  try {
    const used = r.data && r.data.id ? r.data.id : mine && mine.id;
    for (const p of list.data) {
      if (p.id !== used && p.isDeletable && /^(FC|LPM)/.test(p.name)) await lcu('DELETE', '/lol-perks/v1/pages/' + p.id);
    }
    if (used) await lcu('PUT', '/lol-perks/v1/currentpage', used);
  } catch {}
  return `Runes gezet in pagina "${body.name}".`;
}

function toItemSet(p) {
  const blocks = (p.items.blocks || [])
    .filter((b) => b.ids.length)
    .map((b) => ({ type: b.name || 'Items', items: b.ids.map((id) => ({ id: String(id), count: 1 })) }));
  return {
    associatedChampions: p.championKey ? [Number(p.championKey)] : [],
    associatedMaps: [],
    blocks,
    map: 'any',
    mode: 'any',
    preferredItemSlots: [],
    sortrank: 0,
    startedFrom: 'blank',
    title: `${p.champion ? p.champion + ' - ' : ''}${p.name}`,
    type: 'custom',
    uid: `lpm-${p.id}`,
  };
}

// Synchroniseert alle presets met items naar de client. Sets die niet van deze app zijn blijven ongemoeid.
// cleanFor: { championKey, backupDir } = verwijder ook andere (niet-app) item sets van deze champion, met een back-up. Sets voor "alle champions" blijven staan.
async function syncItemSets(presets, cleanFor) {
  const me = await lcu('GET', '/lol-summoner/v1/current-summoner');
  if (me.status !== 200) throw fail('Summoner ophalen', me);
  const path = `/lol-item-sets/v1/item-sets/${me.data.summonerId}/sets`;
  const cur = await lcu('GET', path);
  if (cur.status !== 200) throw fail('Item sets ophalen', cur);
  let keep = (cur.data.itemSets || []).filter((s) => !String(s.uid).startsWith('lpm-'));
  const mine = presets.filter((p) => p.items && p.items.blocks.some((b) => b.ids.length)).map(toItemSet);

  // andere sets voor dezelfde champion kunnen vóór de onze in de winkel staan
  const champId = mine.length && mine[0].associatedChampions[0];
  const foreign = champId ? keep.filter((s) => (s.associatedChampions || []).includes(champId)) : [];
  let removed = 0;
  if (cleanFor && cleanFor.championKey && foreign.length) {
    if (cleanFor.backupDir) { // eerst een back-up, zodat niets echt kwijt is
      fs.mkdirSync(cleanFor.backupDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
      fs.writeFileSync(`${cleanFor.backupDir}/itemsets-${stamp}.json`, JSON.stringify({ removedAt: new Date().toISOString(), itemSets: foreign }, null, 2));
    }
    const drop = new Set(foreign.map((s) => s.uid));
    keep = keep.filter((s) => !drop.has(s.uid));
    removed = foreign.length;
  }

  const r = await lcu('PUT', path, { accountId: me.data.accountId, itemSets: [...keep, ...mine], timestamp: Date.now() });
  if (r.status >= 400) throw fail('Item sets opslaan', r);
  let msg = `${mine.length} item set(s) gesynchroniseerd.`;
  if (removed) msg += ` ${removed} andere item set(s) voor deze champion verwijderd (back-up bewaard).`;
  else if (foreign.length) msg += ` ℹ Je hebt nog ${foreign.length} andere item set(s) voor deze champion; die kunnen vóór de onze staan. Zet "Andere item sets opruimen" aan bij Opties.`;
  return msg;
}

// Reserve zonder eigen preset: de aanbevolen runepagina van de client zelf (niet matchup-specifiek).
async function applyRecommended({ championId, position, name, pageId }) {
  let page = null;
  for (const pos of [position, 'none']) {
    if (!pos) continue;
    const r = await lcu('GET', `/lol-perks/v1/recommended-pages/champion/${championId}/position/${pos}/map/11`);
    if (r.status === 200 && Array.isArray(r.data) && r.data.length) { page = r.data[0]; break; }
  }
  if (!page || !page.perks || page.perks.length !== 9) {
    return { ok: false, messages: [], errors: ['Geen aanbevolen runes gevonden voor deze champion.'] };
  }
  const rp = {
    primaryStyleId: page.primaryPerkStyleId,
    subStyleId: page.secondaryPerkStyleId,
    selectedPerkIds: page.perks.map((p) => p.id),
  };
  try {
    const r = await applyRunes({ name }, rp, pageId);
    if (r.needPage) return { ok: false, needPage: r.needPage, messages: [], errors: [] };
    return { ok: true, messages: [r + ' (aanbevolen door de client)'], errors: [] };
  } catch (e) {
    return { ok: false, messages: [], errors: [e.message] };
  }
}

// Alle aanbevolen runepagina's die de client voor deze champion en positie kent (position: top/jungle/middle/bottom/utility).
async function getRecommendedPages(championId, position) {
  const r = await lcu('GET', `/lol-perks/v1/recommended-pages/champion/${championId}/position/${position}/map/11`);
  if (r.status !== 200 || !Array.isArray(r.data)) return [];
  return r.data.filter((p) => p.perks && p.perks.length === 9).map((p) => ({
    primaryStyleId: p.primaryPerkStyleId,
    subStyleId: p.secondaryPerkStyleId,
    perks: p.perks.map((x) => x.id),
    spells: p.summonerSpellIds || [],
    keystone: p.keystone && p.keystone.name,
    desc: p.keystone && p.keystone.recommendationDescriptor,
    attr: p.primaryRecommendationAttribute,
  }));
}

// Leest champ select uit: jouw champion/positie en wie de tegenstanders zijn (championId 0 = nog niet gekozen).
async function getChampSelect() {
  try {
    const r = await lcu('GET', '/lol-champ-select/v1/session');
    if (r.status !== 200 || !r.data || !r.data.myTeam) return { active: false };
    const me = r.data.myTeam.find((c) => c.cellId === r.data.localPlayerCellId) || {};
    return {
      active: true,
      myChampionId: me.championId || me.championPickIntent || 0,
      myPosition: String(me.assignedPosition || '').toLowerCase(),
      enemies: (r.data.theirTeam || []).map((c) => ({
        championId: c.championId || 0,
        position: String(c.assignedPosition || '').toLowerCase(),
      })),
    };
  } catch {
    return { active: false };
  }
}

// Summoner spells zetten kan alleen tijdens champ select; daarbuiten slaan we het stil over.
async function applySpells(spells) {
  const cs = await getChampSelect();
  if (!cs.active) return null;
  const [a, b] = spells;
  const r = await lcu('PATCH', '/lol-champ-select/v1/session/my-selection', { spell1Id: a, spell2Id: b });
  if (r.status >= 400) throw fail('Summoner spells zetten', r);
  return 'Summoner spells gezet.';
}

// Accepteert een gevonden match zodra de ready-check start.
async function autoAccept() {
  const r = await lcu('GET', '/lol-matchmaking/v1/ready-check');
  if (r.status === 200 && r.data && r.data.state === 'InProgress' && r.data.playerResponse === 'None') {
    await lcu('POST', '/lol-matchmaking/v1/ready-check/accept');
    return true;
  }
  return false;
}

// Live Client Data API van Riot: draait lokaal tijdens een game op poort 2999 (zonder wachtwoord).
function liveRaw() {
  return new Promise((resolve) => {
    const req = https.get(
      { host: '127.0.0.1', port: 2999, path: '/liveclientdata/allgamedata', rejectUnauthorized: false, timeout: 1500 },
      (res) => {
        let t = '';
        res.on('data', (d) => (t += d));
        res.on('end', () => { try { resolve(JSON.parse(t)); } catch { resolve(null); } });
      }
    );
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
  });
}

async function getLive() {
  const d = await liveRaw();
  if (!d || !d.activePlayer || !Array.isArray(d.allPlayers)) return null;
  const myId = d.activePlayer.riotId || d.activePlayer.summonerName;
  const players = d.allPlayers.map((p) => ({
    champion: p.championName,
    team: p.team,
    position: String(p.position || '').toLowerCase(),
    level: p.level,
    isMe: (p.riotId || p.summonerName) === myId,
    items: (p.items || []).map((i) => i.itemID),
    isDead: !!p.isDead,
    respawn: p.respawnTimer || 0,
    name: p.riotId || p.summonerName || '',
    names: [p.riotId, p.riotIdGameName, p.summonerName].filter(Boolean),
    cs: p.scores ? p.scores.creepScore || 0 : 0,
    k: p.scores ? p.scores.kills || 0 : 0, d: p.scores ? p.scores.deaths || 0 : 0, a: p.scores ? p.scores.assists || 0 : 0,
    ward: p.scores ? Math.round(p.scores.wardScore || 0) : 0,
  }));
  const me = players.find((p) => p.isMe) || null;
  return {
    time: d.gameData ? d.gameData.gameTime : 0,
    mode: d.gameData ? d.gameData.gameMode : '',
    gold: Math.floor(d.activePlayer.currentGold || 0),
    level: d.activePlayer.level || (me ? me.level : 0),
    myName: myId,
    myNames: [d.activePlayer.riotId, d.activePlayer.riotIdGameName, d.activePlayer.summonerName].filter(Boolean),
    // gebeurtenissen (kills, einde game) voor het rapport na de game
    events: (d.events && Array.isArray(d.events.Events) ? d.events.Events : []).map((e) => ({ id: e.EventID, n: e.EventName, t: e.EventTime, killer: e.KillerName, victim: e.VictimName, assisters: e.Assisters || [], result: e.Result, dragon: e.DragonType, stolen: e.Stolen === 'True' || e.Stolen === true })),
    me,
    players,
  };
}

async function apply({ preset, runePayload, presets, pageId, onlyThis, spells, cleanSets, backupDir }) {
  const messages = [];
  const errors = [];
  if (runePayload) {
    try {
      const r = await applyRunes(preset, runePayload, pageId);
      if (r.needPage) return { ok: false, needPage: r.needPage, messages: [], errors: [] }; // nog niets aangepast
      messages.push(r);
    } catch (e) { errors.push(e.message); }
  } else {
    errors.push('Runes zijn nog niet compleet, die zijn overgeslagen.');
  }
  // Automatisch: alleen de passende set in de client, zodat je in de game direct de juiste ziet.
  try { messages.push(await syncItemSets(onlyThis ? [preset] : presets, cleanSets ? { championKey: preset.championKey, backupDir } : null)); } catch (e) { errors.push(e.message); }
  if (spells && spells.length === 2 && spells[0] && spells[1]) {
    try { const m = await applySpells(spells); if (m) messages.push(m); } catch (e) { errors.push(e.message); }
  }
  return { ok: errors.length === 0, messages, errors };
}

module.exports = { getStatus, getChampSelect, apply, applyRecommended, autoAccept, getLive, getRecommendedPages, request: (...a) => lcu(...a) };

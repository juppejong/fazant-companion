// Eigen statistieken via de officiële Riot Match-V5 API. Alles blijft lokaal; de API-sleutel gaat alleen naar Riot zelf.
const fs = require('fs');
const path = require('path');
const lcu = require('./lcu');

// client-regio -> platform + regionale routering voor Match-V5
const REGIONS = {
  EUW: ['euw1', 'europe'], EUNE: ['eun1', 'europe'], TR: ['tr1', 'europe'], RU: ['ru', 'europe'], ME1: ['me1', 'europe'],
  NA: ['na1', 'americas'], BR: ['br1', 'americas'], LAN: ['la1', 'americas'], LAS: ['la2', 'americas'],
  KR: ['kr', 'asia'], JP: ['jp1', 'asia'],
  OCE: ['oc1', 'sea'], PH2: ['ph2', 'sea'], SG2: ['sg2', 'sea'], TH2: ['th2', 'sea'], TW2: ['tw2', 'sea'], VN2: ['vn2', 'sea'],
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function riot(url, key) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(url, { headers: { 'X-Riot-Token': key } });
    if (r.status === 429) { // rate limit: wacht zo lang als Riot vraagt
      await sleep((Number(r.headers.get('retry-after')) || 5) * 1000 + 500);
      continue;
    }
    if (r.status === 401 || r.status === 403) throw new Error('API-sleutel ongeldig of verlopen (een persoonlijke sleutel geldt 24 uur).');
    if (!r.ok) throw new Error(`Riot API gaf ${r.status}`);
    return r.json();
  }
  throw new Error('Riot API is te druk, probeer het later opnieuw.');
}

// Houdt per game alleen over wat de app nodig heeft.
function reduce(m, puuid) {
  const info = m.info;
  const me = info.participants.find((p) => p.puuid === puuid);
  if (!me) return null;
  const opp = me.teamPosition
    ? info.participants.find((x) => x.teamId !== me.teamId && x.teamPosition === me.teamPosition)
    : null;
  const styles = (me.perks && me.perks.styles) || [];
  const team = info.participants.filter((x) => x.teamId === me.teamId);
  const teamKills = team.reduce((a, x) => a + (x.kills || 0), 0);
  const ch = me.challenges || {};
  return {
    v: 2, // schema-versie: oudere opgeslagen games worden bij het verversen opnieuw opgehaald
    cs: (me.totalMinionsKilled || 0) + (me.neutralMinionsKilled || 0),
    cs10: (ch.laneMinionsFirst10Minutes || 0) + (ch.jungleCsBefore10Minutes || 0),
    dmg: me.totalDamageDealtToChampions || 0,
    gold: me.goldEarned || 0,
    vision: me.visionScore || 0,
    kp: teamKills ? ((me.kills || 0) + (me.assists || 0)) / teamKills : 0,
    soloKills: ch.soloKills || 0,
    perks: { primary: styles[0] && styles[0].style, sub: styles[1] && styles[1].style, selected: styles.flatMap((s) => s.selections.map((x) => x.perk)) },
    id: m.metadata.matchId,
    ts: info.gameCreation,
    dur: info.gameDuration,
    queue: info.queueId,
    win: !!me.win,
    champId: me.championId,
    champName: me.championName,
    role: me.teamPosition || '',
    k: me.kills, d: me.deaths, a: me.assists,
    opp: opp ? opp.championId : 0,
    oppName: opp ? opp.championName : '',
    items: [me.item0, me.item1, me.item2, me.item3, me.item4, me.item5, me.item6].filter(Boolean),
    spells: [me.summoner1Id, me.summoner2Id],
    keystone: styles[0] && styles[0].selections[0] ? styles[0].selections[0].perk : 0,
  };
}

async function refresh({ key, count, file, riotId, region: manualRegion }, onProgress) {
  if (!key) throw new Error('Vul eerst je Riot API-sleutel in bij Opties.');
  let cache = { matches: {} };
  try { cache = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  cache.matches ||= {};

  // Account en regio komen uit de League-client en worden onthouden, zodat verversen daarna ook werkt als de client uit staat.
  let name = null, tag = null, region = '';
  // 1) Riot ID dat je zelf hebt ingevuld bij Opties (handig als de client dicht is), 2) de actieve client, 3) wat eerder onthouden is
  if (riotId && riotId.includes('#')) {
    const i = riotId.lastIndexOf('#');
    name = riotId.slice(0, i).trim(); tag = riotId.slice(i + 1).trim();
    region = String(manualRegion || '').toUpperCase();
  }
  if (!name || !region) {
    try {
      const me = await lcu.request('GET', '/lol-summoner/v1/current-summoner');
      const reg = await lcu.request('GET', '/riotclient/region-locale');
      if (me.status === 200 && me.data && reg.status === 200 && reg.data) {
        if (!name && me.data.gameName && me.data.tagLine) { name = me.data.gameName; tag = me.data.tagLine; }
        if (!region) region = String(reg.data.region || '').toUpperCase();
      }
    } catch {}
  }
  if ((!name || !region) && cache.identity && cache.identity.name) {
    name = name || cache.identity.name; tag = tag || cache.identity.tag; region = region || cache.identity.region;
  }
  if (!name || !tag) throw new Error('Vul je Riot ID (bijvoorbeeld Naam#EUW) in bij Opties, of open de League-client één keer.');
  if (!region) throw new Error('Kies je regio bij Opties, of open de League-client één keer.');
  cache.identity = { name, tag, region };
  const [, regional] = REGIONS[region] || [];
  if (!regional) throw new Error(`Onbekende regio "${region}".`);
  // De puuid uit de client werkt niet bij de Riot API (die versleutelt hem per sleutel); daarom zoeken we hem op via je Riot ID.
  const acc = await riot(`https://${regional}.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`, key);
  const me = { data: { puuid: acc.puuid } };

  const n = Math.min(Math.max(Number(count) || 20, 1), 100);
  const ids = await riot(`https://${regional}.api.riotgames.com/lol/match/v5/matches/by-puuid/${me.data.puuid}/ids?start=0&count=${n}`, key);
  // nieuwe games, plus oudere opgeslagen games waar de nieuwe velden nog ontbreken
  // (games die uit de client komen worden hier ook rijker gemaakt: tegenstander, kill participation)
  const todo = ids.filter((id) => !cache.matches[id] || !(cache.matches[id].v >= 2) || cache.matches[id].src === 'client');
  let done = 0;
  for (const id of todo) {
    onProgress && onProgress({ done, total: todo.length });
    const m = await riot(`https://${regional}.api.riotgames.com/lol/match/v5/matches/${id}`, key);
    const r = reduce(m, me.data.puuid);
    if (r) cache.matches[id] = r;
    done++;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(cache)); // na elke game opslaan, zodat een onderbreking niets kost
    await sleep(1300); // blijft ruim onder de limiet van een persoonlijke sleutel
  }
  onProgress && onProgress({ done, total: todo.length });
  return { added: done, total: Object.keys(cache.matches).length };
}

// ---------- games uit de League-client zelf (geen API-sleutel nodig) ----------
// De client bewaart alleen jouw eigen deelnemer per game (geen tegenstanders, geen teamkills); die vullen we aan
// met de lane-tegenstander die de app tijdens de game zelf heeft gezien (`livelog`).
function roleFromTimeline(t) {
  const lane = String((t && t.lane) || '').toUpperCase(), role = String((t && t.role) || '').toUpperCase();
  if (role === 'SUPPORT') return 'UTILITY';
  if (lane === 'TOP' || lane === 'JUNGLE') return lane;
  if (lane === 'MIDDLE' || lane === 'MID') return 'MIDDLE';
  if (lane === 'BOTTOM') return 'BOTTOM';
  if (lane === 'NONE' && (role === 'CARRY' || role === 'DUO_CARRY')) return 'BOTTOM';
  return '';
}

async function collectFromClient({ file, livelog }) {
  const me = await lcu.request('GET', '/lol-summoner/v1/current-summoner');
  if (me.status !== 200 || !me.data) throw new Error('Open de League-client om je games op te halen.');
  const r = await lcu.request('GET', '/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=100');
  const games = r.status === 200 && r.data && r.data.games ? r.data.games.games || [] : [];

  let cache = { matches: {} };
  try { cache = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  cache.matches ||= {};

  let added = 0;
  for (const g of games) {
    const id = `${g.platformId}_${g.gameId}`;
    if (cache.matches[id]) continue; // al bekend (soms al uit de Riot API, die rijker is)
    const idn = (g.participantIdentities || []).find((i) => i.player && (i.player.puuid === me.data.puuid || i.player.summonerId === me.data.summonerId));
    const p = (idn && g.participants.find((q) => q.participantId === idn.participantId)) || g.participants[0];
    if (!p || !p.stats) continue;
    const s = p.stats;
    cache.matches[id] = {
      v: 2, src: 'client', id, ts: g.gameCreation, dur: g.gameDuration, queue: g.queueId, win: !!s.win,
      champId: p.championId, champName: '', role: roleFromTimeline(p.timeline),
      k: s.kills || 0, d: s.deaths || 0, a: s.assists || 0,
      opp: 0, oppName: '',
      items: [s.item0, s.item1, s.item2, s.item3, s.item4, s.item5, s.item6].filter(Boolean),
      spells: [p.spell1Id, p.spell2Id], keystone: s.perk0 || 0,
      cs: (s.totalMinionsKilled || 0) + (s.neutralMinionsKilled || 0), cs10: 0,
      dmg: s.totalDamageDealtToChampions || 0, gold: s.goldEarned || 0, vision: s.visionScore || 0,
      kp: null, soloKills: 0, // niet beschikbaar zonder de andere deelnemers
      perks: { primary: s.perkPrimaryStyle, sub: s.perkSubStyle, selected: [s.perk0, s.perk1, s.perk2, s.perk3, s.perk4, s.perk5].filter(Boolean) },
    };
    added++;
  }

  // tegenstander aanvullen uit wat de app tijdens de game heeft gezien
  let enriched = 0;
  for (const m of Object.values(cache.matches)) {
    if (m.opp || !Array.isArray(livelog)) continue;
    const end = m.ts + (m.dur > 20000 ? m.dur : m.dur * 1000);
    const hit = livelog.find((l) => l.oppKey && l.champKey === String(m.champId) && Math.abs(l.ts - end) < 15 * 60000);
    if (hit) { m.opp = Number(hit.oppKey); enriched++; }
  }

  if (added || enriched) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(cache));
  }
  return { added, enriched, total: Object.keys(cache.matches).length, seen: games.length };
}

module.exports = { refresh, collectFromClient };

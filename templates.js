// Startpakketten per type champion. Alles is een algemene richtlijn op basis van het type (tags uit Data Dragon),
// geen statistiek; bedoeld als startpunt dat je zelf aanpast.
(function () {
  // Runesets: [hoofdboom, tweede boom, hoofdrunes (4), tweede runes (2), shards (3)]
  const RU = {
    lt:       { primaryStyleId: 8000, subStyleId: 8100, primary: [8008, 9111, 9104, 8014], secondary: [8139, 8106], shards: [5005, 5008, 5011] },
    ffRes:    { primaryStyleId: 8000, subStyleId: 8400, primary: [8021, 9111, 9104, 8014], secondary: [8473, 8242], shards: [5008, 5001, 5011] },
    ffPoke:   { primaryStyleId: 8000, subStyleId: 8400, primary: [8021, 9111, 9104, 8014], secondary: [8444, 8242], shards: [5008, 5001, 5011] },
    mageStd:  { primaryStyleId: 8100, subStyleId: 8200, primary: [8112, 8139, 8140, 8106], secondary: [8226, 8236], shards: [5008, 5008, 5011] },
    mageSafe: { primaryStyleId: 8200, subStyleId: 8400, primary: [8229, 8226, 8210, 8236], secondary: [8444, 8242], shards: [5008, 5001, 5011] },
    supStd:   { primaryStyleId: 8200, subStyleId: 8400, primary: [8214, 8226, 8210, 8236], secondary: [8429, 8451], shards: [5008, 5008, 5011] },
    supSafe:  { primaryStyleId: 8400, subStyleId: 8200, primary: [8465, 8463, 8444, 8453], secondary: [8226, 8236], shards: [5008, 5001, 5011] },
    brStd:    { primaryStyleId: 8000, subStyleId: 8400, primary: [8010, 9111, 9103, 8299], secondary: [8444, 8451], shards: [5008, 5001, 5011] },
    brSafe:   { primaryStyleId: 8400, subStyleId: 8000, primary: [8437, 8446, 8473, 8451], secondary: [9111, 8299], shards: [5008, 5001, 5011] },
    asStd:    { primaryStyleId: 8100, subStyleId: 8000, primary: [8112, 8139, 8140, 8106], secondary: [9111, 8014], shards: [5008, 5008, 5011] },
    asSafe:   { primaryStyleId: 8100, subStyleId: 8000, primary: [8112, 8139, 8140, 8106], secondary: [9111, 8014], shards: [5008, 5001, 5011] },
    tkEngage: { primaryStyleId: 8400, subStyleId: 8000, primary: [8439, 8446, 8473, 8451], secondary: [9111, 8299], shards: [5008, 5001, 5011] },
  };

  // Per type: situatie -> [runes, boots, core, situational]
  const SETS = {
    marksman: {
      standaard: ['lt', 3006, [6672, 3085, 3031], [3046, 3072, 3033, 3036, 3026, 3156]],
      burst: ['ffRes', 3006, [6673, 3031, 3026], [3156, 3139, 3814, 3111]],
      tanks: ['lt', 3006, [6672, 3036, 3031], [3071, 3033, 3026, 3156]],
      poke: ['ffPoke', 3006, [6673, 3031, 3046], [3026, 3139, 3156]],
      healing: ['lt', 3006, [3123, 6672, 3033, 3031], [3036, 3026, 3156]],
    },
    mage: {
      standaard: ['mageStd', 3020, [6655, 4645, 3089], [3135, 3157, 3102, 3165]],
      burst: ['mageSafe', 3111, [3157, 4645, 3089], [3102, 3157, 3135, 2504]],
      tanks: ['mageStd', 3020, [6655, 3135, 4645], [3089, 3157, 3102]],
      poke: ['mageSafe', 3020, [3003, 4645, 3089], [3157, 3102, 3135]],
      healing: ['mageStd', 3020, [6655, 3165, 3089], [3135, 3157, 4645]],
    },
    supAP: {
      standaard: ['supStd', 3158, [6617, 3504, 4005], [3107, 3222, 6616, 3157, 4645]],
      burst: ['supSafe', 3111, [6617, 3107, 3222], [3157, 3102, 6616]],
      tanks: ['supStd', 3020, [4005, 6655, 3135], [4645, 3089, 3157]],
      poke: ['supStd', 3158, [6617, 6616, 3504], [3107, 3222, 4005]],
      healing: ['supStd', 3158, [6617, 3165, 4005], [3504, 3107, 3222]],
    },
    bruiser: {
      standaard: ['brStd', 3047, [3748, 3053, 3071], [6333, 3065, 3075, 3143, 6694]],
      burst: ['brSafe', 3111, [3068, 3748, 3065], [3075, 3143, 3053]],
      tanks: ['brStd', 3047, [3748, 3071, 6694], [3036, 3053, 6333]],
      poke: ['brSafe', 3111, [3053, 3748, 3065], [3068, 3075, 6333]],
      healing: ['brStd', 3047, [3123, 3071, 3748], [3033, 3053, 6333]],
    },
    assassinAD: {
      standaard: ['asStd', 3158, [6699, 3142, 3814], [6694, 3156, 3026, 3139, 3036]],
      burst: ['asSafe', 3047, [3142, 3814, 3026], [3156, 3139, 6694]],
      tanks: ['asStd', 3158, [6699, 6694, 3142], [3036, 3071, 3026]],
      poke: ['asSafe', 3158, [6699, 3142, 3814], [3026, 3139, 3156]],
      healing: ['asStd', 3158, [3123, 6699, 3033], [3142, 3036, 3026]],
    },
    tank: {
      standaard: ['tkEngage', 3047, [3068, 3083, 3075], [3143, 3110, 3065, 2504]],
      burst: ['brSafe', 3047, [3075, 3143, 3110], [2504, 3065, 3068]],
      tanks: ['tkEngage', 3047, [3068, 3071, 3075], [3083, 3143, 3110]],
      poke: ['brSafe', 3111, [2504, 3065, 3068], [3075, 3143, 3110]],
      healing: ['tkEngage', 3047, [3075, 3068, 3083], [3143, 3110, 3065]],
    },
  };

  const TITLE = { standaard: 'Standaard', burst: 'Vs burst / assassins', tanks: 'Vs veel tanks', poke: 'Vs poke / ranged', healing: 'Vs veel healing' };
  const KIND_LABEL = {
    marksman: 'Marksman (AD carry)', mage: 'Mage (AP)', supAP: 'Enchanter / support (AP)',
    bruiser: 'Bruiser (AD)', assassinAD: 'Assassin (AD)', tank: 'Tank',
  };

  // Bepaalt het type op basis van de eerste tag van de champion en of zijn kit meer magic of attack is.
  function classify(c) {
    const t = c.tags || [], p = t[0];
    const ap = (c.info && c.info.magic || 0) > (c.info && c.info.attack || 0);
    if (p === 'Marksman') return 'marksman';
    if (p === 'Support') return t.includes('Tank') || t.includes('Fighter') ? 'tank' : 'supAP';
    if (p === 'Tank') return 'tank';
    if (p === 'Mage') return 'mage';
    if (p === 'Assassin') return ap ? 'mage' : 'assassinAD';
    if (p === 'Fighter') return ap ? 'mage' : 'bruiser';
    return 'bruiser';
  }

  function defaultRole(c) {
    const kind = classify(c), t = c.tags || [];
    if (t[0] === 'Support' || (kind === 'tank' && t.includes('Support'))) return 'Support';
    return { marksman: 'ADC', mage: 'Mid', supAP: 'Support', assassinAD: 'Mid', bruiser: 'Top', tank: 'Top' }[kind];
  }

  function startItems(kind, role) {
    if (role === 'Support') return [3865, 2003];
    if (role === 'Jungle') return [1101, 2031];
    if (kind === 'mage' || kind === 'supAP') return [1056, 2031];
    if (kind === 'tank') return [1054, 2031];
    return [1055, 2031];
  }

  const SHARD_OPTS = [[5008, 5005, 5007], [5008, 5010, 5001], [5011, 5013, 5001]];

  // Zet een aanbevolen pagina uit de League-client om naar onze runestructuur.
  // Geeft null terug als iets niet klopt met de huidige patch (dan vallen we terug op het sjabloon).
  function fromRiot(page, D) {
    const pri = D.runes.find((s) => s.id === page.primaryStyleId), sub = D.runes.find((s) => s.id === page.subStyleId);
    if (!pri || !sub || !page.perks || page.perks.length !== 9) return null;
    const primary = page.perks.slice(0, 4), secondary = page.perks.slice(4, 6), shards = page.perks.slice(6, 9);
    if (!primary.every((id, i) => pri.slots[i].runes.some((r) => r.id === id))) return null;
    const rows = secondary.map((id) => sub.slots.findIndex((s) => s.runes.some((r) => r.id === id)));
    if (rows.some((r) => r < 1) || rows[0] === rows[1]) return null;
    if (!shards.every((id, i) => SHARD_OPTS[i].includes(id))) return null;
    const spells = (page.spells || []).filter((id) => (D.spells || []).some((s) => s.id === id));
    return {
      runes: { primaryStyleId: page.primaryStyleId, subStyleId: page.subStyleId, primary, secondary, shards },
      spells: spells.length === 2 ? spells : null,
      name: page.keystone || '', desc: page.desc || '', attr: page.attr || '',
    };
  }

  // Maakt de presets voor één champion: standaard + 4 situaties (+ tot 2 alternatieven van Riot).
  // Met `rec` (aanbevolen pagina's uit de client) zijn runes en summoner spells champion-specifiek; items blijven op type gebaseerd.
  // Items die niet meer in de patch bestaan worden weggelaten.
  function buildPack(c, role, D, uid, rec) {
    const kind = classify(c);
    const have = new Set(D.items.map((i) => i.id));
    const keep = (ids) => ids.filter((id) => have.has(String(id))).map(String);
    const pages = (rec || []).map((p) => fromRiot(p, D)).filter(Boolean);
    const base = pages[0] || null;
    const defensive = pages.find((p) => /defens|sustain/i.test(p.desc) || p.attr === 'kDurability');
    const pick = (k) => (!base ? null : k === 'burst' ? defensive || pages[1] || base : k === 'poke' ? pages[1] || base : base);
    const copy = (x) => JSON.parse(JSON.stringify(x));
    const items = (k, boots, core, sit) => ({
      blocks: [
        ['Start', k === 'poke' && kind === 'marksman' ? [1054, 2031] : startItems(kind, role)],
        ['Boots', [boots]], ['Core', core], ['Situational', sit],
      ].map(([name, ids]) => ({ name, ids: keep(ids) })),
    });
    const mk = (k, title, runes, spells, it) => ({
      id: uid(), name: `${c.name} ${role} - ${title}`, champion: c.name, championKey: c.key, vsChampion: '', vsKey: '', role,
      runes: copy(runes), items: it, ...(spells ? { spells } : {}),
    });
    const pack = Object.entries(SETS[kind]).map(([k, [r, boots, core, sit]]) => {
      const p = pick(k);
      return mk(k, TITLE[k], p ? p.runes : RU[r], p ? p.spells || (base && base.spells) : null, items(k, boots, core, sit));
    });
    // alternatieve Riot-pagina's met andere runes dan de standaard, met de items van "Standaard"
    const [, boots0, core0, sit0] = SETS[kind].standaard;
    const seen = new Set(pages.filter((p) => p === base || p === pick('burst') || p === pick('poke')).map((p) => JSON.stringify(p.runes)));
    for (const p of pages.slice(1)) {
      const sig = JSON.stringify(p.runes);
      if (seen.has(sig) || pack.length >= 7) continue;
      seen.add(sig);
      pack.push(mk('alt', `Alt: ${p.name}${p.desc ? ' (' + p.desc + ')' : ''}`, p.runes, p.spells || (base && base.spells), items('standaard', boots0, core0, sit0)));
    }
    pack.riot = !!base;
    return pack;
  }

  const api = { classify, defaultRole, buildPack, KIND_LABEL, RU };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.LPMT = api;
})();

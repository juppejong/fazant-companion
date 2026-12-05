const { app, BrowserWindow, ipcMain, globalShortcut, Tray, Menu, nativeImage, shell, dialog, screen } = require('electron');
const path = require('path');
const fs = require('fs');

// Vaste datamap, ook in de geïnstalleerde versie: zo blijven presets en instellingen bewaard bij een update of herinstallatie.
// (LPM_USERDATA bestaat alleen in de ontwikkelversie en laat tests een eigen, aparte map gebruiken.)
app.setPath('userData', (!app.isPackaged && process.env.LPM_USERDATA) || path.join(app.getPath('appData'), 'lol-preset-manager'));

const lcu = require('./lcu');
const stats = require('./stats');

// Maar één exemplaar tegelijk (anders zou je twee keer dezelfde client aansturen). Een tweede start opent het bestaande venster.
const gotLock = process.env.LPM_PROBE ? true : app.requestSingleInstanceLock();
if (!gotLock) app.exit(0);
const startHidden = process.argv.includes('--hidden'); // gebruikt bij automatisch starten met Windows
let quitting = false, tray = null;

const userFile = (name) => path.join(app.getPath('userData'), name);
const presetsFile = () => userFile('presets.json');
const cacheDir = () => path.join(app.getPath('userData'), 'cache');

async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.json();
}

// Data Dragon: champions (met tags), items, runes en summoner spells. Per patch gecachet zodat de app ook offline werkt.
// "-v2" omdat deze versie extra velden bewaart (tags, spells); oudere cachebestanden blijven staan voor de patchvergelijking.
async function loadData() {
  fs.mkdirSync(cacheDir(), { recursive: true });
  let version = null;
  try { version = (await getJson('https://ddragon.leagueoflegends.com/api/versions.json'))[0]; } catch {}

  if (version) {
    const file = path.join(cacheDir(), `data-${version}-v4.json`);
    if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
    const base = `https://ddragon.leagueoflegends.com/cdn/${version}/data/en_US/`;
    const [champ, item, runes, summ] = await Promise.all([
      getJson(base + 'champion.json'),
      getJson(base + 'item.json'),
      getJson(base + 'runesReforged.json'),
      getJson(base + 'summoner.json'),
    ]);
    const data = {
      version,
      champions: Object.values(champ.data)
        .map((c) => ({ id: c.id, key: c.key, name: c.name, tags: c.tags || [], info: c.info || {} }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      items: Object.entries(item.data)
        .filter(([, i]) => i.maps && i.maps['11'] && i.gold && i.gold.purchasable && i.inStore !== false && !i.requiredChampion && !i.requiredBuffCurrencyName)
        .map(([id, i]) => ({ id, name: i.name, total: i.gold.total, base: i.gold.base, from: i.from || [], hasInto: !!(i.into && i.into.length), tags: i.tags || [], plain: i.plaintext || '', desc: i.description || '', active: /<active>/i.test(i.description || '') }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      runes,
      spells: Object.values(summ.data)
        .filter((s) => (s.modes || []).includes('CLASSIC'))
        .map((s) => ({ id: Number(s.key), name: s.name, img: s.image.full })),
    };
    fs.writeFileSync(file, JSON.stringify(data));
    return data;
  }

  const cached = fs.readdirSync(cacheDir()).filter((f) => /^data-.*\.json$/.test(f))
    .map((f) => ({ f, t: fs.statSync(path.join(cacheDir(), f)).mtimeMs })).sort((a, b) => b.t - a.t);
  if (cached.length) return JSON.parse(fs.readFileSync(path.join(cacheDir(), cached[0].f), 'utf8'));
  throw new Error('Geen internetverbinding en nog geen opgeslagen data.');
}

// Voor de patch-waarschuwing: items van de vorige opgeslagen patch.
function previousItems(currentVersion) {
  try {
    const files = fs.readdirSync(cacheDir()).filter((f) => /^data-.*\.json$/.test(f))
      .map((f) => ({ f, t: fs.statSync(path.join(cacheDir(), f)).mtimeMs })).sort((a, b) => b.t - a.t);
    for (const { f } of files) {
      const d = JSON.parse(fs.readFileSync(path.join(cacheDir(), f), 'utf8'));
      if (d.version !== currentVersion) return { version: d.version, items: d.items.map((i) => ({ id: i.id, name: i.name, total: i.total })) };
    }
  } catch {}
  return null;
}

ipcMain.handle('data:load', async () => {
  try { return { ok: true, data: await loadData() }; } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('data:previous', (_e, version) => previousItems(version));
// Logboek in de gegevensmap (app.log), zodat bij problemen te zien is wat er is gebeurd.
function log(msg) {
  try {
    const f = userFile('app.log');
    try { if (fs.statSync(f).size > 200 * 1024) fs.writeFileSync(f, ''); } catch {}
    fs.appendFileSync(f, `${new Date().toISOString()} ${msg}\n`);
  } catch {}
}

// Back-up van je presets: één per dag, en altijd als de lijst plots flink kleiner wordt (de laatste 15 blijven bewaard).
let lastDailyBackup = '';
function backupPresets(reason) {
  try {
    const f = presetsFile();
    if (!fs.existsSync(f)) return;
    const dir = path.join(path.dirname(f), 'backup');
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
    fs.copyFileSync(f, path.join(dir, `presets-${stamp}-${reason}.json`));
    const files = fs.readdirSync(dir).filter((n) => /^presets-\d{4}/.test(n)).sort();
    for (const old of files.slice(0, Math.max(0, files.length - 15))) fs.unlinkSync(path.join(dir, old));
  } catch (e) { log('back-up mislukt: ' + e.message); }
}

ipcMain.handle('presets:load', async () => {
  const f = presetsFile();
  const info = { path: f, exists: fs.existsSync(f) };
  let lastErr = '';
  for (let attempt = 1; attempt <= 3; attempt++) { // soms is een bestand heel even in gebruik; dan opnieuw proberen
    try {
      if (!info.exists) return { ok: true, presets: [], fresh: true, ...info };
      const data = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (!Array.isArray(data)) throw new Error('onverwacht formaat');
      log(`presets geladen: ${data.length} uit ${f}`);
      return { ok: true, presets: data, ...info };
    } catch (e) {
      lastErr = e.message;
      log(`presets laden mislukt (poging ${attempt}): ${e.message} [${f}]`);
      await new Promise((r) => setTimeout(r, 400));
    }
  }
  return { ok: false, presets: [], error: lastErr, ...info };
});
ipcMain.handle('presets:save', (_e, presets) => {
  const f = presetsFile();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const json = JSON.stringify(presets, null, 2);
  let oldSize = 0;
  try { oldSize = fs.statSync(f).size; } catch {}
  const today = new Date().toISOString().slice(0, 10);
  if (oldSize > 2048 && json.length < oldSize * 0.4) { backupPresets('voor-krimp'); log(`waarschuwing: presets kromp van ${oldSize} naar ${json.length} bytes`); }
  else if (lastDailyBackup !== today) { lastDailyBackup = today; backupPresets('dag'); }
  fs.writeFileSync(f, json);
  return true;
});

// Kleine opslag voor notities, instellingen, toepas-geschiedenis en statistieken
const STORES = ['notes', 'settings', 'applylog', 'stats', 'livelog', 'reports'];
let settings = {};
try { settings = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'settings.json'), 'utf8')); } catch {}
ipcMain.handle('store:load', (_e, name) => {
  if (!STORES.includes(name)) return null;
  try { return JSON.parse(fs.readFileSync(userFile(name + '.json'), 'utf8')); } catch { return null; }
});
ipcMain.handle('store:save', (_e, name, data) => {
  if (!STORES.includes(name)) return false;
  fs.writeFileSync(userFile(name + '.json'), JSON.stringify(data));
  if (name === 'settings') settings = data || {};
  return true;
});

// Skills en tips per champion uit Data Dragon (per patch gecachet)
ipcMain.handle('champ:detail', async (_e, { id, version }) => {
  try {
    fs.mkdirSync(cacheDir(), { recursive: true });
    const file = path.join(cacheDir(), `champ-${version}-${id}.json`);
    if (fs.existsSync(file)) return { ok: true, data: JSON.parse(fs.readFileSync(file, 'utf8')) };
    const j = await getJson(`https://ddragon.leagueoflegends.com/cdn/${version}/data/en_US/champion/${id}.json`);
    const c = j.data[id];
    const data = {
      name: c.name, title: c.title, partype: c.partype, allytips: c.allytips || [], enemytips: c.enemytips || [],
      passive: { name: c.passive.name, description: c.passive.description, image: c.passive.image.full },
      spells: c.spells.map((s) => ({
        name: s.name, description: s.description, cooldown: s.cooldownBurn, cost: s.costBurn, costType: s.costType,
        range: s.rangeBurn, image: s.image.full,
      })),
    };
    fs.writeFileSync(file, JSON.stringify(data));
    return { ok: true, data };
  } catch (e) { return { ok: false, error: e.message }; }
});
const combosFile = () => path.join(app.getPath('userData'), 'combos.json');
ipcMain.handle('combos:load', () => { try { return JSON.parse(fs.readFileSync(combosFile(), 'utf8')); } catch { return {}; } });
ipcMain.handle('combos:save', (_e, c) => { fs.writeFileSync(combosFile(), JSON.stringify(c, null, 2)); return true; });

ipcMain.handle('lcu:status', () => lcu.getStatus());
ipcMain.handle('lcu:champSelect', () => lcu.getChampSelect());
// Alleen voor testen: LPM_FAKE_LIVE=<pad naar json met een lijst game-momenten> speelt een nep-game af.
let fakeLive = null, fakeIdx = 0;
if (!app.isPackaged && process.env.LPM_FAKE_LIVE) fakeLive = JSON.parse(fs.readFileSync(process.env.LPM_FAKE_LIVE, 'utf8'));
ipcMain.handle('lcu:live', () => (fakeLive ? (fakeLive[fakeIdx++] || null) : lcu.getLive()));
ipcMain.handle('lcu:recommendedPages', async (_e, { championId, position }) => {
  try { return await lcu.getRecommendedPages(championId, position); } catch { return []; }
});
ipcMain.handle('lcu:applyRecommended', async (_e, args) => {
  try { return await lcu.applyRecommended(args); } catch (e) { return { ok: false, messages: [], errors: [e.message] }; }
});
ipcMain.handle('lcu:apply', async (_e, args) => {
  try { return await lcu.apply({ ...args, backupDir: path.join(app.getPath('userData'), 'backup') }); } catch (e) { return { ok: false, messages: [], errors: [e.message] }; }
});

// Games uit de League-client zelf (geen API-sleutel nodig)
ipcMain.handle('stats:collect', async (_e, { livelog } = {}) => {
  try { return { ok: true, ...(await stats.collectFromClient({ file: userFile('stats.json'), livelog })) }; } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('stats:refresh', async (_e, { count }) => {
  try {
    const r = await stats.refresh(
      { key: settings.riotKey, count, file: userFile('stats.json'), riotId: settings.riotId, region: settings.region },
      (p) => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('stats:progress', p); }
    );
    return { ok: true, ...r };
  } catch (e) { return { ok: false, error: e.message }; }
});

// Match automatisch accepteren (aan/uit via Opties; standaard aan)
setInterval(() => {
  if (settings.autoAccept === false) return;
  lcu.autoAccept().catch(() => {});
}, 2000);

// ---------- overlay: doorzichtig venster boven de game (alleen in borderless/windowed) ----------
const ovFile = () => path.join(app.getPath('userData'), 'overlay.json');
let overlay = null, overlayData = null, overlayLive = null, moveMode = false, mainWin = null;

function createOverlay() {
  let pos = { x: 40, y: 120 };
  try { pos = JSON.parse(fs.readFileSync(ovFile(), 'utf8')); } catch {}
  overlay = new BrowserWindow({
    width: 820, height: 74, x: pos.x, y: pos.y, show: false,
    frame: false, transparent: true, resizable: false, hasShadow: false, skipTaskbar: true, focusable: false, alwaysOnTop: true,
    webPreferences: { preload: path.join(__dirname, 'overlay-preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setIgnoreMouseEvents(true, { forward: true }); // klikken gaan door naar de game
  overlay.loadFile(path.join(__dirname, 'overlay.html'));
  overlay.webContents.on('did-finish-load', () => {
    if (overlayData) overlay.webContents.send('overlay:data', overlayData);
    overlay.webContents.send('overlay:live', overlayLive);
    overlay.webContents.send('overlay:move', moveMode);
  });
  overlay.on('moved', saveOverlayPos);
  overlay.on('closed', () => { overlay = null; moveMode = false; });
}

function saveOverlayPos() {
  if (!overlay) return;
  const [x, y] = overlay.getPosition();
  try { fs.writeFileSync(ovFile(), JSON.stringify({ x, y })); } catch {}
}

function toggleOverlay() {
  if (!overlay) createOverlay();
  if (overlay.isVisible()) { overlay.hide(); moveMode = false; } else overlay.showInactive();
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('overlay:state', overlay.isVisible());
  return overlay.isVisible();
}

function toggleMove() {
  if (!overlay || !overlay.isVisible()) return;
  moveMode = !moveMode;
  overlay.setFocusable(moveMode);
  overlay.setIgnoreMouseEvents(!moveMode, { forward: true });
  overlay.webContents.send('overlay:move', moveMode);
  if (!moveMode) saveOverlayPos();
}

// ---------- live scherm: een gewoon venster met live statistieken, bedoeld voor een tweede scherm ----------
const lsFile = () => path.join(app.getPath('userData'), 'livescreen.json');
let liveScreen = null, liveScreenData = null;
function createLiveScreen() {
  let b = null;
  try { b = JSON.parse(fs.readFileSync(lsFile(), 'utf8')); } catch {}
  // valt het bewaarde plekje niet meer op een scherm (monitor weg), of is er nog niets bewaard: kies het tweede scherm als dat er is
  const displays = screen.getAllDisplays();
  const onScreen = b && displays.some((d) => b.x >= d.bounds.x - 50 && b.y >= d.bounds.y - 50 && b.x < d.bounds.x + d.bounds.width && b.y < d.bounds.y + d.bounds.height);
  if (!onScreen) {
    const prim = screen.getPrimaryDisplay();
    const d = displays.find((x) => x.id !== prim.id) || prim;
    const w = Math.min(1280, d.workArea.width - 40), h = Math.min(800, d.workArea.height - 40);
    b = { x: d.workArea.x + Math.round((d.workArea.width - w) / 2), y: d.workArea.y + Math.round((d.workArea.height - h) / 2), width: w, height: h, max: d.id !== prim.id };
  }
  liveScreen = new BrowserWindow({
    x: b.x, y: b.y, width: b.width || 1280, height: b.height || 800, minWidth: 760, minHeight: 520, show: false,
    title: 'Fazant Champions · Live', backgroundColor: '#070d1a', autoHideMenuBar: true, icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'livescreen-preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  liveScreen.setMenuBarVisibility(false);
  liveScreen.loadFile(path.join(__dirname, 'livescreen.html'));
  liveScreen.once('ready-to-show', () => { if (b.max) liveScreen.maximize(); liveScreen.show(); });
  liveScreen.webContents.on('did-finish-load', () => { if (liveScreenData) liveScreen.webContents.send('livescreen:data', liveScreenData); });
  const save = () => {
    if (!liveScreen || liveScreen.isDestroyed()) return;
    try { fs.writeFileSync(lsFile(), JSON.stringify({ ...liveScreen.getNormalBounds(), max: liveScreen.isMaximized() })); } catch {}
  };
  liveScreen.on('close', save);
  liveScreen.on('closed', () => { liveScreen = null; if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('livescreen:state', false); });
  liveScreen.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}
function toggleLiveScreen() {
  if (liveScreen && !liveScreen.isDestroyed()) { liveScreen.close(); return false; }
  createLiveScreen();
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('livescreen:state', true);
  return true;
}
ipcMain.handle('livescreen:toggle', () => toggleLiveScreen());
ipcMain.handle('livescreen:data', (_e, data) => {
  liveScreenData = data;
  if (liveScreen && !liveScreen.isDestroyed()) liveScreen.webContents.send('livescreen:data', data);
});

ipcMain.handle('overlay:set', (_e, data) => {
  overlayData = data;
  if (overlay) overlay.webContents.send('overlay:data', data);
  return true;
});
ipcMain.handle('overlay:live', (_e, data) => {
  overlayLive = data;
  if (overlay) overlay.webContents.send('overlay:live', data);
  if (fakeLive && data) console.log('[overlay-live]', JSON.stringify({ c: data.clock, alert: data.alert && data.alert.text, spikes: data.spikes, next: data.next && [data.next.name, data.next.missing, data.next.stats] }));
  return true;
});
ipcMain.handle('overlay:toggle', () => toggleOverlay());

// ---------- systeemvak, automatisch starten en app-info ----------
const loginArgs = { args: ['--hidden'] };
const getAutostart = () => (app.isPackaged ? app.getLoginItemSettings(loginArgs).openAtLogin : false);
function setAutostart(on) {
  if (!app.isPackaged) return false; // in de ontwikkelversie zou dit electron.exe zelf registreren
  app.setLoginItemSettings({ openAtLogin: !!on, ...loginArgs });
  updateTray();
  return getAutostart();
}

function showMain() {
  if (!mainWin || mainWin.isDestroyed()) return;
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show();
  mainWin.focus();
}

function updateTray() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Fazant Champions openen', click: showMain },
    { label: 'Overlay aan/uit (Ctrl+Alt+O of Ctrl+Shift+F9)', click: toggleOverlay },
    { label: 'Live scherm openen/sluiten', click: toggleLiveScreen },
    { type: 'separator' },
    { label: 'Starten met Windows', type: 'checkbox', checked: getAutostart(), enabled: app.isPackaged, click: (i) => setAutostart(i.checked) },
    { type: 'separator' },
    { label: 'Afsluiten', click: () => { quitting = true; app.quit(); } },
  ]));
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png'));
  tray = new Tray(icon);
  tray.setToolTip('Fazant Champions');
  tray.on('click', showMain);
  updateTray();
}

// Presets, combo's en notities meenemen naar een andere pc (nooit de API-sleutel). LPM_*_FILE slaat de dialoog over en bestaat alleen in de ontwikkelversie (voor tests).
ipcMain.handle('data:export', async (_e, bundle) => {
  let file = !app.isPackaged && process.env.LPM_EXPORT_FILE;
  if (!file) {
    const r = await dialog.showSaveDialog(mainWin, {
      title: 'Presets exporteren',
      defaultPath: path.join(app.getPath('documents'), `Fazant-Champions-presets-${new Date().toISOString().slice(0, 10)}.json`),
      filters: [{ name: 'Fazant Champions', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    file = r.filePath;
  }
  try { fs.writeFileSync(file, JSON.stringify(bundle, null, 2)); return { ok: true, file }; } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('data:import', async () => {
  let file = !app.isPackaged && process.env.LPM_IMPORT_FILE;
  if (!file) {
    const r = await dialog.showOpenDialog(mainWin, { title: 'Presets importeren', properties: ['openFile'], filters: [{ name: 'Fazant Champions', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
    file = r.filePaths[0];
  }
  try {
    if (fs.statSync(file).size > 30 * 1024 * 1024) return { ok: false, error: 'Dit bestand is te groot om een presetbestand te zijn.' };
    return { ok: true, bundle: JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch { return { ok: false, error: 'Dit bestand kan niet worden gelezen.' }; }
});

// Standaardpresets die met de app meekomen (assets/default-presets.json); nieuwe gebruikers kunnen ze bij de eerste start laden.
ipcMain.handle('data:defaults', () => {
  try { return { ok: true, bundle: JSON.parse(fs.readFileSync(path.join(__dirname, 'assets', 'default-presets.json'), 'utf8')) }; }
  catch (e) { return { ok: false, error: e.message }; }
});

ipcMain.handle('app:info', () => ({ version: app.getVersion(), packaged: app.isPackaged, autostart: getAutostart(), dataDir: app.getPath('userData') }));
ipcMain.handle('app:openDataDir', () => shell.openPath(app.getPath('userData')));
ipcMain.handle('app:setAutostart', (_e, on) => setAutostart(on));
// Alleen deze ene Riot-pagina mag vanuit de app in de browser geopend worden.
ipcMain.handle('app:openExternal', (_e, url) => {
  if (typeof url === 'string' && url.startsWith('https://developer.riotgames.com/')) shell.openExternal(url);
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1300, height: 840, minWidth: 1000, minHeight: 640, show: !startHidden,
    backgroundColor: '#0a1428', autoHideMenuBar: true, title: 'Fazant Champions',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'index.html'));
  // Venster sluiten = naar het systeemvak (de app blijft op de achtergrond werken); "Afsluiten" in het tray-menu stopt hem echt.
  let hintShown = false;
  win.on('close', (e) => {
    if (quitting || !tray || settings.closeToTray === false) return;
    e.preventDefault();
    win.hide();
    if (!hintShown && process.platform === 'win32') {
      hintShown = true;
      tray.displayBalloon({ title: 'Fazant Champions draait nog', content: 'Klik op het icoon bij de klok om hem te openen. Rechtsklik en kies Afsluiten om hem te stoppen.' });
    }
  });
  win.on('closed', () => app.quit()); // ook de overlay sluit mee
  mainWin = win;
  // Alleen voor ontwikkelen/testen: LPM_PROBE=<pad naar .js> voert dat script uit in de pagina, print het resultaat en sluit af.
  // Alleen voor ontwikkelen: LPM_SHOT_DIR=<map>. Zet de pagina document.title op "SHOT:naam", dan wordt het venster als naam.png bewaard
  // ("SHOT:overlay-naam" bewaart de overlay).
  if (!app.isPackaged && process.env.LPM_SHOT_DIR) {
    win.on('page-title-updated', async (e, title) => {
      if (!title.startsWith('SHOT:')) return;
      e.preventDefault();
      const name = title.slice(5);
      const target = name.startsWith('overlay') ? overlay : name.startsWith('live') && liveScreen ? liveScreen : win;
      if (!target) return;
      const img = await target.webContents.capturePage();
      fs.writeFileSync(path.join(process.env.LPM_SHOT_DIR, name + '.png'), img.toPNG());
      console.log('[shot]', name);
    });
  }
  if (!app.isPackaged && process.env.LPM_PROBE) {
    win.webContents.on('console-message', (_e, level, msg) => console.log(`[renderer:${level}]`, msg));
    win.webContents.on('render-process-gone', (_e, d) => console.log('[renderer gone]', d.reason));
    win.webContents.once('did-finish-load', () => setTimeout(async () => {
      try {
        const out = await win.webContents.executeJavaScript(fs.readFileSync(process.env.LPM_PROBE, 'utf8'));
        console.log('[probe]', typeof out === 'string' ? out : JSON.stringify(out));
      } catch (e) { console.log('[probe fout]', e.message); }
      app.exit(0);
    }, 6000));
  }
}

app.on('second-instance', showMain);
app.on('before-quit', () => { quitting = true; });

app.whenReady().then(() => {
  if (!gotLock) return;
  let size = -1; try { size = fs.statSync(presetsFile()).size; } catch {}
  log(`start v${app.getVersion()} packaged=${app.isPackaged} gebruiker=${require('os').userInfo().username} map=${app.getPath('userData')} presets.json=${size} bytes`);
  createWindow();
  createTray();
  // Sneltoetsen: twee sets (Ctrl+Alt kan in sommige keyboardindelingen/games botsen). Wordt elke 20s opnieuw gecontroleerd.
  const KEYS = [['Control+Alt+O', toggleOverlay], ['Control+Alt+M', toggleMove], ['Control+Shift+F9', toggleOverlay], ['Control+Shift+F10', toggleMove]];
  const regKeys = (first) => {
    const res = [];
    for (const [k, fn] of KEYS) {
      let ok = false;
      try { ok = globalShortcut.isRegistered(k) || globalShortcut.register(k, fn); } catch {}
      res.push(k + '=' + (ok ? 'ok' : 'MISLUKT'));
    }
    if (first) log('sneltoetsen: ' + res.join(' '));
    else if (res.some((r) => r.endsWith('MISLUKT')) && !regKeys.warned) { regKeys.warned = true; log('sneltoetsen (herhaling): ' + res.join(' ')); }
  };
  regKeys(true);
  setInterval(() => regKeys(false), 20000);
});
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => app.quit());

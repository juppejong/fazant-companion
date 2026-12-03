// Maakt het app-icoon (build/icon.png) en de tray-iconen (assets/tray*.png). Draaien met: npx electron tools/make-icons.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

// Tekent in een canvas: zeshoekig schild met "LP". `detail` false = vereenvoudigd (voor het kleine tray-icoon).
const drawFn = (size, detail) => `(() => {
  const S = ${size}, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const hex = (r, cx, cy) => { g.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i - Math.PI / 2; g.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); } g.closePath(); };
  ${detail ? `
  const bg = g.createLinearGradient(0, 0, S, S); bg.addColorStop(0, '#162a4d'); bg.addColorStop(1, '#0a1428');
  g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, S, S, S * 0.22); g.fill();` : ''}
  const cx = S / 2, cy = S / 2, R = S * (${detail ? 0.40 : 0.48});
  const gold = g.createLinearGradient(0, 0, S, S); gold.addColorStop(0, '#e3c98c'); gold.addColorStop(1, '#a58a4f');
  hex(R, cx, cy); g.fillStyle = gold; g.fill();
  hex(R * 0.86, cx, cy); g.fillStyle = '#0a1428'; g.fill();
  ${detail ? `hex(R * 0.86, cx, cy); g.lineWidth = S * 0.012; g.strokeStyle = '#0ac8b9'; g.stroke();` : ''}
  g.fillStyle = gold; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '800 ' + (S * (${detail ? 0.30 : 0.50})) + 'px "Segoe UI", Arial, sans-serif';
  g.fillText(${detail ? "'FC'" : "'F'"}, cx, cy + S * 0.015);
  return c.toDataURL('image/png');
})()`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await win.loadURL('about:blank');
  const save = async (file, size, detail) => {
    const url = await win.webContents.executeJavaScript(drawFn(size, detail));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
    console.log('geschreven', path.relative(root, file), size + 'px');
  };
  await save(path.join(root, 'build', 'icon.png'), 512, true);
  await save(path.join(root, 'assets', 'tray.png'), 32, false);
  await save(path.join(root, 'assets', 'tray@2x.png'), 64, false);
  app.quit();
});

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ov', {
  onData: (cb) => ipcRenderer.on('overlay:data', (_e, d) => cb(d)),
  onLive: (cb) => ipcRenderer.on('overlay:live', (_e, d) => cb(d)),
  onMove: (cb) => ipcRenderer.on('overlay:move', (_e, on) => cb(on)),
});

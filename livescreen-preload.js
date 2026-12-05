const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ls', {
  onData: (cb) => ipcRenderer.on('livescreen:data', (_e, d) => cb(d)),
});

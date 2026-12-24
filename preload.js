const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('native', {
  pickDir: (def) => ipcRenderer.invoke('pick-dir', def),
  writeFile: (dir, name, buf) => ipcRenderer.invoke('write-file', dir, name, buf),
  reveal: (p) => ipcRenderer.invoke('reveal', p),
  openImages: () => ipcRenderer.invoke('open-images'),
  readImage: (p) => ipcRenderer.invoke('read-image', p),
  rawDevelop: (p, params, max) => ipcRenderer.invoke('raw-develop', p, params, max),
  aiAvailable: () => ipcRenderer.invoke('ai-available'),
  inpaint: (rgba, mask) => ipcRenderer.invoke('ai-inpaint', rgba, mask),
  matte: (rgba, w, h) => ipcRenderer.invoke('ai-matte', rgba, w, h),
  samEncode: (key, rgba) => ipcRenderer.invoke('sam-encode', key, rgba),
  samDecode: (key, pts, box) => ipcRenderer.invoke('sam-decode', key, pts, box),
  genStatus: () => ipcRenderer.invoke('gen-status'),
  genDownload: () => ipcRenderer.invoke('gen-download'),
  genCancel: () => ipcRenderer.invoke('gen-cancel'),
  genFill: (img, mask, seed, init, strength, opts) => ipcRenderer.invoke('gen-fill', img, mask, seed, init, strength, opts),
  onGenProgress: (cb) => { const f = (_e, d) => cb(d); ipcRenderer.on('gen-progress', f); return () => ipcRenderer.removeListener('gen-progress', f); },
  showDoc: (key) => ipcRenderer.invoke('show-doc', key),
  appInfo: () => ipcRenderer.invoke('app-info'),
  updateCheck: () => ipcRenderer.invoke('update-check'),
  donateInfo: () => ipcRenderer.invoke('donate-info'),
  donateQr: (amt) => ipcRenderer.invoke('donate-qr', amt),
  updateInstall: () => ipcRenderer.invoke('update-install'),
  onUpdateProgress: fn => ipcRenderer.on('update-progress', (_e, p) => fn(p)),
  showAbout: () => ipcRenderer.invoke('show-about'),
  pathFor: (file) => { try { return webUtils.getPathForFile(file) || ''; } catch { return ''; } }
});

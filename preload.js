const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('native', {
  pickDir: (def) => ipcRenderer.invoke('pick-dir', def),
  writeFile: (dir, name, buf) => ipcRenderer.invoke('write-file', dir, name, buf),
  reveal: (p) => ipcRenderer.invoke('reveal', p),
  openImages: () => ipcRenderer.invoke('open-images'),
  readImage: (p) => ipcRenderer.invoke('read-image', p),
  aiAvailable: () => ipcRenderer.invoke('ai-available'),
  inpaint: (rgba, mask) => ipcRenderer.invoke('ai-inpaint', rgba, mask),
  matte: (rgba, w, h) => ipcRenderer.invoke('ai-matte', rgba, w, h),
  pathFor: (file) => { try { return webUtils.getPathForFile(file) || ''; } catch { return ''; } }
});

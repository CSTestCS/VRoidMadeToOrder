const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('vmto', {
  saveExports: (folder, files) => ipcRenderer.invoke('save-exports', folder, files),
  openExports: () => ipcRenderer.invoke('open-exports'),
  quit: () => ipcRenderer.send('quit'),
  // the window is closing: cb saves, then the window is allowed to close
  onSaveBeforeQuit: cb => ipcRenderer.on('save-before-quit', async () => { try { await cb(); } finally { ipcRenderer.send('saved-for-quit'); } }),
});

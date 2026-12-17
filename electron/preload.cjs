const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('vmto', {
  saveExports: (folder, files) => ipcRenderer.invoke('save-exports', folder, files),
  openExports: () => ipcRenderer.invoke('open-exports'),
  quit: () => ipcRenderer.send('quit'),
});

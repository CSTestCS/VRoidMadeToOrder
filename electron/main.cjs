const { app, BrowserWindow, ipcMain, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');

function createWindow() {
  const win = new BrowserWindow({
    width: 1600, height: 900, minWidth: 1280, minHeight: 720,
    backgroundColor: '#120d09', title: 'VRoid Made To Order', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: false },
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') win.setFullScreen(!win.isFullScreen());
    if (input.type === 'keyDown' && input.key === 'F12') win.webContents.toggleDevTools();
  });
}

ipcMain.handle('save-exports', async (_e, folder, files) => {
  const safe = String(folder).replace(/[^\w\- ]+/g, '').slice(0, 120) || 'garment';
  const dir = path.join(app.getPath('documents'), 'VRoidMadeToOrder', 'Exports', safe);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of files) {
    const name = path.basename(String(f.name)).replace(/[^\w\-.]+/g, '_');
    const b64 = String(f.dataURL).replace(/^data:image\/png;base64,/, '');
    fs.writeFileSync(path.join(dir, name), Buffer.from(b64, 'base64'));
  }
  return dir;
});
ipcMain.handle('open-exports', () => {
  const dir = path.join(app.getPath('documents'), 'VRoidMadeToOrder', 'Exports');
  fs.mkdirSync(dir, { recursive: true });
  return shell.openPath(dir);
});
ipcMain.on('quit', () => app.quit());

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());

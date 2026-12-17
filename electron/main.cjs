const { app, BrowserWindow, ipcMain, Menu, shell, protocol, net } = require('electron');
const { pathToFileURL } = require('url');
const path = require('path');
const fs = require('fs');

// Serve the game from app://game/ so fetch(), IndexedDB and module scripts work like on the web.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
const DIST = path.join(__dirname, '..', 'webdist');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
if (process.env.VMTO_SMOKE) { app.commandLine.appendSwitch('use-angle', 'swiftshader'); app.commandLine.appendSwitch('enable-unsafe-swiftshader'); }

function createWindow() {
  const win = new BrowserWindow({
    width: 1600, height: 900, minWidth: 1280, minHeight: 720,
    backgroundColor: '#120d09', title: 'VRoid Made To Order', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: false },
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.loadURL('app://game/index.html');
  // automated smoke test: VMTO_SMOKE=<png path> captures the main menu once loaded, then quits
  if (process.env.VMTO_SMOKE) {
    win.webContents.on('console-message', e => console.log('[page]', e.message));
    const t0 = Date.now();
    const poll = setInterval(async () => {
      const done = await win.webContents.executeJavaScript('!!window.__done').catch(() => false);
      if (!done && Date.now() - t0 < 300000) return;
      clearInterval(poll);
      await new Promise(r => setTimeout(r, 6000));
      const img = await win.webContents.capturePage();
      fs.writeFileSync(process.env.VMTO_SMOKE, img.toPNG());
      console.log('smoke', done ? 'loaded' : 'TIMEOUT', ((Date.now() - t0) / 1000).toFixed(1) + 's');
      app.quit();
    }, 1000);
  }
  // closing the window lets the game save first (an open commission included); if the page
  // doesn't answer within a few seconds the window closes anyway
  let saving = false, closing = false;
  win.on('close', e => {
    if (closing || process.env.VMTO_SMOKE) return;
    e.preventDefault();
    if (saving) return;
    saving = true;
    const done = () => { closing = true; win.close(); };
    const t = setTimeout(done, 4000);
    ipcMain.once('saved-for-quit', () => { clearTimeout(t); done(); });
    win.webContents.send('save-before-quit');
  });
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

app.whenReady().then(() => {
  protocol.handle('app', req => {
    const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '');
    const file = path.normalize(path.join(DIST, rel || 'index.html'));
    if (!file.startsWith(DIST)) return new Response('forbidden', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  createWindow();
});
app.on('window-all-closed', () => app.quit());

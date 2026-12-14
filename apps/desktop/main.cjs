const { app, BrowserWindow, Menu, protocol, net, shell, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const brand = require('./brand.json');

const SCHEME = 'app';
const ROOT = path.join(__dirname, 'app');

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

if (!app.requestSingleInstanceLock()) app.quit();

let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1024, minHeight: 640, show: false, title: brand.productName,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.maximize();
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (event, url) => { if (!url.startsWith(`${SCHEME}://`)) { event.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.webContents.on('page-title-updated', (event) => event.preventDefault());
  win.loadURL(`${SCHEME}://desktop/`);
}

function serve(request) {
  const { pathname } = new URL(request.url);
  const target = path.normalize(path.join(ROOT, decodeURIComponent(pathname)));
  const inside = target === ROOT || target.startsWith(ROOT + path.sep);
  // Real routes such as /orders have no file, so they get the app shell.
  const file = inside && fs.existsSync(target) && fs.statSync(target).isFile() ? target : path.join(ROOT, 'index.html');
  return net.fetch(pathToFileURL(file).toString());
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  protocol.handle(SCHEME, serve);
  session.defaultSession.setPermissionRequestHandler((_wc, permission, done) => done(permission === 'clipboard-sanitized-write'));
  Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => app.quit());

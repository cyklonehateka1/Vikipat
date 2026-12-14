// Builds the admin against the brand's API, bundles it, and packs the Windows installer.
const { execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const brand = require('../brand.json');

const desktop = path.join(__dirname, '..');
const admin = path.join(desktop, '..', 'admin');
const run = (command, cwd, env = {}) => execSync(command, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });

run('npx vite build', admin, { VITE_API_URL: brand.apiUrl });
fs.rmSync(path.join(desktop, 'app'), { recursive: true, force: true });
fs.cpSync(path.join(admin, 'dist'), path.join(desktop, 'app'), { recursive: true });
fs.rmSync(path.join(desktop, 'app', 'sw.js'), { force: true });

const config = {
  appId: brand.appId,
  productName: brand.productName,
  directories: { output: 'release' },
  npmRebuild: false,
  files: ['main.cjs', 'preload.cjs', 'brand.json', 'build/icon.png', 'app/**'],
  win: { target: [{ target: 'nsis', arch: ['x64'] }], icon: 'build/icon.png' },
  nsis: { oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true, createDesktopShortcut: true },
  artifactName: '${productName}-Setup-${version}.${ext}',
};
fs.writeFileSync(path.join(desktop, 'builder.json'), JSON.stringify(config, null, 2));
run('npx electron-builder --win --config builder.json', desktop);

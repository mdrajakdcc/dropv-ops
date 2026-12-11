const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  Notification,
  shell,
  ipcMain,
  powerMonitor,
  globalShortcut,
  session,
  systemPreferences,
} = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PROTOCOL = 'dropv-chat';
const PROTOCOL_ALT = 'teembook';
const APP_NAME = 'TeemBOOK';
const PROD_URL = 'https://ops.dropv.com/feeds';
const DEV_URL = 'http://localhost:5173/feeds';
const PREFS_NAME = 'desktop-prefs.json';
const AUMID = 'com.dropv.teembook';

app.setName(APP_NAME);
if (process.platform === 'win32') {
  app.setAppUserModelId(AUMID);
}

// Unpackaged `npm run dev:desktop` must not share the installed app's userData /
// instance lock — Windows then prints "Access is denied" on GPUCache and quits.
if (!app.isPackaged) {
  app.setPath('userData', path.join(app.getPath('appData'), 'TeemBOOK-dev'));
  app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
}

// Auto-accept Chromium's media prompt so getUserMedia is not denied before
// our session handlers run. Still uses the real microphone / camera.
app.commandLine.appendSwitch('use-fake-ui-for-media-stream');
try {
  const chatOrigin = new URL(chatUrl()).origin;
  if (chatOrigin.startsWith('http://')) {
    app.commandLine.appendSwitch('unsafely-treat-insecure-origin-as-secure', chatOrigin);
  }
} catch {
  /* ignore */
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  console.error(
    `${APP_NAME} is already running. Quit it from the tray icon, then run npm run dev:desktop again.`
  );
  app.quit();
}

let mainWindow = null;
let tray = null;
let trayOk = false;
let isQuitting = false;
let pendingRoute = '';
let lastNotifyTarget = null;
const recentNotify = new Map();

function chatUrl() {
  return process.env.DROPV_CHAT_URL || process.env.TEEMBOOK_URL || (app.isPackaged ? PROD_URL : DEV_URL);
}

function iconPng() {
  return path.join(__dirname, '..', 'assets', 'icon.png');
}

function prefsPath() {
  return path.join(app.getPath('userData'), PREFS_NAME);
}

function readPrefs() {
  try {
    return JSON.parse(fs.readFileSync(prefsPath(), 'utf8'));
  } catch {
    return {};
  }
}

function writePrefs(next) {
  try {
    fs.writeFileSync(prefsPath(), JSON.stringify(next, null, 2));
  } catch {
    /* ignore */
  }
}

function loginItemOptions(enabled) {
  const opts = {
    openAtLogin: enabled,
    openAsHidden: false,
  };
  if (!app.isPackaged) {
    opts.path = process.execPath;
    opts.args = [path.resolve(__dirname, '..')];
  }
  return opts;
}

function enableStartAtLoginByDefault() {
  const prefs = readPrefs();
  if (prefs.startAtLoginConfigured) return prefs.startAtLogin !== false;
  app.setLoginItemSettings(loginItemOptions(true));
  writePrefs({ ...prefs, startAtLoginConfigured: true, startAtLogin: true });
  return true;
}

function launchedHidden() {
  const login = app.getLoginItemSettings();
  return process.argv.includes('--hidden') || Boolean(login.wasOpenedAsHidden);
}

function windowIsActive() {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  return mainWindow.isVisible() && mainWindow.isFocused() && !mainWindow.isMinimized();
}

function trayIcon() {
  const fromFile = nativeImage.createFromPath(iconPng());
  if (!fromFile.isEmpty()) return fromFile;
  return nativeImage.createFromDataURL(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAMElEQVR4nGNgGAWjYBSMglEwCwbAwMDQ0NDw38GBoZB4T8KRsEoGAUjHwAAbhQJ2cS+1nQAAAAASUVORK5CYII='
  );
}

function clipText(value, max) {
  return String(value || '')
    .replace(/[\r\n]+/g, ' ')
    .slice(0, max);
}

function viewingChannel(channelId) {
  if (!channelId || !mainWindow || mainWindow.isDestroyed()) return false;
  if (!mainWindow.isVisible() || mainWindow.isMinimized() || !mainWindow.isFocused()) return false;
  try {
    const url = new URL(mainWindow.webContents.getURL());
    const current = decodeURIComponent(url.pathname).replace(/\/+$/, '');
    return current === `/chat/${channelId}` || current.endsWith(`/chat/${channelId}`);
  } catch {
    return false;
  }
}

function notifySoundPath() {
  if (process.platform === 'win32') {
    const rings = [
      'C:\\Windows\\Media\\Windows Ringin.wav',
      'C:\\Windows\\Media\\Ring01.wav',
      'C:\\Windows\\Media\\Windows Notify Messaging.wav',
    ];
    const found = rings.find((file) => fs.existsSync(file));
    if (found) return found;
  }
  const bundled = path.join(__dirname, '..', 'assets', 'notify-ring.wav');
  if (fs.existsSync(bundled)) return bundled;
  if (process.platform === 'darwin' && fs.existsSync('/System/Library/Sounds/Phone.aiff')) {
    return '/System/Library/Sounds/Phone.aiff';
  }
  return '';
}

function playViaSystem(wav) {
  if (process.platform === 'darwin') {
    spawn('afplay', [wav || '/System/Library/Sounds/Phone.aiff'], { stdio: 'ignore' }).unref();
    return;
  }
  if (process.platform !== 'win32') {
    try {
      shell.beep();
    } catch {
      /* ignore */
    }
    return;
  }
  const command = wav
    ? `$p = New-Object System.Media.SoundPlayer -ArgumentList @('${String(wav).replace(/'/g, "''")}'); $p.Load(); $p.PlaySync()`
    : '[console]::Beep(880,220); [console]::Beep(988,220); [console]::Beep(1318,520)';
  spawn('powershell.exe', ['-NoProfile', '-STA', '-WindowStyle', 'Hidden', '-Command', command], {
    windowsHide: true,
    stdio: 'ignore',
  });
}

function playNotifySound() {
  const wav = notifySoundPath();
  if (wav && mainWindow && !mainWindow.isDestroyed()) {
    try {
      const b64 = fs.readFileSync(wav).toString('base64');
      const mime = wav.toLowerCase().endsWith('.aiff') ? 'audio/aiff' : 'audio/wav';
      mainWindow.webContents
        .executeJavaScript(
          `(() => {
            const a = window.__dropvRing || new Audio();
            window.__dropvRing = a;
            a.src = "data:${mime};base64,${b64}";
            a.volume = 1;
            a.currentTime = 0;
            return a.play();
          })()`
        )
        .catch(() => playViaSystem(wav));
      return;
    } catch {
      /* fall through */
    }
  }
  playViaSystem(wav);
}

function xmlEscape(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function chatRoute(channelId, messageId) {
  if (!channelId) return '/chat';
  return messageId
    ? `/chat/${channelId}?msg=${encodeURIComponent(messageId)}`
    : `/chat/${channelId}`;
}

function sendPendingRoute() {
  if (!pendingRoute || !mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('navigate', pendingRoute);
}

function openChatFromPayload(payload = {}) {
  const channelId = payload.channelId ? String(payload.channelId) : '';
  const messageId = payload.messageId ? String(payload.messageId) : '';
  pendingRoute = chatRoute(channelId, messageId);
  lastNotifyTarget = null;
  showWindow();
  sendPendingRoute();
  setTimeout(sendPendingRoute, 250);
  setTimeout(sendPendingRoute, 800);
}

function ensureShortcuts() {
  if (process.platform !== 'win32') return;
  const icon = iconPng();
  const opts = {
    target: process.execPath,
    cwd: app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, '..'),
    description: APP_NAME,
    appUserModelId: AUMID,
    icon: app.isPackaged ? process.execPath : icon,
    iconIndex: 0,
  };
  if (!app.isPackaged) {
    opts.args = `"${path.resolve(__dirname, '..')}"`;
  }
  const startMenu = path.join(
    app.getPath('appData'),
    'Microsoft',
    'Windows',
    'Start Menu',
    'Programs',
    `${APP_NAME}.lnk`
  );
  const desktop = path.join(app.getPath('desktop'), `${APP_NAME}.lnk`);
  for (const shortcut of [startMenu, desktop]) {
    try {
      shell.writeShortcutLink(shortcut, 'replace', opts);
    } catch {
      /* ignore */
    }
  }
}

function isMediaPermission(permission, details) {
  if (
    permission === 'media' ||
    permission === 'mediaKeySystem' ||
    permission === 'display-capture' ||
    permission === 'speaker-selection' ||
    permission === 'audioCapture' ||
    permission === 'videoCapture' ||
    permission === 'audio-capture' ||
    permission === 'video-capture'
  ) {
    return true;
  }
  const mediaType = details && details.mediaType;
  return mediaType === 'audio' || mediaType === 'video' || mediaType === 'unknown';
}

function allowSessionPermissions(ses) {
  if (!ses) return;
  const allow = (permission, details) =>
    permission === 'notifications' ||
    permission === 'fullscreen' ||
    permission === 'clipboard-sanitized-write' ||
    isMediaPermission(permission, details);
  ses.setPermissionRequestHandler((_webContents, permission, callback, details) => {
    callback(allow(permission, details));
  });
  ses.setPermissionCheckHandler((_webContents, permission, _requestingOrigin, details) =>
    allow(permission, details)
  );
  if (typeof ses.setDevicePermissionHandler === 'function') {
    ses.setDevicePermissionHandler(() => true);
  }
}

function allowMediaPermissions() {
  allowSessionPermissions(session.defaultSession);
}

async function requestOsMediaAccess() {
  if (process.platform !== 'darwin' || typeof systemPreferences.askForMediaAccess !== 'function') {
    return;
  }
  try {
    await systemPreferences.askForMediaAccess('microphone');
  } catch {
    /* ignore */
  }
  try {
    await systemPreferences.askForMediaAccess('camera');
  } catch {
    /* ignore */
  }
}

function installAppMenu() {
  const template = [
    ...(process.platform === 'darwin'
      ? [
          {
            label: APP_NAME,
            submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'quit' }],
          },
        ]
      : []),
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function attachContextMenu(win) {
  win.webContents.on('context-menu', (_event, params) => {
    const flags = params.editFlags || {};
    const items = params.isEditable
      ? [
          { role: 'undo', enabled: Boolean(flags.canUndo) },
          { role: 'redo', enabled: Boolean(flags.canRedo) },
          { type: 'separator' },
          { role: 'cut', enabled: Boolean(flags.canCut) },
          { role: 'copy', enabled: Boolean(flags.canCopy) },
          { role: 'paste', enabled: Boolean(flags.canPaste) },
          { role: 'selectAll', enabled: Boolean(flags.canSelectAll) },
        ]
      : [
          { role: 'copy', enabled: Boolean(flags.canCopy) },
          { role: 'selectAll', enabled: Boolean(flags.canSelectAll) },
        ];
    Menu.buildFromTemplate(items).popup({ window: win });
  });
}

function wireClipboardShortcuts(win) {
  win.webContents.on('before-input-event', (_event, input) => {
    if (input.type !== 'keyDown' || input.alt || input.shift) return;
    if (!(input.control || input.meta)) return;
    if (String(input.key || '').toLowerCase() === 'c') win.webContents.copy();
  });
}

function createWindow(startHidden) {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 880,
    minHeight: 560,
    title: APP_NAME,
    backgroundColor: '#fffdf8',
    show: false,
    skipTaskbar: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: true,
      autoplayPolicy: 'no-user-gesture-needed',
    },
  });
  allowSessionPermissions(mainWindow.webContents.session);

  mainWindow.webContents.setBackgroundThrottling(false);
  attachContextMenu(mainWindow);
  wireClipboardShortcuts(mainWindow);
  mainWindow.webContents.on('did-finish-load', () => sendPendingRoute());
  mainWindow.loadURL(chatUrl());

  mainWindow.once('ready-to-show', () => {
    if (startHidden) {
      mainWindow.minimize();
    } else {
      mainWindow.show();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting && trayOk) {
      event.preventDefault();
      mainWindow.minimize();
    }
  });
}

function showWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow(false);
    return;
  }
  mainWindow.setSkipTaskbar(false);
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function handleProtocolUrl(raw) {
  try {
    const url = new URL(raw);
    const host = url.hostname || '';
    const parts = `${host}${url.pathname}`.split('/').filter(Boolean);
    const channelId = parts[0] === 'channel' || parts[0] === 'chat' ? parts[1] : parts[0];
    const messageId = url.searchParams.get('msg') || '';
    openChatFromPayload({ channelId, messageId });
  } catch {
    showWindow();
  }
}

function createTray() {
  try {
    tray = new Tray(trayIcon());
    tray.setToolTip(`${APP_NAME} — click to open`);
    const startEnabled = enableStartAtLoginByDefault();
    const startLabel = process.platform === 'darwin' ? 'Open at login' : 'Start with Windows';
    const menu = Menu.buildFromTemplate([
      { label: `Open ${APP_NAME}`, click: () => showWindow() },
      {
        label: startLabel,
        type: 'checkbox',
        checked: startEnabled,
        click: (item) => {
          app.setLoginItemSettings(loginItemOptions(item.checked));
          writePrefs({ ...readPrefs(), startAtLoginConfigured: true, startAtLogin: item.checked });
        },
      },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(menu);
    tray.on('click', () => {
      if (lastNotifyTarget && Date.now() - lastNotifyTarget.at < 45_000) {
        openChatFromPayload(lastNotifyTarget);
        return;
      }
      showWindow();
    });
    tray.on('double-click', () => showWindow());
    tray.on('balloon-click', () => {
      if (lastNotifyTarget) openChatFromPayload(lastNotifyTarget);
      else showWindow();
    });
    trayOk = true;
  } catch (err) {
    console.error(`${APP_NAME} tray failed`, err);
    trayOk = false;
  }
}

function registerProtocol() {
  const schemes = [PROTOCOL, PROTOCOL_ALT];
  for (const scheme of schemes) {
    if (process.defaultApp) {
      if (process.argv.length >= 2) {
        app.setAsDefaultProtocolClient(scheme, process.execPath, [path.resolve(process.argv[1])]);
      }
    } else {
      app.setAsDefaultProtocolClient(scheme);
    }
  }
}

function showChatNotification(payload = {}) {
  const title = String(payload.title || APP_NAME);
  const body = String(payload.body || 'New message');
  const channelId = payload.channelId ? String(payload.channelId) : '';
  const messageId = payload.messageId ? String(payload.messageId) : '';
  if (viewingChannel(channelId)) return;
  const key = messageId ? `${channelId}:${messageId}` : `${title}:${body}`;
  const now = Date.now();
  const prev = recentNotify.get(key) || 0;
  if (now - prev < 4000) return;
  recentNotify.set(key, now);

  lastNotifyTarget = { channelId, messageId, at: now, title, body };
  const channelKey = channelId ? `ch:${channelId}` : key;
  if (now - (recentNotify.get(channelKey) || 0) < 4000) return;
  recentNotify.set(channelKey, now);
  playNotifySound();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.flashFrame(true);
  }

  if (process.platform === 'win32' && tray && !tray.isDestroyed()) {
    try {
      tray.displayBalloon({
        iconType: 'info',
        title: clipText(title, 60),
        content: clipText(body, 180),
      });
    } catch {
      /* unpackaged toasts still cover this */
    }
  }

  try {
    if (!Notification.isSupported()) return;
    const launch = `dropv-chat://chat/${encodeURIComponent(channelId)}${
      messageId ? `?msg=${encodeURIComponent(messageId)}` : ''
    }`;
    const options = {
      title,
      body,
      silent: true,
      icon: iconPng(),
      urgency: 'normal',
      timeoutType: 'default',
    };
    if (process.platform === 'win32') {
      options.toastXml = `<toast activationType="protocol" launch="${xmlEscape(launch)}">
  <visual>
    <binding template="ToastGeneric">
      <text>${xmlEscape(title)}</text>
      <text>${xmlEscape(body)}</text>
    </binding>
  </visual>
  <audio silent="true"/>
</toast>`;
    }
    const notification = new Notification(options);
    notification.on('click', () => openChatFromPayload({ channelId, messageId }));
    notification.show();
  } catch {
    /* Windows often blocks unpackaged Electron toasts; balloon covers this */
  }
}

ipcMain.handle('chat:is-active', () => windowIsActive());

ipcMain.on('chat:notify', (_event, payload = {}) => {
  showChatNotification(payload);
});

ipcMain.on('chat:badge', (_event, count) => {
  const n = Math.max(0, Number(count) || 0);
  if (typeof app.setBadgeCount === 'function') app.setBadgeCount(n);
  if (process.platform === 'win32' && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setTitle(n ? `${APP_NAME} (${n})` : APP_NAME);
  }
  if (tray) tray.setToolTip(n ? `${APP_NAME} (${n} unread) — click to open` : `${APP_NAME} — click to open`);
});

ipcMain.on('open-external', (_event, raw) => {
  if (typeof raw !== 'string') return;
  try {
    const url = new URL(raw);
    if (url.protocol === 'http:' || url.protocol === 'https:') shell.openExternal(url.toString());
  } catch {
    /* ignore */
  }
});

app.on('second-instance', (_event, argv) => {
  const url = argv.find(
    (a) =>
      typeof a === 'string' && (a.startsWith(`${PROTOCOL}://`) || a.startsWith(`${PROTOCOL_ALT}://`))
  );
  if (url) handleProtocolUrl(url);
  else showWindow();
});

app.on('open-url', (event, url) => {
  event.preventDefault();
  handleProtocolUrl(url);
});

app.whenReady().then(() => {
  registerProtocol();
  enableStartAtLoginByDefault();
  ensureShortcuts();
  installAppMenu();
  allowMediaPermissions();
  void requestOsMediaAccess();
  createWindow(launchedHidden());
  createTray();
  globalShortcut.register('CommandOrControl+Shift+A', () => showWindow());
  const launchUrl = process.argv.find(
    (a) =>
      typeof a === 'string' && (a.startsWith(`${PROTOCOL}://`) || a.startsWith(`${PROTOCOL_ALT}://`))
  );
  if (launchUrl) handleProtocolUrl(launchUrl);

  powerMonitor.on('resume', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('power-resume');
    }
  });
  powerMonitor.on('unlock-screen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('power-resume');
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) app.quit();
});

app.on('activate', () => {
  showWindow();
});

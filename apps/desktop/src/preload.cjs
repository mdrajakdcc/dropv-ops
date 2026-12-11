const { contextBridge, ipcRenderer } = require('electron');

let navigateHandler = null;
let queuedPath = '';

ipcRenderer.on('navigate', (_event, nextPath) => {
  if (typeof nextPath !== 'string' || !nextPath) return;
  if (navigateHandler) navigateHandler(nextPath);
  else queuedPath = nextPath;
});

contextBridge.exposeInMainWorld('dropvDesktop', {
  notify: (payload) => ipcRenderer.send('chat:notify', payload),
  setBadge: (count) => ipcRenderer.send('chat:badge', count),
  openExternal: (url) => ipcRenderer.send('open-external', url),
  isWindowActive: () => ipcRenderer.invoke('chat:is-active'),
  onNavigate: (cb) => {
    navigateHandler = typeof cb === 'function' ? cb : null;
    if (queuedPath && navigateHandler) {
      const pending = queuedPath;
      queuedPath = '';
      navigateHandler(pending);
    }
    return () => {
      if (navigateHandler === cb) navigateHandler = null;
    };
  },
  onResume: (cb) => {
    const listener = () => {
      if (typeof cb === 'function') cb();
    };
    ipcRenderer.on('power-resume', listener);
    return () => ipcRenderer.removeListener('power-resume', listener);
  },
  platform: process.platform,
});

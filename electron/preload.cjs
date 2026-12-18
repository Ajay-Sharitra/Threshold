const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('thresholdDesktop', {
  isDesktop: true,
  pickMemoryFolder: () => ipcRenderer.invoke('threshold:pick-memory-folder'),
  setDisplayMode: (mode) => ipcRenderer.invoke('threshold:set-display-mode', mode),
  setWindowResolution: (width, height) =>
    ipcRenderer.invoke('threshold:set-window-resolution', { width, height }),
});

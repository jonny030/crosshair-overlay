const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
    onInitSettings: (callback) => ipcRenderer.on('init-settings', (_event, value, hotkeyStatus) => callback(value, hotkeyStatus)),
    onUpdateCrosshair: (callback) => ipcRenderer.on('update-crosshair', (_event, value) => callback(value)),
    onVisibilityChanged: (callback) => ipcRenderer.on('visibility-changed', (_event, visible) => callback(visible)),
    settingsChanged: (settings) => ipcRenderer.send('settings-changed', settings),
    pauseHotkey: () => ipcRenderer.send('pause-hotkey'),
    setHotkey: (accelerator) => ipcRenderer.invoke('set-hotkey', accelerator)
});
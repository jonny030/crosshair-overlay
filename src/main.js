const { app, BrowserWindow, globalShortcut, ipcMain, screen } = require('electron');
const path = require('path');
const fs = require('fs');

// Optimize Chromium to reduce AppData folder size (cache, spellchecker, etc.)
app.commandLine.appendSwitch('disable-http-cache');
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
app.commandLine.appendSwitch('disable-spell-checking');

let overlayWindow;
let settingsWindow;
let settings;
let hotkeyRegistered = false;
let lastHotkeyPress = -Infinity;

const settingsPath = path.join(app.getPath('userData'), 'settings.json');

const defaultSettings = {
    style: 'cross',
    size: 3,
    color: '#00ff00',
    thickness: 2,
    gap: 4,
    opacity: 100,
    offsetX: 0,
    offsetY: 24,
    language: 'en',
    visible: true,
    hotkey: 'Ctrl+Alt+Shift+X'
};

function loadSettings() {
    try {
        if (fs.existsSync(settingsPath)) {
            return { ...defaultSettings, ...JSON.parse(fs.readFileSync(settingsPath, 'utf8')) };
        }
    } catch (error) {
        console.error('Failed to load settings', error);
    }
    return { ...defaultSettings };
}

function saveSettings(settings) {
    try {
        fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2));
    } catch (error) {
        console.error('Failed to save settings', error);
    }
}

function updateSettings(changes) {
    Object.assign(settings, changes);
    saveSettings(settings);
    overlayWindow.webContents.send('update-crosshair', settings);
}

function toggleVisible() {
    updateSettings({ visible: !settings.visible });
    settingsWindow.webContents.send('visibility-changed', settings.visible);
}

// Holding the hotkey makes Windows auto-repeat it (after a 500 ms delay by default),
// which would make the crosshair flicker: only the first press of a burst toggles.
function onHotkey() {
    const now = performance.now();
    if (now - lastHotkeyPress > 600) toggleVisible();
    lastHotkeyPress = now;
}

// Makes `accelerator` the app's only global hotkey ('' = none). Returns false if it
// can't be registered: taken by another app, or malformed (hand-edited settings.json).
function registerHotkey(accelerator) {
    globalShortcut.unregisterAll();
    if (!accelerator) return true;
    try {
        return globalShortcut.register(accelerator, onHotkey);
    } catch (error) {
        console.error(`Invalid hotkey "${accelerator}"`, error);
        return false;
    }
}

function hotkeyStatus() {
    return { hotkey: settings.hotkey, registered: hotkeyRegistered };
}

function createWindows() {
    const primaryDisplay = screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.bounds;

    // Create overlay window
    overlayWindow = new BrowserWindow({
        width: width,
        height: height,
        x: primaryDisplay.bounds.x,
        y: primaryDisplay.bounds.y,
        transparent: true,
        frame: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        focusable: false,
        icon: path.join(__dirname, '../assets/icon.png'),
        webPreferences: {
            preload: path.join(__dirname, 'preload.js')
        }
    });
    
    overlayWindow.setIgnoreMouseEvents(true);
    overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    overlayWindow.loadFile(path.join(__dirname, 'overlay.html'));
    overlayWindow.webContents.on('did-finish-load', () => {
        overlayWindow.webContents.send('update-crosshair', settings);
    });

    // Create settings window, centered in the work area and never taller than it
    // (on small screens the panel scrolls instead of the title bar going off-screen)
    const { workArea } = primaryDisplay;
    const settingsWidth = 400;
    const settingsHeight = Math.min(950, workArea.height);
    settingsWindow = new BrowserWindow({
        width: settingsWidth,
        height: settingsHeight,
        x: workArea.x + Math.floor((workArea.width - settingsWidth) / 2),
        y: workArea.y + Math.floor((workArea.height - settingsHeight) / 2),
        title: 'Crosshair Settings',
        autoHideMenuBar: true,
        icon: path.join(__dirname, '../assets/icon.png'),
        webPreferences: {
            preload: path.join(__dirname, 'preload.js')
        }
    });
    
    settingsWindow.loadFile(path.join(__dirname, 'settings.html'));
    settingsWindow.webContents.on('did-finish-load', () => {
        settingsWindow.webContents.send('init-settings', settings, hotkeyStatus());
    });

    // Closing settings exits the app for v1
    settingsWindow.on('closed', () => app.quit());
}

app.whenReady().then(() => {
    settings = loadSettings();
    createWindows();
    hotkeyRegistered = registerHotkey(settings.hotkey);

    ipcMain.on('settings-changed', (event, newSettings) => updateSettings(newSettings));

    // While the settings window records a new hotkey, release the current one so
    // pressing it gets recorded instead of toggling the crosshair.
    ipcMain.on('pause-hotkey', () => globalShortcut.unregisterAll());

    // Switches to `accelerator`; if that can't be registered, keeps the saved hotkey.
    ipcMain.handle('set-hotkey', (event, accelerator) => {
        hotkeyRegistered = registerHotkey(accelerator);
        if (hotkeyRegistered) {
            settings.hotkey = accelerator;
            saveSettings(settings);
        } else if (accelerator !== settings.hotkey) {
            hotkeyRegistered = registerHotkey(settings.hotkey);
        }
        return hotkeyStatus();
    });
});

app.on('will-quit', () => globalShortcut.unregisterAll());
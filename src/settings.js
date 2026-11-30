const inputs = {
    visible: document.getElementById('visible'),
    style: document.getElementById('style'),
    color: document.getElementById('color'),
    size: document.getElementById('size'),
    thickness: document.getElementById('thickness'),
    gap: document.getElementById('gap'),
    opacity: document.getElementById('opacity'),
    offsetX: document.getElementById('offsetX'),
    offsetY: document.getElementById('offsetY')
};

const displays = {
    size: document.getElementById('size-val'),
    thickness: document.getElementById('thickness-val'),
    gap: document.getElementById('gap-val'),
    opacity: document.getElementById('opacity-val'),
    offsetX: document.getElementById('offsetX-val'),
    offsetY: document.getElementById('offsetY-val')
};

const i18n = {
    'en': {
        title: "⚙️ Settings",
        showCrosshair: "Show Crosshair",
        hotkey: "Show/Hide Hotkey",
        hotkeyNone: "None",
        hotkeyChange: "Click to change",
        hotkeyPress: "Press keys…",
        hotkeyRecording: "Esc to cancel · Backspace to clear",
        hotkeyNeedsModifier: "Add Ctrl or Alt — this key is used for typing",
        hotkeyUnavailable: "{hotkey} is in use by another app",
        style: "Style",
        color: "Color",
        size: "Size",
        thickness: "Thickness",
        gap: "Gap",
        opacity: "Opacity",
        offsetX: "Offset X",
        offsetY: "Offset Y"
    },
    'zh-TW': {
        title: "⚙️ 設定",
        showCrosshair: "顯示準星",
        hotkey: "顯示/隱藏快捷鍵",
        hotkeyNone: "未設定",
        hotkeyChange: "點擊以變更",
        hotkeyPress: "請按下按鍵…",
        hotkeyRecording: "Esc 取消 · Backspace 清除",
        hotkeyNeedsModifier: "請加上 Ctrl 或 Alt，此按鍵會用於打字",
        hotkeyUnavailable: "{hotkey} 已被其他程式使用",
        style: "準星風格",
        color: "顏色",
        size: "大小",
        thickness: "粗細",
        gap: "間距",
        opacity: "透明度",
        offsetX: "水平偏移 (X)",
        offsetY: "垂直偏移 (Y)"
    }
};

let currentLang = 'en';

const t = (key) => (i18n[currentLang] || i18n.en)[key];

function applyTranslations() {
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (i18n[currentLang] && i18n[currentLang][key]) {
            el.textContent = i18n[currentLang][key];
        }
    });
    renderHotkey();
}

let isUpdating = false;

function updateDisplays() {
    displays.size.textContent = inputs.size.value;
    displays.thickness.textContent = inputs.thickness.value;
    displays.gap.textContent = inputs.gap.value;
    displays.opacity.textContent = inputs.opacity.value + '%';
    displays.offsetX.textContent = inputs.offsetX.value + 'px';
    displays.offsetY.textContent = inputs.offsetY.value + 'px';
}

function emitChanges() {
    if (isUpdating) return;
    const settings = {
        visible: inputs.visible.checked,
        style: inputs.style.value,
        color: inputs.color.value,
        size: parseInt(inputs.size.value, 10),
        thickness: parseInt(inputs.thickness.value, 10),
        gap: parseInt(inputs.gap.value, 10),
        opacity: parseInt(inputs.opacity.value, 10),
        offsetX: parseInt(inputs.offsetX.value, 10) || 0,
        offsetY: parseInt(inputs.offsetY.value, 10) || 0,
        language: currentLang
    };
    window.api.settingsChanged(settings);
    updateDisplays();
}

Object.values(inputs).forEach(input => {
    input.addEventListener('input', emitChanges);
    input.addEventListener('change', emitChanges);
});

const styleButtons = document.querySelectorAll('.style-btn');
styleButtons.forEach(btn => {
    btn.addEventListener('click', () => {
        styleButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        inputs.style.value = btn.dataset.value;
        emitChanges();
    });
});

const langButtons = document.querySelectorAll('.lang-btn');
langButtons.forEach(btn => {
    btn.addEventListener('click', () => {
        langButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentLang = btn.getAttribute('data-lang');
        applyTranslations();
        emitChanges(); // 儲存語系設定
    });
});

// --- Show/Hide hotkey ---

const hotkeyBtn = document.getElementById('hotkey');
const hotkeyMsg = document.getElementById('hotkey-msg');

let hotkeyStatus = { hotkey: '', registered: true }; // as last reported by the main process
let hotkeyNote = null; // [i18n key, hotkey]: message under the button, overrides the status message
let recording = false;
let heldModifiers = [];

// Electron accelerator key names by KeyboardEvent.keyCode. On Windows, keyCode is the
// virtual-key code that global hotkeys are registered with, so a recorded hotkey
// follows the keyboard layout exactly the way the registered one will.
const KEY_NAMES = {
    8: 'Backspace', 9: 'Tab', 13: 'Enter', 32: 'Space', 33: 'PageUp', 34: 'PageDown',
    35: 'End', 36: 'Home', 37: 'Left', 38: 'Up', 39: 'Right', 40: 'Down', 45: 'Insert',
    46: 'Delete', 106: 'nummult', 107: 'numadd', 109: 'numsub', 110: 'numdec', 111: 'numdiv',
    145: 'Scrolllock', 186: ';', 187: '=', 188: ',', 189: '-', 190: '.', 191: '/', 192: '`',
    219: '[', 220: '\\', 221: ']', 222: "'"
};

function keyName(keyCode) {
    if ((keyCode >= 48 && keyCode <= 57) || (keyCode >= 65 && keyCode <= 90)) return String.fromCharCode(keyCode); // 0-9, A-Z
    if (keyCode >= 96 && keyCode <= 105) return 'num' + (keyCode - 96); // Numpad 0-9
    if (keyCode >= 112 && keyCode <= 135) return 'F' + (keyCode - 111); // F1-F24
    return KEY_NAMES[keyCode]; // undefined for modifiers and unsupported keys
}

// A hotkey is swallowed system-wide, so keys used for typing need Ctrl or Alt.
const isTypingKey = (key) => key.length === 1 || ['Space', 'Tab', 'Enter', 'Backspace', 'Delete'].includes(key);

const modifiersOf = (e) => [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);

const KEY_LABELS = { Super: 'Win', Scrolllock: 'ScrollLock', nummult: 'Num *', numadd: 'Num +', numsub: 'Num -', numdec: 'Num .', numdiv: 'Num /' };

function formatHotkey(accelerator) {
    if (!accelerator) return '';
    return String(accelerator).split('+')
        .map(key => KEY_LABELS[key] || key.replace(/^num(\d)$/, 'Num $1'))
        .join(' + ');
}

function renderHotkey() {
    const { hotkey, registered } = hotkeyStatus;
    if (!recording) hotkeyBtn.textContent = formatHotkey(hotkey) || t('hotkeyNone');
    else if (heldModifiers.length) hotkeyBtn.textContent = formatHotkey([...heldModifiers, '…'].join('+'));
    else hotkeyBtn.textContent = t('hotkeyPress');
    hotkeyBtn.title = recording ? '' : t('hotkeyChange');
    hotkeyBtn.classList.toggle('recording', recording);
    hotkeyBtn.classList.toggle('error', !recording && !registered);

    const [msgKey, msgHotkey] = hotkeyNote || (registered ? [] : ['hotkeyUnavailable', hotkey]);
    hotkeyMsg.hidden = !msgKey;
    hotkeyMsg.textContent = msgKey ? t(msgKey).replace('{hotkey}', formatHotkey(msgHotkey)) : '';
    hotkeyMsg.classList.toggle('error', msgKey !== 'hotkeyRecording');
}

function startRecording() {
    recording = true;
    heldModifiers = [];
    hotkeyNote = ['hotkeyRecording'];
    window.api.pauseHotkey();
    renderHotkey();
}

// Ends recording by switching to `accelerator`; passing the current hotkey cancels.
async function finishRecording(accelerator) {
    recording = false;
    hotkeyStatus = await window.api.setHotkey(accelerator);
    hotkeyNote = hotkeyStatus.hotkey === accelerator ? null : ['hotkeyUnavailable', accelerator];
    renderHotkey();
}

const cancelRecording = () => finishRecording(hotkeyStatus.hotkey);

hotkeyBtn.addEventListener('click', () => (recording ? cancelRecording() : startRecording()));
hotkeyBtn.addEventListener('blur', () => { if (recording) cancelRecording(); });

document.addEventListener('keydown', (e) => {
    if (!recording) return;
    e.preventDefault(); // also keeps combos like Ctrl+W / Ctrl+R from triggering the window menu
    heldModifiers = modifiersOf(e);
    const key = keyName(e.keyCode);

    if (e.key === 'Escape') return cancelRecording();
    if ((key === 'Backspace' || key === 'Delete') && !heldModifiers.length) return finishRecording('');
    if (!key) return renderHotkey(); // only modifiers so far
    if (isTypingKey(key) && !e.ctrlKey && !e.altKey && !e.metaKey) {
        hotkeyNote = ['hotkeyNeedsModifier'];
        return renderHotkey();
    }
    finishRecording([...heldModifiers, key].join('+'));
});

document.addEventListener('keyup', (e) => {
    if (!recording) return;
    e.preventDefault();
    heldModifiers = modifiersOf(e);
    renderHotkey();
});

// The hotkey was pressed: keep the checkbox in sync
window.api.onVisibilityChanged((visible) => { inputs.visible.checked = visible; });

window.api.onInitSettings((settings, status) => {
    hotkeyStatus = status;
    isUpdating = true;
    Object.keys(settings).forEach(key => {
        if (inputs[key]) {
            if (key === 'visible') inputs[key].checked = settings[key];
            else inputs[key].value = settings[key];
        }
    });
    
    // 初始化時，根據設定將對應的按鈕加上 active 樣式
    styleButtons.forEach(b => {
        if (b.dataset.value === settings.style) {
            b.classList.add('active');
        } else {
            b.classList.remove('active');
        }
    });

    // 初始化時套用語系設定
    if (settings.language) {
        currentLang = settings.language;
        langButtons.forEach(b => {
            if (b.getAttribute('data-lang') === currentLang) b.classList.add('active');
            else b.classList.remove('active');
        });
        applyTranslations();
    }

    renderHotkey();
    updateDisplays();
    isUpdating = false;
});
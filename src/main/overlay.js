// The on-screen low-battery warning: a click-through, non-focusable, always-on-top window covering the
// display where the mouse is (so it appears over windowed / borderless games without taking input).
// Exclusive-fullscreen games bypass the desktop compositor, so no ordinary window can draw over them;
// the sound and the tray notification still arrive there.
const path = require('path');

const MIN_DURATION_MS = 2000;
const MAX_DURATION_MS = 60000;

let win = null;
let loaded = false;
let readyItem = null;
let current = null;
let queue = [];
let hideTimer = null;

function logError(message) { console.error(`overlay: ${message}`); }

function ensureWindow() {
  if (win && !win.isDestroyed()) return win;
  let BrowserWindow;
  try { ({ BrowserWindow } = require('electron')); } catch (e) { logError(`no window API: ${e && e.message}`); return null; }
  if (!BrowserWindow) return null; // unit tests
  loaded = false;
  readyItem = null;
  win = new BrowserWindow({
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    acceptFirstMouse: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });
  try {
    win.setIgnoreMouseEvents(true, { forward: false });
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.setSkipTaskbar(true);
    win.setMenu(null);
  } catch (e) { logError(`window setup: ${e && e.message}`); }
  win.on('closed', () => { win = null; loaded = false; current = null; readyItem = null; clearTimeout(hideTimer); });
  win.webContents.once('did-finish-load', () => {
    loaded = true;
    if (!readyItem) return;
    const item = readyItem;
    readyItem = null;
    present(item);
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'overlay.html')).catch((e) => logError(`page failed to load: ${e && e.message}`));
  return win;
}

function placeOnActiveDisplay() {
  try {
    const { screen } = require('electron');
    const point = screen.getCursorScreenPoint();
    const display = screen.getDisplayNearestPoint(point);
    const b = display.bounds;
    win.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
  } catch (e) { logError(`placing the window: ${e && e.message}`); }
}

function present(item) {
  if (!win || win.isDestroyed()) return;
  clearTimeout(hideTimer);
  placeOnActiveDisplay();
  try {
    win.webContents.send('overlay:show', item.payload);
    win.setAlwaysOnTop(true, 'screen-saver');
    win.showInactive();
    // Windows sometimes resets the topmost band when a window is shown; ask again after it is up.
    win.setAlwaysOnTop(true, 'screen-saver');
    if (typeof win.moveTop === 'function') win.moveTop();
  } catch (e) { logError(`could not show the warning: ${e && e.message}`); }
  hideTimer = setTimeout(() => finish(item), item.durationMs);
}

function finish(item) {
  hideTimer = null;
  if (current !== item) return;
  try { if (win && !win.isDestroyed()) win.hide(); } catch (_) {}
  current = null;
  const next = queue.shift();
  if (next) start(next);
}

function start(item) {
  current = item;
  if (loaded && win && !win.isDestroyed()) present(item);
  else readyItem = item;
}

function makeItem(payload) {
  const durationMs = Math.max(MIN_DURATION_MS, Math.min(MAX_DURATION_MS, Math.round(Number(payload && payload.durationMs) || 8000)));
  const p = { ...payload, durationMs };
  return { payload: p, durationMs, key: p.key || null };
}

// Queue or show one warning. `payload`:
// { kind: 'low'|'reminder'|'critical'|'test-low'|'test-critical', name, capacity, threshold, deviceType,
//   icon, lang, durationMs, key, deviceId, priority }
function show(payload) {
  if (!payload) return;
  if (!ensureWindow()) return;
  const item = makeItem(payload);
  const prio = Number(item.payload.priority) || 0;
  if (current) {
    // The same device and level again (a fresh reading while its warning is still up): refresh in place.
    if (item.key && current.key === item.key) {
      current = item;
      if (loaded) present(item);
      else readyItem = item;
      return;
    }
    // A critical warning replaces a low one for the same device instead of waiting in line.
    if (prio > (Number(current.payload.priority) || 0)) {
      queue = queue.filter((q) => q.payload.deviceId !== item.payload.deviceId || (Number(q.payload.priority) || 0) >= prio);
      start(item);
      return;
    }
    const at = item.key ? queue.findIndex((q) => q.key === item.key) : -1;
    if (at >= 0) queue[at] = item;
    else queue.push(item);
    return;
  }
  start(item);
}

function hide() {
  clearTimeout(hideTimer);
  hideTimer = null;
  current = null;
  readyItem = null;
  queue = [];
  try { if (win && !win.isDestroyed()) win.hide(); } catch (_) {}
}

function destroy() {
  hide();
  try { if (win && !win.isDestroyed()) win.destroy(); } catch (_) {}
  win = null;
  loaded = false;
}

module.exports = { show, hide, destroy };

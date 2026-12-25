// Connects the notifier to the noticeable parts of a low-battery warning: the on-screen card, the
// alert sound and the preview buttons in Settings. Kept separate so the notifier's state machine can
// be tested without Electron windows.
const fs = require('fs');
const path = require('path');
const store = require('./store');
const sound = require('./sound');
const overlay = require('./overlay');
const { resolveLanguage } = require('../renderer/i18n-core');

function currentLanguage() {
  let locale = '';
  try {
    const { app } = require('electron');
    if (app && typeof app.getLocale === 'function') locale = app.getLocale();
  } catch (_) {}
  let setting = 'ru';
  try { setting = store.getSettings().language || 'ru'; } catch (_) {}
  return resolveLanguage(setting, locale);
}

// The pictogram shown on the warning card: the device's own type when known, otherwise a guess from
// its name. Null lets the card use its generic battery icon.
function iconOf(device) {
  const known = new Set(['mouse', 'keyboard', 'headset', 'controller']);
  if (device && known.has(device.deviceType)) return device.deviceType;
  const text = `${(device && device.product) || ''} ${(device && device.customName) || ''}`.toLowerCase();
  if (/(keyboard|клавиатур|keychron|wooting)/.test(text)) return 'keyboard';
  if (/(headset|headphone|earbud|buds|airpods|наушник|гарнитур|audeze|arctis)/.test(text)) return 'headset';
  if (/(controller|gamepad|dualsense|dualshock|xbox|геймпад)/.test(text)) return 'controller';
  if (/(mouse|мышь|мышк|viper|deathadder|basilisk|superlight|attack shark)/.test(text)) return 'mouse';
  return null;
}

function displayName(device) {
  return (device && (device.customName || device.product)) || 'Device';
}

// Called by notifier.js whenever a low / repeat / critical warning fires.
function lowAlert({ kind, device, capacity, threshold, criticalThreshold, settings } = {}) {
  if (!device) return;
  let s = settings;
  if (!s) { try { s = store.getSettings(); } catch (_) { return; } }
  if (!s) return;
  const critical = kind === 'critical';
  const lang = currentLanguage();
  const icon = iconOf(device);
  try {
    if (s.overlayEnabled) {
      overlay.show({
        kind,
        deviceId: device.id,
        key: `${device.id}:${critical ? 'critical' : 'low'}`,
        priority: critical ? 2 : 1,
        name: displayName(device),
        capacity,
        threshold,
        criticalThreshold,
        deviceType: icon,
        icon,
        lang,
        durationMs: (Number(s.overlayDurationSec) || 8) * 1000,
      });
    }
  } catch (e) { console.error(`alerts: on-screen warning failed: ${e && e.message}`); }
  try {
    if (s.soundEnabled) sound.playAlert(critical ? 'critical' : 'low', s);
  } catch (e) { console.error(`alerts: sound failed: ${e && e.message}`); }
}

// Settings -> "Play sound": uses the current choices even if alerts are switched off.
function previewSound(which) {
  let s = {};
  try { s = store.getSettings(); } catch (_) {}
  return sound.playAlert(which === 'critical' ? 'critical' : 'low', { ...s, soundEnabled: true });
}

// Settings -> "Show warning": a demo card and the matching sound, whatever the switches say.
function previewAlert(which) {
  const critical = which === 'critical';
  let s = {};
  try { s = store.getSettings(); } catch (_) {}
  const lang = currentLanguage();
  const name = lang === 'ru' ? 'Беспроводная мышь' : 'Wireless mouse';
  try {
    overlay.show({
      kind: critical ? 'test-critical' : 'test-low',
      deviceId: 'preview',
      // Every preview shares one key, so clicking Sound / Warning again replaces the card on screen.
      key: 'preview',
      priority: 3,
      name,
      capacity: critical ? 7 : 15,
      threshold: Number(s.notifyThreshold) || 20,
      criticalThreshold: Number(s.criticalThreshold) || 10,
      deviceType: 'mouse',
      icon: 'mouse',
      lang,
      durationMs: (Number(s.overlayDurationSec) || 8) * 1000,
    });
  } catch (e) { console.error(`alerts: preview warning failed: ${e && e.message}`); }
  try {
    sound.playAlert(critical ? 'critical' : 'low', { ...s, soundEnabled: true });
  } catch (e) { console.error(`alerts: preview sound failed: ${e && e.message}`); }
}

// What Settings shows next to "Choose file": file name and whether it is still there.
function soundInfo(filePath) {
  if (!filePath || typeof filePath !== 'string') return { exists: false, name: '' };
  return { exists: fs.existsSync(filePath), name: path.basename(filePath) };
}

module.exports = { lowAlert, previewSound, previewAlert, soundInfo, iconOf };

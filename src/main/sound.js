// Alert sounds. Chromium's audio stack (in a tiny hidden window) plays mp3, wav, ogg, flac, m4a/aac,
// opus and webm; anything else, or a file Chromium cannot decode, falls back to Windows Media
// Foundation through PowerShell, so WMA and other installed codecs work too. Nothing here touches
// the device API: files are local paths chosen by the person in Settings.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const SOUND_DIR = path.join(__dirname, '..', '..', 'assets', 'sounds');
const BUILTINS = ['classic', 'soft', 'alarm', 'siren', 'charge', 'charged'];
const LOW_PRESETS = new Set(['classic', 'soft', 'alarm', 'custom']);
const CRITICAL_PRESETS = new Set(['siren', 'alarm', 'classic', 'custom']);
const CHROMIUM_EXTS = new Set(['.mp3', '.wav', '.ogg', '.oga', '.flac', '.m4a', '.aac', '.opus', '.weba', '.webm', '.mp4']);

let win = null;
let loading = false;
let attached = false;
let nextId = 1;
let pending = [];
const jobs = new Map(); // job id -> { file, volume, fallbackTried }

function attachIpc() {
  if (attached) return;
  try {
    const { ipcMain } = require('electron');
    if (!ipcMain) return;
    attached = true;
    ipcMain.on('sound:result', (evt, res) => {
      if (!res) return;
      const job = jobs.get(res.id);
      jobs.delete(res.id);
      if (res.ok) return;
      if (!job || job.fallbackTried) return;
      job.fallbackTried = true;
      console.error(`sound: could not play ${path.basename(job.file)} in the player (${res.error || 'unknown error'}); trying Windows Media`);
      playWithWindows(job.file, job.volume);
    });
  } catch (_) { /* no Electron (unit tests): playFile is never reached there */ }
}
attachIpc();

function builtinFile(name) {
  const safe = BUILTINS.includes(name) ? name : 'classic';
  return path.join(SOUND_DIR, `${safe}.wav`);
}

// The file that an alert kind should play, according to Settings. Exported so the choices can be tested
// without an audio device.
function resolveAlert(kind, settings = {}) {
  const rawVol = Number(settings.soundVolume);
  const volume = Math.max(0, Math.min(1, (Number.isFinite(rawVol) ? rawVol : 80) / 100));
  if (kind === 'critical') {
    const preset = CRITICAL_PRESETS.has(settings.criticalPreset) ? settings.criticalPreset : 'siren';
    const custom = settings.criticalCustomFile;
    if (preset === 'custom' && custom && fs.existsSync(custom)) return { file: custom, volume, preset: 'custom', builtin: false };
    if (preset === 'custom') console.error('sound: the custom critical sound is missing, using the siren');
    const name = preset === 'custom' ? 'siren' : preset;
    return { file: builtinFile(name), volume, preset: name, builtin: true };
  }
  const preset = LOW_PRESETS.has(settings.soundPreset) ? settings.soundPreset : 'classic';
  const custom = settings.soundCustomFile;
  if (preset === 'custom' && custom && fs.existsSync(custom)) return { file: custom, volume, preset: 'custom', builtin: false };
  if (preset === 'custom') console.error('sound: the custom low-battery sound is missing, using the classic beeps');
  const name = preset === 'custom' ? 'classic' : preset;
  return { file: builtinFile(name), volume, preset: name, builtin: true };
}

function ensureWindow() {
  if (win && !win.isDestroyed()) return win;
  const { BrowserWindow } = require('electron');
  loading = true;
  win = new BrowserWindow({
    show: false,
    width: 2,
    height: 2,
    skipTaskbar: true,
    focusable: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });
  win.on('closed', () => { win = null; });
  win.webContents.once('did-finish-load', () => {
    loading = false;
    const queued = pending;
    pending = [];
    for (const job of queued) {
      try { if (win && !win.isDestroyed()) win.webContents.send('sound:play', job); } catch (_) {}
    }
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'sound.html')).catch((e) => {
    loading = false;
    console.error(`sound: player page failed to load: ${e && e.message}`);
  });
  return win;
}

function sendToPlayer(job) {
  try {
    ensureWindow();
    if (loading) { pending.push(job); return; }
    if (!win || win.isDestroyed()) return;
    win.webContents.send('sound:play', job);
  } catch (e) {
    console.error(`sound: could not send the sound to the player: ${e && e.message}`);
    playWithWindows(job.file, job.volume);
  }
}

// Windows Media Foundation fallback: covers formats Chromium doesn't decode (wma, some aiff/mid
// associations) and any file whose player reports an error. Runs in the background.
function playWithWindows(file, volume = 1) {
  if (process.platform !== 'win32') return false;
  const script = path.join(__dirname, 'play-sound.ps1');
  if (!fs.existsSync(script) || !fs.existsSync(file)) return false;
  try {
    const { spawn } = require('child_process');
    const ps = path.join(process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const percent = Math.round(Math.max(0, Math.min(1, Number(volume) || 0)) * 100);
    const child = spawn(ps, [
      '-NoProfile', '-NonInteractive', '-STA', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass',
      '-File', script, '-Path', file, '-Volume', String(percent),
    ], { windowsHide: true, stdio: 'ignore' });
    child.on('error', (e) => console.error(`sound: Windows Media fallback failed to start: ${e.message}`));
    child.on('exit', (code) => { if (code) console.error(`sound: Windows Media fallback could not play ${path.basename(file)} (exit ${code})`); });
    if (child.unref) child.unref();
    return true;
  } catch (e) {
    console.error(`sound: Windows Media fallback failed: ${e && e.message}`);
    return false;
  }
}

// Play any local audio file. `volume` is 0..1.
function playFile(file, { volume = 0.8 } = {}) {
  const resolved = path.resolve(String(file || ''));
  if (!file || !fs.existsSync(resolved)) {
    console.error(`sound: file not found: ${resolved}`);
    return false;
  }
  const ext = path.extname(resolved).toLowerCase();
  if (!CHROMIUM_EXTS.has(ext)) {
    return playWithWindows(resolved, volume);
  }
  const id = nextId++;
  jobs.set(id, { file: resolved, volume, fallbackTried: false });
  sendToPlayer({ id, url: pathToFileURL(resolved).href, volume });
  return true;
}

// Play the sound for a low-battery ('low', including repeats) or 'critical' alert.
function playAlert(kind, settings = {}) {
  if (settings && settings.soundEnabled === false) return false;
  const choice = resolveAlert(kind, settings || {});
  return playFile(choice.file, { volume: choice.volume });
}

function destroy() {
  pending = [];
  jobs.clear();
  try { if (win && !win.isDestroyed()) win.destroy(); } catch (_) {}
  win = null;
}

module.exports = { playAlert, playFile, resolveAlert, builtinFile, destroy, BUILTINS };

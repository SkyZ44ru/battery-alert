// Runs inside the hidden sound window. Plays one local audio file at a time and reports whether the
// player accepted it, so the main process can fall back to Windows Media for formats Chromium lacks.
const { ipcRenderer } = require('electron');

const player = document.getElementById('player');
let currentId = null;
let reported = true;

function report(ok, error) {
  if (currentId == null || reported) return;
  reported = true;
  ipcRenderer.send('sound:result', { id: currentId, ok, error: error ? String(error) : null });
}

player.addEventListener('error', () => {
  const code = player.error ? player.error.code : 0;
  report(false, `media error ${code}`);
});

ipcRenderer.on('sound:play', (evt, job) => {
  if (!job || !job.url) return;
  try {
    currentId = job.id;
    reported = false;
    player.pause();
    player.volume = Math.max(0, Math.min(1, Number(job.volume) || 0));
    player.src = job.url;
    player.load();
    const started = player.play();
    if (started && typeof started.then === 'function') {
      started.then(() => report(true)).catch((err) => report(false, err && err.name ? `${err.name}: ${err.message}` : err));
    } else {
      report(true);
    }
  } catch (err) {
    report(false, err && err.message ? err.message : err);
  }
});

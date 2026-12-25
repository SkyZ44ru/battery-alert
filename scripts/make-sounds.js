// Synthesises the built-in alert sounds (WAV, 44.1 kHz, 16-bit mono). No third-party audio is used,
// so the files can be shipped with the app under its own licence. Run: node scripts/make-sounds.js
const fs = require('fs');
const path = require('path');

const RATE = 44100;
const OUT = path.join(__dirname, '..', 'assets', 'sounds');
fs.mkdirSync(OUT, { recursive: true });

const TAU = Math.PI * 2;

// A note with a soft attack and a smooth release; `shape` adds gentle harmonics.
function addNote(buf, startSec, durSec, freq, {
  amp = 0.5, attack = 0.01, release = 0.06, decay = 0, harmonics = [[1, 1], [2, 0.22]], sweepTo = null,
} = {}) {
  const start = Math.floor(startSec * RATE);
  const n = Math.floor(durSec * RATE);
  let phase = 0;
  for (let i = 0; i < n && start + i < buf.length; i++) {
    const t = i / RATE;
    const f = sweepTo == null ? freq : freq * Math.pow(sweepTo / freq, t / durSec);
    phase += (TAU * f) / RATE;
    let s = 0;
    for (const [mult, level] of harmonics) s += Math.sin(phase * mult) * level;
    let env = 1;
    if (t < attack) env = t / attack;
    const left = durSec - t;
    if (left < release) env *= Math.max(0, left / release);
    if (decay > 0) env *= Math.exp(-t / decay);
    buf[start + i] += s * amp * env;
  }
}

function normalize(buf, peak = 0.9) {
  let max = 0;
  for (const v of buf) max = Math.max(max, Math.abs(v));
  const k = max > 0 ? peak / max : 1;
  for (let i = 0; i < buf.length; i++) buf[i] *= k;
}

function writeWav(name, buf) {
  const data = Buffer.alloc(buf.length * 2);
  for (let i = 0; i < buf.length; i++) {
    const v = Math.max(-1, Math.min(1, buf[i]));
    data.writeInt16LE(Math.round(v * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);          // PCM
  header.writeUInt16LE(1, 22);          // mono
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);   // byte rate
  header.writeUInt16LE(2, 32);          // block align
  header.writeUInt16LE(16, 34);         // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  const file = Buffer.concat([header, data]);
  fs.writeFileSync(path.join(OUT, name), file);
  console.log(`${name}: ${(file.length / 1024).toFixed(1)} KB, ${(buf.length / RATE).toFixed(2)} s`);
}

function buffer(seconds) { return new Float32Array(Math.ceil(seconds * RATE)); }

// 1. Classic beeps: three clear beeps, the familiar "low battery" pattern.
{
  const b = buffer(0.9);
  for (let k = 0; k < 3; k++) {
    addNote(b, 0.02 + k * 0.24, 0.15, 880, { amp: 0.7, attack: 0.006, release: 0.045, harmonics: [[1, 1], [2, 0.28], [3, 0.08]] });
  }
  normalize(b, 0.9);
  writeWav('classic.wav', b);
}

// 2. Soft chime: three descending gentle notes with a long tail.
{
  const b = buffer(1.8);
  [[0.00, 659.25], [0.26, 523.25], [0.52, 392.00]].forEach(([at, f]) => {
    addNote(b, at, 1.1, f, { amp: 0.5, attack: 0.012, release: 0.5, decay: 0.38, harmonics: [[1, 1], [2, 0.18], [3, 0.04]] });
  });
  normalize(b, 0.82);
  writeWav('soft.wav', b);
}

// 3. Alarm: six quick alternating high beeps.
{
  const b = buffer(1.05);
  for (let k = 0; k < 6; k++) {
    const f = k % 2 === 0 ? 1046.5 : 1318.5;
    addNote(b, 0.015 + k * 0.155, 0.095, f, { amp: 0.66, attack: 0.004, release: 0.03, harmonics: [[1, 1], [2, 0.2], [3, 0.12]] });
  }
  normalize(b, 0.9);
  writeWav('alarm.wav', b);
}

// 4. Siren: two rising-and-falling wails for critical battery.
{
  const b = buffer(2.5);
  for (let k = 0; k < 2; k++) {
    const at = 0.02 + k * 1.22;
    addNote(b, at, 0.6, 620, { amp: 0.62, attack: 0.03, release: 0.05, sweepTo: 1240, harmonics: [[1, 1], [2, 0.32], [3, 0.1]] });
    addNote(b, at + 0.6, 0.6, 1240, { amp: 0.62, attack: 0.03, release: 0.06, sweepTo: 620, harmonics: [[1, 1], [2, 0.32], [3, 0.1]] });
  }
  normalize(b, 0.9);
  writeWav('siren.wav', b);
}

// 5. Charger connected: a quick rising three-note blip.
{
  const b = buffer(0.62);
  [[0.01, 523.25], [0.13, 659.25], [0.25, 783.99]].forEach(([at, f]) => {
    addNote(b, at, 0.3, f, { amp: 0.5, attack: 0.008, release: 0.14, decay: 0.25, harmonics: [[1, 1], [2, 0.16]] });
  });
  normalize(b, 0.8);
  writeWav('charge.wav', b);
}

// 6. Fully charged: two rising notes with a long, soft tail.
{
  const b = buffer(1.55);
  addNote(b, 0.01, 0.95, 659.25, { amp: 0.5, attack: 0.01, release: 0.45, decay: 0.4, harmonics: [[1, 1], [2, 0.18]] });
  addNote(b, 0.2, 1.25, 987.77, { amp: 0.5, attack: 0.01, release: 0.6, decay: 0.45, harmonics: [[1, 1], [2, 0.16]] });
  addNote(b, 0.4, 1.0, 1318.51, { amp: 0.22, attack: 0.01, release: 0.5, decay: 0.35, harmonics: [[1, 1]] });
  normalize(b, 0.82);
  writeWav('charged.wav', b);
}

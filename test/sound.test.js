const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sound = require('../src/main/sound');

const ROOT = path.join(__dirname, '..');

test('the built-in alert sounds are real WAV files shipped with the app', () => {
  for (const name of sound.BUILTINS) {
    const file = sound.builtinFile(name);
    assert.ok(fs.existsSync(file), `${name}.wav exists`);
    const head = fs.readFileSync(file).subarray(0, 12);
    assert.equal(head.subarray(0, 4).toString(), 'RIFF', `${name}.wav is RIFF`);
    assert.equal(head.subarray(8, 12).toString(), 'WAVE', `${name}.wav is WAVE`);
    assert.ok(fs.statSync(file).size > 2000, `${name}.wav has audio`);
  }
  assert.equal(sound.builtinFile('unknown'), path.join(ROOT, 'assets', 'sounds', 'classic.wav'));
});

test('low and critical alerts pick their own sounds and share the volume', () => {
  const low = sound.resolveAlert('low', {});
  assert.equal(low.file, path.join(ROOT, 'assets', 'sounds', 'classic.wav'));
  assert.equal(low.volume, 0.8);
  const critical = sound.resolveAlert('critical', {});
  assert.equal(critical.file, path.join(ROOT, 'assets', 'sounds', 'siren.wav'));
  assert.equal(sound.resolveAlert('low', { soundPreset: 'soft', soundVolume: 35 }).file, path.join(ROOT, 'assets', 'sounds', 'soft.wav'));
  assert.equal(sound.resolveAlert('low', { soundPreset: 'soft', soundVolume: 35 }).volume, 0.35);
  assert.equal(sound.resolveAlert('critical', { criticalPreset: 'alarm' }).file, path.join(ROOT, 'assets', 'sounds', 'alarm.wav'));
  assert.equal(sound.resolveAlert('low', { soundVolume: 500 }).volume, 1);
  assert.equal(sound.resolveAlert('low', { soundVolume: -5 }).volume, 0);
  assert.equal(sound.resolveAlert('low', { soundVolume: 'loud' }).volume, 0.8);
});

test('a custom file is used while it exists; a missing or unknown choice falls back to a built-in', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ba-sound-'));
  const custom = path.join(dir, 'my alert.wav');
  fs.writeFileSync(custom, 'RIFF');
  assert.deepEqual(sound.resolveAlert('low', { soundPreset: 'custom', soundCustomFile: custom, soundVolume: 50 }),
    { file: custom, volume: 0.5, preset: 'custom', builtin: false });
  assert.deepEqual(sound.resolveAlert('critical', { criticalPreset: 'custom', criticalCustomFile: custom, soundVolume: 50 }),
    { file: custom, volume: 0.5, preset: 'custom', builtin: false });
  const missing = sound.resolveAlert('low', { soundPreset: 'custom', soundCustomFile: path.join(dir, 'gone.wav') });
  assert.equal(missing.file, path.join(ROOT, 'assets', 'sounds', 'classic.wav'));
  assert.equal(missing.builtin, true);
  const missingCritical = sound.resolveAlert('critical', { criticalPreset: 'custom', criticalCustomFile: '' });
  assert.equal(missingCritical.file, path.join(ROOT, 'assets', 'sounds', 'siren.wav'));
  assert.equal(sound.resolveAlert('low', { soundPreset: 'nonsense' }).file, path.join(ROOT, 'assets', 'sounds', 'classic.wav'));
  assert.equal(sound.resolveAlert('critical', { criticalPreset: 'soft' }).file, path.join(ROOT, 'assets', 'sounds', 'siren.wav'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('playAlert respects the sound switch and never throws on a missing file', () => {
  assert.equal(sound.playAlert('low', { soundEnabled: false }), false);
  assert.equal(sound.playFile('', {}), false);
  assert.equal(sound.playFile(path.join(ROOT, 'assets', 'sounds', 'does-not-exist.wav')), false);
});

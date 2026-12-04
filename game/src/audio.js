// Procedural WebAudio soundscape: engine hum, scan pings, discovery
// chimes, thuds, alarms, and a quiet ambient pad. No audio files.
// The context is created on the first user gesture; every entry point
// is guarded so the game runs silently if audio is unavailable.

let audioContext = null;
let masterGain = null;
let engineNodes = null;
let muted = false;
let lastScanPingAt = 0;
let lastAlarmAt = 0;

export function initAudioOnGesture() {
  if (audioContext) {
    if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
    return;
  }
  try {
    const ContextClass = window.AudioContext || window.webkitAudioContext;
    if (!ContextClass) return;
    audioContext = new ContextClass();
    masterGain = audioContext.createGain();
    masterGain.gain.value = muted ? 0 : 0.5;
    masterGain.connect(audioContext.destination);
    startAmbientPad();
    startEngineHum();
  } catch {
    audioContext = null;
  }
}

export function toggleMute() {
  muted = !muted;
  if (masterGain && audioContext) {
    masterGain.gain.setTargetAtTime(muted ? 0 : 0.5, audioContext.currentTime, 0.05);
  }
  return muted;
}

export function isMuted() {
  return muted;
}

function startAmbientPad() {
  const gain = audioContext.createGain();
  gain.gain.value = 0.028;
  gain.connect(masterGain);
  for (const frequency of [110, 164.8, 220]) {
    const osc = audioContext.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    osc.connect(gain);
    osc.start();
  }
}

function startEngineHum() {
  const gain = audioContext.createGain();
  gain.gain.value = 0;
  const filter = audioContext.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  const osc = audioContext.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = 58;
  osc.connect(filter);
  filter.connect(gain);
  gain.connect(masterGain);
  osc.start();
  engineNodes = { gain, osc, filter };
}

export function setEngineLevel(level) {
  if (!audioContext || !engineNodes) return;
  const now = audioContext.currentTime;
  engineNodes.gain.gain.setTargetAtTime(Math.min(0.16, level * 0.16), now, 0.08);
  engineNodes.osc.frequency.setTargetAtTime(58 + level * 46, now, 0.1);
  engineNodes.filter.frequency.setTargetAtTime(420 + level * 700, now, 0.1);
}

function tone({ frequency, endFrequency, type = 'sine', seconds = 0.2, volume = 0.2, delay = 0 }) {
  if (!audioContext || !masterGain) return;
  try {
    const start = audioContext.currentTime + delay;
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);
    if (endFrequency) osc.frequency.exponentialRampToValueAtTime(endFrequency, start + seconds);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  } catch {
    // Audio is decoration; never let it break the game.
  }
}

export function playScanPing(nowSeconds) {
  if (nowSeconds - lastScanPingAt < 0.42) return;
  lastScanPingAt = nowSeconds;
  tone({ frequency: 880, endFrequency: 1240, type: 'sine', seconds: 0.14, volume: 0.1 });
}

export function playDiscoveryChime() {
  tone({ frequency: 659, type: 'triangle', seconds: 0.3, volume: 0.22 });
  tone({ frequency: 988, type: 'triangle', seconds: 0.42, volume: 0.22, delay: 0.09 });
}

export function playSampleBlip() {
  tone({ frequency: 520, endFrequency: 780, type: 'square', seconds: 0.1, volume: 0.08 });
}

export function playCollisionThud(strength) {
  tone({ frequency: 120, endFrequency: 46, type: 'sine', seconds: 0.22, volume: Math.min(0.4, 0.12 + strength * 0.02) });
}

export function playDockClunk() {
  tone({ frequency: 180, endFrequency: 70, type: 'triangle', seconds: 0.18, volume: 0.26 });
  tone({ frequency: 90, endFrequency: 55, type: 'sine', seconds: 0.3, volume: 0.2, delay: 0.05 });
}

export function playUiClick() {
  tone({ frequency: 740, type: 'square', seconds: 0.05, volume: 0.06 });
}

export function playAlarm(nowSeconds) {
  if (nowSeconds - lastAlarmAt < 1.1) return;
  lastAlarmAt = nowSeconds;
  tone({ frequency: 466, type: 'square', seconds: 0.12, volume: 0.07 });
  tone({ frequency: 466, type: 'square', seconds: 0.12, volume: 0.07, delay: 0.16 });
}

export function playFlareWarning() {
  tone({ frequency: 392, type: 'sawtooth', seconds: 0.16, volume: 0.1 });
  tone({ frequency: 392, type: 'sawtooth', seconds: 0.16, volume: 0.1, delay: 0.2 });
  tone({ frequency: 523, type: 'sawtooth', seconds: 0.2, volume: 0.1, delay: 0.4 });
}

export function playVictoryFanfare() {
  const notes = [523, 659, 784, 1046];
  notes.forEach((frequency, index) => {
    tone({ frequency, type: 'triangle', seconds: 0.4, volume: 0.2, delay: index * 0.12 });
  });
}

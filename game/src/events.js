// Sector events: distress signals that flare up somewhere in
// the Reach and wait for an answer, and moon sightings filed
// the moment the Lantern drifts close enough to name a moon.
// Signals appear on the chart and minimap; flying to one and
// holding E scans it for DATA and a log entry.
import { DATA_VALUES } from './config.js';
import { addLogEntry, awardData, recordAtlasFind, showToast } from './missions.js';
import { playDiscoveryChime } from './audio.js';

const SIGNAL_FIRST_AT = 40;
const SIGNAL_INTERVAL = 95;
const SIGNAL_LIFETIME = 150;
const SIGNAL_SCAN_SECONDS = 1.8;
const MOON_SIGHTING_RANGE = 470;

const SIGNAL_CALLSIGNS = [
  'Drift pod K-7',
  'Prospector skiff Alba',
  'Survey buoy 12',
  'Hauler Fenwick',
  'Escape pod Miro',
];

export function createSignalState() {
  return { active: null, nextAt: SIGNAL_FIRST_AT, raised: 0 };
}

// Deterministic placement from the signal's own index, so a
// given expedition always raises its signals in the same sky.
function signalPosition(state, index) {
  const angle = (index * 2.39996 + state.sector.seed * 0.7) % (Math.PI * 2);
  const radius = 900 + ((index * 733 + state.sector.seed * 131) % 1300);
  return {
    x: Math.max(-2350, Math.min(2350, Math.cos(angle) * radius)),
    y: Math.max(-2350, Math.min(2350, Math.sin(angle) * radius)),
  };
}

function raiseSignal(state) {
  const index = state.signal.raised;
  const position = signalPosition(state, index);
  state.signal.active = {
    id: `signal-${index}`,
    kind: 'distress-signal',
    name: SIGNAL_CALLSIGNS[index % SIGNAL_CALLSIGNS.length],
    classLabel: 'Distress signal',
    x: position.x,
    y: position.y,
    r: 30,
    charted: false,
    investigated: false,
    scanned: false,
    scanProgress: 0,
    raisedAt: state.time,
    expiresAt: state.time + SIGNAL_LIFETIME,
    pulsePhase: index * 1.7,
  };
  state.signal.raised += 1;
  addLogEntry(state, `Distress signal received — ${state.signal.active.name}. Marked on the chart.`);
  showToast(state, `SIGNAL — ${state.signal.active.name} calling for aid · marked on chart`, 4.2);
}

export function updateSignalEvents(state, dt) {
  const signal = state.signal;
  if (signal.active && state.time > signal.active.expiresAt) {
    addLogEntry(state, `The ${signal.active.name} signal faded unanswered.`);
    signal.active = null;
    signal.nextAt = state.time + SIGNAL_INTERVAL;
  }
  if (!signal.active && state.time >= signal.nextAt && state.mode === 'space') {
    raiseSignal(state);
  }
}

export function signalScanSeconds() {
  return SIGNAL_SCAN_SECONDS;
}

// The scan finished: pay the rescue DATA, file the log line,
// and clear the marker so the next signal can rise later.
export function onSignalAnswered(state, signal) {
  awardData(state, DATA_VALUES.signalAnswer, `Signal answered: ${signal.name}`);
  addLogEntry(state, `${signal.name} crew safe — beacon handed to Anchorhold rescue.`);
  showToast(state, `RESCUE — ${signal.name} answered · +${DATA_VALUES.signalAnswer} DATA`, 3.8);
  playDiscoveryChime();
  state.signal.active = null;
  state.signal.nextAt = state.time + SIGNAL_INTERVAL;
}

// A moon counts as sighted when the Lantern passes within
// naming range of where the moon actually is right now.
export function updateMoonSightings(state) {
  if (state.mode !== 'space') return;
  for (const planet of state.sector.planets) {
    for (const moon of planet.moons) {
      const findId = `moon:${moon.name}`;
      if (state.atlas.found[findId]) continue;
      const angle = moon.phase + state.time * moon.speed;
      const moonX = planet.x + Math.cos(angle) * moon.orbitRadius;
      const moonY = planet.y + Math.sin(angle) * moon.orbitRadius * (moon.orbitTilt ?? 0.42);
      const distance = Math.hypot(state.ship.x - moonX, state.ship.y - moonY);
      if (distance < MOON_SIGHTING_RANGE) {
        awardData(state, DATA_VALUES.moonSighting, `Moon sighted: ${moon.name}`);
        showToast(state, `MOON — ${moon.name} sighted · +${DATA_VALUES.moonSighting} DATA`, 3.2, planet);
        recordAtlasFind(state, findId);
      }
    }
  }
}

export function updateSectorEvents(state, dt) {
  updateSignalEvents(state, dt);
  updateMoonSightings(state);
}

// Sector anomalies: three strange, scannable places that sit
// between the worlds — a broken survey hulk, a beacon still
// calling home, and a bloom of amber crystal growing in open
// space. Flying close and holding E scans one: it pays DATA,
// writes a discovery-log entry, raises a toast, and counts
// toward the expedition's discoveries and final score. The
// chart marks every anomaly with a bright diamond so a captain
// can plan a detour toward one.
import { makeSeededRandom, randomRange } from './random.js';

// The three anomaly kinds the Lantern can scan. Each definition
// carries its own name, flavour line for the log, DATA payout,
// and the colour its marker burns on the chart.
export const ANOMALY_DEFINITIONS = [
  {
    id: 'kestrel-hulk',
    kind: 'derelict-hulk',
    name: 'Kestrel Hulk',
    classLabel: 'Derelict hulk anomaly',
    x: -900,
    y: -1350,
    radius: 34,
    dataValue: 45,
    scanSeconds: 2.4,
    markerColor: '#ffb37a',
    chartLine: 'The Kestrel broke in two; her log core still ticks.',
  },
  {
    id: 'elmo-beacon',
    kind: 'signal-beacon',
    name: 'Elmo Beacon',
    classLabel: 'Signal beacon anomaly',
    x: 1850,
    y: -2000,
    radius: 28,
    dataValue: 40,
    scanSeconds: 2.0,
    markerColor: '#7fe8ff',
    chartLine: 'Elmo Beacon repeats one word: HOME, in amber code.',
  },
  {
    id: 'amber-bloom',
    kind: 'crystal-bloom',
    name: 'Amber Bloom',
    classLabel: 'Crystal bloom anomaly',
    x: -700,
    y: 650,
    radius: 36,
    dataValue: 50,
    scanSeconds: 2.6,
    markerColor: '#d9a0ff',
    chartLine: 'Amber crystals bloom where no world ever was.',
  },
];

// Build the sector's anomalies from the seed: fixed anchor
// points with a small seeded drift, so every expedition of the
// same seed finds them in the same strange places.
export function buildAnomalies(seed) {
  const random = makeSeededRandom(seed * 31337 + 101);
  return ANOMALY_DEFINITIONS.map((definition) => ({
    ...definition,
    x: definition.x + randomRange(random, -45, 45),
    y: definition.y + randomRange(random, -45, 45),
    r: definition.radius,
    scanned: false,
    charted: false,
    scanProgress: 0,
    pulsePhase: randomRange(random, 0, Math.PI * 2),
    spinPhase: randomRange(random, 0, Math.PI * 2),
  }));
}

// How long a scan of this anomaly takes, in seconds of held E.
export function anomalyScanSeconds(anomaly) {
  return anomaly.scanSeconds ?? 2.4;
}

// Anomalies the expedition has already scanned, for the chart
// footer, the discovery count, and the final score.
export function countScannedAnomalies(state) {
  return state.sector.anomalies.filter((anomaly) => anomaly.scanned).length;
}

// The nearest anomaly still waiting for a scan, or null when
// all three have been filed. The chart's next-leg route and
// the target card use this to point the captain at one.
export function nearestUnscannedAnomaly(state) {
  let best = null;
  let bestDistance = Infinity;
  for (const anomaly of state.sector.anomalies) {
    if (anomaly.scanned) continue;
    const distance = Math.hypot(anomaly.x - state.ship.x, anomaly.y - state.ship.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = anomaly;
    }
  }
  return best;
}

// The expedition atlas: every discovery the Lantern files —
// charted worlds, sample kinds, anomalies and wrecks, sighted
// moons — lands here as a collectible card. Completing a whole
// group pays a DATA bonus, and the filed finds drive the
// expedition grade on the ledger screen. This module is pure
// bookkeeping: it reads the sector and records finds; the
// drawing lives in atlasview.js.
import { SAMPLE_KINDS } from './config.js';

export function createAtlas() {
  return {
    found: {},
    groupBonusPaid: {},
    sightedMoons: {},
  };
}

// The four atlas groups, built from the live sector so the
// cards always match the worlds, anomalies, and moons that
// actually exist in this expedition.
export function atlasGroupsOf(state) {
  const worlds = state.sector.planets.map((planet) => ({
    id: `world:${planet.id}`,
    name: planet.name,
    sub: planet.classLabel,
    icon: 'planet',
    planet,
  }));
  const samples = SAMPLE_KINDS.map((kind) => ({
    id: `sample:${kind.id}`,
    name: kind.name,
    sub: kind.source,
    icon: 'sample',
    kind,
  }));
  const anomalies = [
    ...state.sector.anomalies.map((anomaly) => ({
      id: `anomaly:${anomaly.id}`,
      name: anomaly.name,
      sub: anomaly.classLabel,
      icon: 'anomaly',
      anomaly,
    })),
    ...state.sector.sites.map((site) => ({
      id: `site:${site.id}`,
      name: site.name,
      sub: site.classLabel,
      icon: 'site',
      site,
    })),
  ];
  const moons = [];
  for (const planet of state.sector.planets) {
    for (const moon of planet.moons) {
      moons.push({
        id: `moon:${moon.name}`,
        name: moon.name,
        sub: `Moon of ${planet.name}`,
        icon: 'moon',
        moon,
        planet,
      });
    }
  }
  return [
    { id: 'worlds', title: 'Worlds', entries: worlds },
    { id: 'samples', title: 'Sample kinds', entries: samples },
    { id: 'anomalies', title: 'Anomalies & wrecks', entries: anomalies },
    { id: 'moons', title: 'Moons', entries: moons },
  ];
}

export function atlasTotalsOf(state) {
  let total = 0;
  let found = 0;
  for (const group of atlasGroupsOf(state)) {
    total += group.entries.length;
    for (const entry of group.entries) {
      if (state.atlas.found[entry.id]) found += 1;
    }
  }
  return { found, total, fraction: total > 0 ? found / total : 0 };
}

export function groupProgressOf(state, group) {
  const found = group.entries.filter((entry) => state.atlas.found[entry.id]).length;
  return { found, total: group.entries.length, complete: found === group.entries.length };
}

// File one find. Returns { isNew, group, groupJustCompleted }
// so missions.js can pay the group bonus and raise the toast.
export function fileAtlasFind(state, findId) {
  if (state.atlas.found[findId]) return { isNew: false, group: null, groupJustCompleted: false };
  state.atlas.found[findId] = true;
  for (const group of atlasGroupsOf(state)) {
    if (!group.entries.some((entry) => entry.id === findId)) continue;
    const progress = groupProgressOf(state, group);
    const justCompleted = progress.complete && !state.atlas.groupBonusPaid[group.id];
    if (justCompleted) state.atlas.groupBonusPaid[group.id] = true;
    return { isNew: true, group, groupJustCompleted: justCompleted };
  }
  return { isNew: true, group: null, groupJustCompleted: false };
}

// Stage a set of finds directly (screenshot staging only):
// marks the cards filed and treats finished groups as paid.
export function seedAtlasFinds(state, findIds) {
  for (const findId of findIds) state.atlas.found[findId] = true;
  for (const group of atlasGroupsOf(state)) {
    if (groupProgressOf(state, group).complete) state.atlas.groupBonusPaid[group.id] = true;
  }
}

// The expedition grade: filed finds carry the most weight,
// survey DATA backs them up, and a swift return adds a little.
// S is a near-complete atlas filed fast; C is a thin survey.
export function expeditionGradeOf(state) {
  const totals = atlasTotalsOf(state);
  const dataPoints = Math.min(260, state.exp.dataEarned * 0.35);
  const timePoints = Math.max(0, 180 - state.time * 0.12);
  const points = Math.round(totals.found * 40 + dataPoints + timePoints);
  const grade = points >= 1150 ? 'S' : points >= 850 ? 'A' : points >= 560 ? 'B' : 'C';
  return { grade, points, finds: totals.found, total: totals.total, fraction: totals.fraction };
}
